import { AgentInputItem, Runner, getGlobalTraceProvider } from '@openai/agents';
import {
  createPolicyAgent,
  createRunnerConfig,
  selectModel,
} from './agent-config';
import { getHoneyHiveExporter } from './honeyhive-exporter';
import { startSession, updateSession } from './honeyhive-client';
import { honeyhiveLogger, policyLogger } from './logger';
import {
  isValidPolicyUrl,
  extractPolicyCodeFromName,
  constructPolicyUrl,
  formatPolicyDisplayName,
  extractUrlsFromText,
  ensurePolicyLinks,
} from './citation-utils';

/**
 * Extract Policy URLs from search_policies tool output
 * With Upstash Vector, the tool returns structured JSON with policyUrl, policyCode, policyTitle fields
 * Returns a map of policy code -> full URL
 */
function extractPolicyUrls(
  result: Record<string, unknown>
): Map<string, string> {
  const policyUrls = new Map<string, string>();

  try {
    // Collect tool outputs from various SDK response formats
    const toolOutputs: string[] = [];

    // Check newItems for tool outputs
    const newItems = (result.newItems || []) as Array<Record<string, unknown>>;
    for (const item of newItems) {
      // search_policies returns JSON string
      const output = (item.output || item.result || '') as string;
      if (typeof output === 'string' && output.includes('policyUrl')) {
        toolOutputs.push(output);
      }

      // Check rawItem
      const rawItem = item.rawItem as Record<string, unknown> | undefined;
      if (rawItem?.output && typeof rawItem.output === 'string') {
        if (rawItem.output.includes('policyUrl')) {
          toolOutputs.push(rawItem.output);
        }
      }
    }

    // Check output array
    const output = result.output as Array<Record<string, unknown>> | undefined;
    if (output) {
      for (const item of output) {
        if (item.output && typeof item.output === 'string') {
          if (item.output.includes('policyUrl')) {
            toolOutputs.push(item.output);
          }
        }
      }
    }

    // Parse structured JSON from search_policies tool
    for (const toolOutput of toolOutputs) {
      try {
        const parsed = JSON.parse(toolOutput);
        if (parsed.policies && Array.isArray(parsed.policies)) {
          for (const policy of parsed.policies) {
            if (policy.policyCode && policy.policyUrl) {
              const normalizedCode = policy.policyCode.toLowerCase();
              if (
                !policyUrls.has(normalizedCode) &&
                isValidPolicyUrl(policy.policyUrl)
              ) {
                policyUrls.set(normalizedCode, policy.policyUrl);
              }
            }
          }
        }
      } catch {
        // Not valid JSON, try legacy regex extraction as fallback
        const extracted = extractUrlsFromText(toolOutput);
        for (const [code, url] of extracted) {
          if (isValidPolicyUrl(url)) {
            const normalizedCode = code.toLowerCase();
            if (!policyUrls.has(normalizedCode)) {
              policyUrls.set(normalizedCode, url);
            }
          }
        }
      }
    }

    if (policyUrls.size > 0) {
      policyLogger.debug('Extracted Policy URLs from search_policies', {
        count: policyUrls.size,
        codes: Array.from(policyUrls.keys()),
      });
    }
  } catch (error) {
    policyLogger.debug('Error extracting policy URLs', { error });
  }

  return policyUrls;
}

/**
 * Extract formatted_response from format_citations tool output if present
 * The format_citations tool returns JSON with a formatted_response field containing
 * properly formatted markdown with clickable links
 */
