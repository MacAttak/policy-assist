/**
 * Agent Stream Module
 *
 * Handles streaming responses from the multi-agent policy chatbot workflow.
 * Uses the orchestrator agent to coordinate specialized agents for:
 * 1. Retrieval - file_search for policy documents
 * 2. Grading - LLM-as-judge relevance evaluation
 * 3. Transformation - Query rewriting for better retrieval
 * 4. Generation - Response with inline citations
 * 5. Verification - Grounding check (anti-hallucination)
 * 6. Formatting - Clickable citation links
 */

import { AgentInputItem, Runner, getGlobalTraceProvider } from '@openai/agents';
import { createOrchestratorAgent, SMART_MODEL } from './agents';
import { getHoneyHiveExporter } from './honeyhive-exporter';
import { startSession, updateSession } from './honeyhive-client';
import { honeyhiveLogger, policyLogger } from './logger';

// Workflow Configuration
const WORKFLOW_NAME = 'Policy Library Chatbot';

/**
 * Create runner configuration for the orchestrator
 */
function createRunnerConfig(conversationId?: string) {
  const config: Record<string, unknown> = {
    workflowName: WORKFLOW_NAME,
    traceMetadata: {
      __trace_source__: 'policy-chatbot',
      model: SMART_MODEL,
      workflow: 'multi-agent-orchestrator',
      environment:
        process.env.VERCEL_ENV || process.env.NODE_ENV || 'development',
    },
    stream: true,
  };

  // Add conversation groupId if provided (links traces in same conversation)
  if (conversationId) {
    config.groupId = `conversation_${conversationId}`;
    (config.traceMetadata as Record<string, unknown>).conversationId =
      conversationId;
  }

  // Add project ID if specified (for project-specific resources)
  if (process.env.OPENAI_PROJECT_ID) {
    config.projectId = process.env.OPENAI_PROJECT_ID;
  }

  return config;
}

/**
 * Core agent execution function - runs the Orchestrator agent with conversation history
 * The orchestrator coordinates all specialized agents via tools
 */
async function executeAgentRun(
  userMessage: string,
  conversationHistory: AgentInputItem[]
) {
  const newUserItem: AgentInputItem = {
    role: 'user',
    content: [{ type: 'input_text', text: userMessage }],
  };
  const fullHistory = [...conversationHistory, newUserItem];

  policyLogger.info('Starting multi-agent orchestration', {
    model: SMART_MODEL,
    conversationLength: conversationHistory.length,
  });

  // Create the orchestrator agent (which creates all specialized agents internally)
  const orchestratorAgent = createOrchestratorAgent();

  const conversationId = `${Date.now()}`;
  const runnerConfig = createRunnerConfig(conversationId);
  const runner = new Runner(runnerConfig);

  // Set maxTurns high enough for full workflow:
  // Retrieve + Grade + (Transform + Retrieve) x 2 + Generate + Verify + Format = ~10 turns
  // Plus some buffer for retries = 25 turns
  const result = await runner.run(orchestratorAgent, fullHistory, {
    maxTurns: 25,
  });

  return { result, fullHistory };
}

/**
 * Extract the final response text from the agent result
 * Handles various SDK response formats
 */
function extractFinalResponse(result: Record<string, unknown>): string {
  // Try finalOutput first (standard SDK location)
  if (result.finalOutput && typeof result.finalOutput === 'string') {
    return result.finalOutput;
  }

  // Try output_text (may be present in some response formats)
  if (typeof result.output_text === 'string') {
    return result.output_text;
  }

  // Try extracting from output array (OpenAI response format)
  if (Array.isArray(result.output)) {
    for (const item of result.output as Array<Record<string, unknown>>) {
      if (item.type === 'message' && Array.isArray(item.content)) {
        for (const content of item.content as Array<Record<string, unknown>>) {
          if (
            content.type === 'output_text' &&
            typeof content.text === 'string'
          ) {
            return content.text;
          }
        }
      }
    }
  }

  // Try newItems for the last message
  const newItems = (result.newItems || []) as Array<Record<string, unknown>>;
  for (let i = newItems.length - 1; i >= 0; i--) {
    const item = newItems[i];
    if (item.type === 'message' || item.role === 'assistant') {
      const content = item.content as
        | string
        | Array<Record<string, unknown>>
        | undefined;
      if (typeof content === 'string') {
        return content;
      }
      if (Array.isArray(content)) {
        for (const c of content) {
          if (c.text && typeof c.text === 'string') {
            return c.text;
          }
        }
      }
    }
  }

  policyLogger.warn('Could not extract final response from result');
  return '';
}

