import { auth } from '@clerk/nextjs/server';
import { NextRequest } from 'next/server';
import { AgentInputItem } from '@openai/agents';
import { runPolicyAgentStream } from '@/lib/agent-stream';
import { checkRateLimit } from '@/lib/rate-limit';
import { getConversation, addMessage } from '@/lib/conversation';
import { trace } from '@opentelemetry/api';
import { apiLogger } from '@/lib/logger';
import { MAX_MESSAGE_LENGTH } from '@/lib/constants';

export const runtime = 'nodejs'; // Agent SDK requires Node runtime
export const maxDuration = 180; // 180 second timeout for complex agentic RAG processing

export async function POST(req: NextRequest) {
  const tracer = trace.getTracer('policy-chatbot');

  return tracer.startActiveSpan('chat.stream', async (span) => {
    try {
      // 1. Verify authentication
      const { userId } = await auth();
      if (!userId) {
        span.recordException(new Error('Unauthorized'));
        span.setStatus({ code: 2 }); // Error
        span.end();
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      span.setAttribute('user.id', userId);

      // 2. Check rate limits
      const rateLimitStatus = await checkRateLimit(userId);
      if (!rateLimitStatus.allowed) {
        span.addEvent('rate_limit_exceeded');
        span.end();
        return new Response(
          JSON.stringify({
            error: 'Rate limit exceeded',
            minuteRemaining: rateLimitStatus.minuteRemaining,
            dayRemaining: rateLimitStatus.dayRemaining,
          }),
          { status: 429, headers: { 'Content-Type': 'application/json' } }
        );
      }

      // 3. Parse request
      const { message } = await req.json();
      if (!message || typeof message !== 'string') {
        span.recordException(new Error('Invalid message'));
        span.setStatus({ code: 2 });
        span.end();
        return new Response(JSON.stringify({ error: 'Invalid message' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      // 4. Validate message length
      if (message.length > MAX_MESSAGE_LENGTH) {
        span.recordException(
          new Error(`Message too long: ${message.length} chars`)
        );
        span.setStatus({ code: 2 });
        span.end();
        return new Response(
          JSON.stringify({
            error: `Message too long. Maximum ${MAX_MESSAGE_LENGTH} characters allowed.`,
          }),
          {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }

      // 5. Get conversation history
      const conversation = await getConversation(userId);
      const agentHistory = conversation?.agentHistory || [];

      // 6. Create streaming response
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          try {
            let fullResponse = '';
            let finalHistory: AgentInputItem[] = [];

            // Stream agent response (HoneyHive tracing is handled in agent-stream.ts via custom exporter)
            for await (const event of runPolicyAgentStream(
              message,
              agentHistory
            )) {
              if (event.type === 'content' && event.content) {
                // Only send new content (prevent duplicates)
                const newContent = event.content;
                if (newContent && newContent.length > 0) {
                  const data = JSON.stringify({
                    type: 'content',
                    content: newContent,
                  });
                  controller.enqueue(encoder.encode(`data: ${data}\n\n`));
                  fullResponse += newContent;
                }
              } else if (event.type === 'done' || event.type === 'complete') {
                // Stream complete - use sanitized content if available
                let finalContent = fullResponse;

                if (event.content) {
                  // Use the sanitized content from the complete event
                  finalContent = event.content;
                }
                if (event.updatedHistory) {
                  finalHistory = event.updatedHistory;
                }

                // Save conversation state with sanitized content
                const updatedHistory: AgentInputItem[] =
                  finalHistory.length > 0
                    ? finalHistory
                    : [
                        ...agentHistory,
                        {
                          role: 'user' as const,
                          content: [
                            { type: 'input_text' as const, text: message },
                          ],
                        },
                        {
                          role: 'assistant' as const,
                          status: 'completed' as const,
                          content: [
                            {
                              type: 'output_text' as const,
                              text: finalContent,
                            },
                          ],
                        },
                      ];

                await addMessage(
                  userId,
                  { role: 'user', content: message, timestamp: new Date() },
                  updatedHistory
                );
                await addMessage(
                  userId,
                  {
                    role: 'assistant',
                    content: finalContent,
                    timestamp: new Date(),
                  },
                  updatedHistory
                );

                // Send completion event
                const completionData = JSON.stringify({
                  type: 'done',
                  usage: {
                    minuteRemaining: rateLimitStatus.minuteRemaining - 1,
                    dayRemaining: rateLimitStatus.dayRemaining - 1,
                  },
                });
                controller.enqueue(
                  encoder.encode(`data: ${completionData}\n\n`)
                );
                controller.close();
                span.end(); // End span on success
              } else if (event.type === 'error') {
                // Send error
                const errorData = JSON.stringify({
                  type: 'error',
                  error: event.error,
                });
                controller.enqueue(encoder.encode(`data: ${errorData}\n\n`));
                controller.close();
                span.recordException(new Error(event.error));
                span.setStatus({ code: 2 });
                span.end();
              }
            }
          } catch (error) {
            apiLogger.error('Chat stream error', error);
            const errorData = JSON.stringify({
              type: 'error',
              error:
                error instanceof Error
                  ? error.message
                  : 'Internal server error',
            });
            controller.enqueue(encoder.encode(`data: ${errorData}\n\n`));
            controller.close();
            span.recordException(error as Error);
            span.setStatus({ code: 2 });
            span.end();
          }
        },
      });

      return new Response(stream, {
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        },
      });
    } catch (error) {
      apiLogger.error('Chat API error', error);
      span.recordException(error as Error);
      span.setStatus({ code: 2 });
      span.end();
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  });
}