function extractFormattedCitationsResponse(
  result: Record<string, unknown>
): string | null {
  try {
    // Check newItems for tool call results
    const newItems = (result.newItems || []) as Array<Record<string, unknown>>;

    for (const item of newItems) {
      // Look for function call results (various formats the SDK might use)
      if (
        item.type === 'function_call_output' ||
        item.type === 'tool_result' ||
        item.type === 'function_call_result'
      ) {
        const output = (item.output || item.result || '') as string;
        const name = (item.name || item.callId || '') as string;

        // Check if this is format_citations output
        if (
          name.includes('format_citations') ||
          output.includes('formatted_response')
        ) {
          try {
            const parsed = JSON.parse(output);
            if (parsed.formatted_response) {
              policyLogger.debug(
                'Extracted formatted_response from tool output'
              );
              return parsed.formatted_response as string;
            }
          } catch {
            // Not JSON, continue
          }
        }
      }

      // Also check rawItem structure from SDK
      const rawItem = item.rawItem as Record<string, unknown> | undefined;
      if (rawItem) {
        // Check rawItem.output directly
        const rawOutput = rawItem.output as
          | string
          | Record<string, unknown>
          | undefined;
        if (
          typeof rawOutput === 'string' &&
          rawOutput.includes('formatted_response')
        ) {
          try {
            const parsed = JSON.parse(rawOutput);
            if (parsed.formatted_response) {
              policyLogger.debug(
                'Extracted formatted_response from rawItem.output'
              );
              return parsed.formatted_response as string;
            }
          } catch {
            // Not JSON, continue
          }
        }

        // Check if rawOutput is already an object
        if (
          typeof rawOutput === 'object' &&
          rawOutput &&
          'formatted_response' in rawOutput
        ) {
          policyLogger.debug(
            'Extracted formatted_response from rawItem object'
          );
          return (rawOutput as Record<string, unknown>)
            .formatted_response as string;
        }

        // Check nested text field
        if (rawOutput && typeof rawOutput === 'object' && 'text' in rawOutput) {
          const text = (rawOutput as Record<string, unknown>).text as string;
          if (text && text.includes('formatted_response')) {
            try {
              const parsed = JSON.parse(text);
              if (parsed.formatted_response) {
                policyLogger.debug(
                  'Extracted formatted_response from rawItem.output.text'
                );
                return parsed.formatted_response as string;
              }
            } catch {
              // Not JSON, continue
            }
          }
        }
      }

      // Check content array for function_call_result items
      const content = item.content as
        | Array<Record<string, unknown>>
        | undefined;
      if (content) {
        for (const contentItem of content) {
          if (
            contentItem.type === 'tool_result' ||
            contentItem.type === 'function_call_result'
          ) {
            const output = (contentItem.output ||
              contentItem.result ||
              contentItem.text ||
              '') as string;
            if (output.includes('formatted_response')) {
              try {
                const parsed = JSON.parse(output);
                if (parsed.formatted_response) {
                  policyLogger.debug(
                    'Extracted formatted_response from content item'
                  );
                  return parsed.formatted_response as string;
                }
              } catch {
                // Not JSON, continue
              }
            }
          }
        }
      }
    }

    // Also check output array if present (OpenAI response structure)
    const output = result.output as Array<Record<string, unknown>> | undefined;
    if (output) {
      for (const item of output) {
        // Check for message output that might contain the formatted response
        if (item.type === 'message' || item.type === 'text') {
          const text = (item.text || item.content || '') as string;
          // If text contains proper markdown links, prefer it
          if (text.includes('](https://education.nsw.gov.au/policy-library')) {
            policyLogger.debug('Found formatted response with markdown links');
            return text;
          }
        }
      }
    }

    // Check finalOutput if it contains markdown links (last resort)
    const finalOutput = result.finalOutput as string | undefined;
    if (
      finalOutput &&
      finalOutput.includes('](https://education.nsw.gov.au/policy-library')
    ) {
      policyLogger.debug('finalOutput already contains markdown links');
      return finalOutput;
    }

    return null;
  } catch (error) {
    policyLogger.debug('Error extracting formatted citations', { error });
    return null;
  }
}

/**
 * Post-process response to ensure citations have clickable links
 * Uses extracted Policy URLs from search_policies when available,
 * falls back to constructing URLs from policy codes
 */