export async function* runPolicyAgentStream(
  userMessage: string,
  conversationHistory: AgentInputItem[] = []
): AsyncGenerator<{
  type: string;
  content?: string;
  done?: boolean;
  error?: string;
  updatedHistory?: AgentInputItem[];
}> {
  // Get the HoneyHive exporter (initialized by instrumentation.ts)
  const exporter = getHoneyHiveExporter();
  let sessionId: string | null = null;
  const sessionStartTime = Date.now();

  // Debug logging (safe - only logs boolean/existence, never actual values)
  honeyhiveLogger.debug('Status check', {
    exporterReady: !!exporter,
    apiKeyConfigured: !!process.env.HONEYHIVE_API_KEY,
    projectConfigured: !!process.env.HONEYHIVE_PROJECT,
  });

  try {
    // Start HoneyHive session in background (non-blocking for faster response)
    if (exporter && process.env.HONEYHIVE_API_KEY) {
      honeyhiveLogger.debug('Starting session via REST API (background)');
      // Fire-and-forget session start - don't block agent execution
      startSession({
        sessionName: 'policy-chatbot-multiagent',
        inputs: {
          userMessage,
          conversationLength: conversationHistory.length,
          workflow: 'multi-agent-orchestrator',
        },
        metadata: { source: 'policy-chatbot', version: '2.0' },
      })
        .then((id) => {
          if (id) {
            sessionId = id;
            exporter.setSessionId(id);
            honeyhiveLogger.info('Session started (background)', {
              sessionId: id,
            });
          }
        })
        .catch((err) => {
          honeyhiveLogger.warn('Failed to start session (background)', err);
        });
    }

    // Run agent with HoneyHive tracing - captures inputs/outputs automatically
    let accumulatedContent = '';
    let updatedHistory: AgentInputItem[] = [];

    try {
      // Execute orchestrator agent - coordinates all specialized agents
      honeyhiveLogger.debug('Starting orchestrator agent execution');
      const { result, fullHistory } = await executeAgentRun(
        userMessage,
        conversationHistory
      );
      honeyhiveLogger.debug('Orchestrator execution completed');
      updatedHistory = [...fullHistory];

      // Check if result is an async iterable (streaming)
      if (
        result &&
        typeof (result as unknown as AsyncIterable<unknown>)[
          Symbol.asyncIterator
        ] === 'function'
      ) {
        // Process streaming events
        for await (const event of result as unknown as AsyncIterable<
          Record<string, unknown>
        >) {
          if (
            event.type === 'raw_model_stream_event' ||
            event.type === 'text_delta'
          ) {
            const eventData = event.data as Record<string, unknown> | undefined;
            const content =
              eventData?.content || event.content || event.delta || '';
            if (content) {
              // Extract only new content
              let newContent = content as string;
              if ((content as string).startsWith(accumulatedContent)) {
                newContent = (content as string).slice(
                  accumulatedContent.length
                );
              } else if (
                accumulatedContent &&
                (content as string).includes(accumulatedContent)
              ) {
                const startIdx = (content as string).indexOf(
                  accumulatedContent
                );
                newContent = (content as string).slice(
                  startIdx + accumulatedContent.length
                );
              }

              if (newContent && newContent.length > 0) {
                accumulatedContent += newContent;
                yield { type: 'content', content: newContent };
                // Natural reading speed delay (30ms per chunk)
                await new Promise((resolve) => setTimeout(resolve, 30));
              }
            }
          } else if (event.type === 'agent_stream_event') {
            const eventData = event.data as Record<string, unknown> | undefined;
            const content = (eventData?.content || '') as string;
            if (content) {
              let newContent = content;
              if (content.startsWith(accumulatedContent)) {
                newContent = content.slice(accumulatedContent.length);
              }
              if (newContent && newContent.length > 0) {
                accumulatedContent += newContent;
                yield { type: 'content', content: newContent };
                await new Promise((resolve) => setTimeout(resolve, 30));
              }
            }
          } else if (event.type === 'done' || event.type === 'complete') {
            const eventData = event.data as Record<string, unknown> | undefined;
            if (eventData?.newItems) {
              updatedHistory = [
                ...fullHistory,
                ...(eventData.newItems as Array<Record<string, unknown>>).map(
                  (item) => (item.rawItem || item) as AgentInputItem
                ),
              ];
            }

            // Flush SDK traces in background (non-blocking)
            honeyhiveLogger.debug(
              'Flushing traces (streaming complete, background)'
            );
            getGlobalTraceProvider()
              .forceFlush()
              .then(() => honeyhiveLogger.debug('Flush completed'))
              .catch((flushError) =>
                honeyhiveLogger.warn('Failed to flush traces', flushError)
              );

            // Update session in background
            if (sessionId) {
              updateSession(sessionId, {
                outputs: { response: accumulatedContent },
                metrics: { responseLength: accumulatedContent.length },
                duration: Date.now() - sessionStartTime,
              }).catch((err) =>
                honeyhiveLogger.warn('Failed to update session', err)
              );
            }

            yield {
              type: 'done',
              content: accumulatedContent,
              updatedHistory,
            };
            return;
          }
        }
      } else {
        // Fallback: non-streaming result - simulate streaming for UX
        const resultObj = result as unknown as Record<string, unknown>;
        const response = extractFinalResponse(resultObj);

        policyLogger.debug('Response extracted (non-streaming)', {
          length: response.length,
          hasReferences: response.includes('References'),
          hasLinks: response.includes('](https://education.nsw.gov.au'),
        });

        // Chunk by words for natural reading speed
        const words = response.split(/(\s+)/);
        const wordsPerChunk = 4;
        const delayPerChunk = 80;

        let currentChunk: string[] = [];
        let chunkWordCount = 0;

        for (let i = 0; i < words.length; i++) {
          const word = words[i];
          if (word === '') continue;

          currentChunk.push(word);
          if (word.trim()) {
            chunkWordCount++;
          }

          if (chunkWordCount >= wordsPerChunk || /[.!?]\s*$/.test(word)) {
            const chunk = currentChunk.join('');
            if (chunk.trim()) {
              accumulatedContent += chunk;
              yield { type: 'content', content: chunk };
              await new Promise((resolve) =>
                setTimeout(resolve, delayPerChunk)
              );
            }
            currentChunk = [];
            chunkWordCount = 0;
          }
        }

        // Yield any remaining content
        if (currentChunk.length > 0) {
          const chunk = currentChunk.join('');
          if (chunk.trim()) {
            accumulatedContent += chunk;
            yield { type: 'content', content: chunk };
          }
        }

        updatedHistory = [
          ...fullHistory,
          ...(
            ((result as unknown as Record<string, unknown>).newItems ||
              []) as Array<Record<string, unknown>>
          ).map((item) => (item.rawItem || item) as AgentInputItem),
        ];
      }
    } catch (error) {
      honeyhiveLogger.error('Agent execution error', error);
      yield {
        type: 'error',
        error: error instanceof Error ? error.message : 'Unknown error',
      };
      return;
    }

    // Flush SDK traces in background
    honeyhiveLogger.debug(
      'Flushing traces (non-streaming complete, background)'
    );
    getGlobalTraceProvider()
      .forceFlush()
      .then(() => honeyhiveLogger.debug('Flush completed'))
      .catch((flushError) =>
        honeyhiveLogger.warn('Failed to flush traces', flushError)
      );

    // Update session in background
    if (sessionId) {
      updateSession(sessionId, {
        outputs: { response: accumulatedContent },
        metrics: { responseLength: accumulatedContent.length },
        duration: Date.now() - sessionStartTime,
      }).catch((err) => honeyhiveLogger.warn('Failed to update session', err));
    }

    // Return final state
    yield {
      type: 'done',
      content: accumulatedContent,
      updatedHistory,
    };
  } catch (error) {
    honeyhiveLogger.error('Agent stream error', error);
    yield {
      type: 'error',
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