function ensureClickableCitations(
  response: string,
  formattedResponse: string | null,
  policyUrls: Map<string, string> = new Map()
): string {
  // If response already has clickable links, return as-is
  if (response.includes('](https://education.nsw.gov.au/policy-library')) {
    return response;
  }

  // If we have a formatted response with links, use it
  if (
    formattedResponse &&
    formattedResponse.includes('](https://education.nsw.gov.au/policy-library')
  ) {
    policyLogger.debug(
      'Replacing response with formatted version containing links'
    );
    return formattedResponse;
  }

  // If response has a References section without links, try to add them
  if (response.includes('References') || response.includes('**References**')) {
    let enhancedResponse = response;
    let linksAdded = 0;

    // Normalize dashes: replace en-dash (–), non-breaking hyphen (‑), and em-dash (—) with regular hyphen
    // This makes regex matching simpler
    const normalizedResponse = response.replace(/[\u2013\u2014\u2011]/g, '-'); // en-dash, em-dash, non-breaking hyphen → hyphen

    // Extract all policy codes from normalized text
    // Pattern: PD-XXXX-XXXX or PD-XXXX-XXXX-XX (with optional suffix)
    const policyCodePattern = /PD-(\d{4})-(\d{4}(?:-\d+)?)/gi;
    const foundPolicyCodes = new Map<string, string>(); // normalized code → original match

    let match;
    while ((match = policyCodePattern.exec(normalizedResponse)) !== null) {
      const normalizedCode = `pd-${match[1]}-${match[2]}`.toLowerCase();
      if (!foundPolicyCodes.has(normalizedCode)) {
        foundPolicyCodes.set(normalizedCode, match[0]);
      }
    }

    // For each policy code, find the line in References and make it a link
    for (const [normalizedCode] of foundPolicyCodes) {
      // Prefer URL from search_policies if available, otherwise construct from code
      const url =
        policyUrls.get(normalizedCode) ||
        constructPolicyUrl(normalizedCode) ||
        `https://education.nsw.gov.au/policy-library/policies/${normalizedCode}`;

      // Pattern: "Policy Name – PD-XXXX-XXXX" or "Policy Name - PD-XXXX-XXXX" with optional suffix
      // Handle various dash types and optional parenthetical descriptions
      // Match: text before the code, the code itself, and optional (description) after
      const codeForRegex = normalizedCode
        .replace('pd-', '')
        .replace(/-/g, '[-–‑]');
      const linePattern = new RegExp(
        `^([^\\n]*?)\\s*[-–‑]\\s*PD[-–‑]${codeForRegex}(\\s*\\([^)]+\\))?\\s*$`,
        'gim'
      );

      enhancedResponse = enhancedResponse.replace(
        linePattern,
        (fullMatch, title, suffix) => {
          // Skip if already a link
          if (fullMatch.includes('](')) return fullMatch;

          const cleanTitle = title.trim();
          const cleanSuffix = suffix ? ` ${suffix.trim()}` : '';
          linksAdded++;
          return `[${cleanTitle}${cleanSuffix}](${url})`;
        }
      );
    }

    // Fallback: Convert any remaining standalone policy codes to links
    // Handles inline mentions like "as per PD-2023-0480"
    enhancedResponse = enhancedResponse.replace(
      /(?<!\[)(?<!\()PD[-–‑](\d{4})[-–‑](\d{4}(?:[-–‑]\d+)?)(?!\))/gi,
      (match, year, code) => {
        // Skip if already part of a markdown link
        if (
          enhancedResponse.includes(`](`) &&
          enhancedResponse.includes(match)
        ) {
          const idx = enhancedResponse.indexOf(match);
          // Check if this is inside a link already
          const before = enhancedResponse.substring(Math.max(0, idx - 50), idx);
          if (before.includes('[') && !before.includes(']')) {
            return match; // Inside link text
          }
        }
        const normalizedCode =
          `pd-${year}-${code.replace(/[-–‑]/g, '-')}`.toLowerCase();
        // Prefer URL from search_policies if available, then construct from code
        const url =
          policyUrls.get(normalizedCode) ||
          constructPolicyUrl(normalizedCode) ||
          `https://education.nsw.gov.au/policy-library/policies/${normalizedCode}`;
        linksAdded++;
        return `[${match}](${url})`;
      }
    );

    if (linksAdded > 0) {
      policyLogger.debug('Added clickable citation links', {
        count: linksAdded,
      });
      return enhancedResponse;
    }
  }

  return response;
}

/**
 * Core agent execution function - runs the Policy agent with conversation history
 * This function is wrapped by the HoneyHive tracer when called via runPolicyAgentStream
 * Uses smart model selection: simple queries use nano, complex queries use GPT-5.1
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

  // Smart model selection based on query complexity
  const modelSelection = selectModel({
    query: userMessage,
    conversationLength: conversationHistory.length,
  });

  policyLogger.info('Model selected', {
    model: modelSelection.model,
    isSmartModel: modelSelection.isSmartModel,
    conversationLength: conversationHistory.length,
  });

  const policyAgent = createPolicyAgent({
    query: userMessage,
    conversationLength: conversationHistory.length,
  });

  const conversationId = `${Date.now()}`;
  const runnerConfig = createRunnerConfig(conversationId, {
    model: modelSelection.model,
    isSmartModel: modelSelection.isSmartModel,
  });
  const runner = new Runner(runnerConfig);
  // Set maxTurns: 25 as safety net (default is 10, our workflow needs 8+ turns)
  const result = await runner.run(policyAgent, fullHistory, { maxTurns: 25 });

  return { result, fullHistory, modelSelection };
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
        sessionName: 'policy-chatbot',
        inputs: {
          userMessage,
          conversationLength: conversationHistory.length,
        },
        metadata: { source: 'policy-chatbot' },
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
      // Execute agent directly - tracing is now handled by the exporter
      honeyhiveLogger.debug('Starting agent execution');
      const { result, fullHistory } = await executeAgentRun(
        userMessage,
        conversationHistory
      );
      honeyhiveLogger.debug('Agent execution completed');
      updatedHistory = [...fullHistory];

      // Check if result is an async iterable (streaming)
      if (
        result &&
        typeof (result as unknown as AsyncIterable<unknown>)[
          Symbol.asyncIterator
        ] === 'function'
      ) {
        // Process streaming events - Agent SDK may send incremental or full content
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
              // Check if this is new content (not already accumulated)
              // If content starts with accumulatedContent, it's incremental
              // Otherwise, extract only the new part
              let newContent = content as string;
              if ((content as string).startsWith(accumulatedContent)) {
                newContent = (content as string).slice(
                  accumulatedContent.length
                );
              } else if (
                accumulatedContent &&
                (content as string).includes(accumulatedContent)
              ) {
                // Content contains accumulated, extract what's new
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
              // Similar deduplication for agent events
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

              // Try to extract formatted_response with clickable links from tool outputs
              const resultData = { newItems: eventData.newItems } as Record<
                string,
                unknown
              >;
              const formattedResponse =
                extractFormattedCitationsResponse(resultData);
              const policyUrls = extractPolicyUrls(resultData);

              // Ensure the response has clickable citation links
              accumulatedContent = ensureClickableCitations(
                accumulatedContent,
                formattedResponse,
                policyUrls
              );
            }

            // Flush SDK traces in background (non-blocking for faster response)
            honeyhiveLogger.debug(
              'Flushing traces (streaming complete, background)'
            );
            getGlobalTraceProvider()
              .forceFlush()
              .then(() => honeyhiveLogger.debug('Flush completed'))
              .catch((flushError) =>
                honeyhiveLogger.warn('Failed to flush traces', flushError)
              );

            // Update session in background (non-blocking)
            if (sessionId) {
              updateSession(sessionId, {
                outputs: { response: accumulatedContent },
                metrics: { responseLength: accumulatedContent.length },
                duration: Date.now() - sessionStartTime,
              }).catch((err) =>
                honeyhiveLogger.warn('Failed to update session', err)
              );
            }

            // Yield completion event
            yield {
              type: 'done',
              content: accumulatedContent,
              updatedHistory,
            };
            return; // Exit the generator
          }
        }
      } else {
        // Fallback: simulate streaming by chunking the response intelligently
        const resultObj = result as unknown as Record<string, unknown>;

        // Extract formatted_response and Policy URLs from tool outputs
        const formattedResponse = extractFormattedCitationsResponse(resultObj);
        const policyUrls = extractPolicyUrls(resultObj);

        // Extract response text - try multiple possible locations in the result
        let response = '';

        // Try finalOutput first (standard SDK location)
        if (resultObj.finalOutput) {
          response = resultObj.finalOutput as string;
        }
        // Try output_text (may be present in some response formats)
        else if (
          typeof (resultObj as Record<string, unknown>).output_text === 'string'
        ) {
          response = (resultObj as Record<string, unknown>)
            .output_text as string;
        }
        // Try extracting from output array (OpenAI response format)
        else if (Array.isArray(resultObj.output)) {
          for (const item of resultObj.output as Array<
            Record<string, unknown>
          >) {
            if (item.type === 'message' && Array.isArray(item.content)) {
              for (const content of item.content as Array<
                Record<string, unknown>
              >) {
                if (
                  content.type === 'output_text' &&
                  typeof content.text === 'string'
                ) {
                  response = content.text as string;
                  break;
                }
              }
            }
            if (response) break;
          }
        }

        policyLogger.debug('Response extracted', {
          length: response.length,
          hasReferences: response.includes('References'),
        });

        // Ensure clickable citation links (use extracted URLs from search_policies)
        response = ensureClickableCitations(
          response,
          formattedResponse,
          policyUrls
        );
        policyLogger.debug('Citations processed', {
          hasLinks: response.includes('](https://education.nsw.gov.au'),
          urlsFromFileSearch: policyUrls.size,
        });

        // Chunk by words for natural reading speed
        // Split by whitespace to preserve words, then chunk intelligently
        const words = response.split(/(\s+)/); // Split but keep whitespace
        const wordsPerChunk = 4; // Stream 4 words at a time
        const delayPerChunk = 80; // 80ms per chunk (~200-250ms per second, comfortable reading speed)

        let currentChunk: string[] = [];
        let chunkWordCount = 0;

        for (let i = 0; i < words.length; i++) {
          const word = words[i];

          // Skip only truly empty strings, preserve all whitespace including newlines
          if (word === '') continue;

          currentChunk.push(word);

          // If it's a word (not just whitespace), increment counter
          if (word.trim()) {
            chunkWordCount++;
          }

          // Yield chunk when we reach the word limit or hit punctuation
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

    // Flush SDK traces in background (non-blocking for faster response)
    honeyhiveLogger.debug(
      'Flushing traces (non-streaming complete, background)'
    );
    getGlobalTraceProvider()
      .forceFlush()
      .then(() => honeyhiveLogger.debug('Flush completed'))
      .catch((flushError) =>
        honeyhiveLogger.warn('Failed to flush traces', flushError)
      );

    // Update session in background (non-blocking)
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
