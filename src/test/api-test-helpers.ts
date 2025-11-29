import { vi, expect } from 'vitest';

/**
 * Common test helpers for API route tests
 */

export const createMockRateLimitResponse = (overrides?: {
  allowed?: boolean;
  minuteRemaining?: number;
  dayRemaining?: number;
}) => ({
  allowed: overrides?.allowed ?? true,
  minuteRemaining: overrides?.minuteRemaining ?? 10,
  dayRemaining: overrides?.dayRemaining ?? 100,
  resetMinute: new Date(Date.now() + 60000),
  resetDay: new Date(Date.now() + 86400000),
});

export const createMockConversationState = (overrides?: {
  messages?: any[];
  agentHistory?: any[];
}) => ({
  messages: overrides?.messages ?? [],
  agentHistory: overrides?.agentHistory ?? [],
});

export const setupAuthMock = (
  auth: any,
  userId: string | null = 'test-user-id'
) => {
  vi.mocked(auth).mockResolvedValue({ userId } as any);
};

export const setupRateLimitMock = (
  checkRateLimit: any,
  options?: Parameters<typeof createMockRateLimitResponse>[0]
) => {
  vi.mocked(checkRateLimit).mockResolvedValue(
    createMockRateLimitResponse(options)
  );
};

export const setupConversationMock = (
  getConversation: any,
  state: ReturnType<typeof createMockConversationState> | null = null
) => {
  vi.mocked(getConversation).mockResolvedValue(state as any);
};

export const setupAddMessageMock = (addMessage: any) => {
  vi.mocked(addMessage).mockResolvedValue({
    messages: [],
    agentHistory: [],
  } as any);
};

export const setupStreamMock = (
  runPolicyAgentStream: any,
  events: Array<{
    type: 'content' | 'done' | 'complete' | 'error';
    content?: string;
    error?: string;
  }>
) => {
  const mockStream = (async function* () {
    for (const event of events) {
      yield event as any;
    }
  })();
  vi.mocked(runPolicyAgentStream).mockReturnValue(mockStream);
};

export const setupAuthenticatedRequest = (
  auth: any,
  checkRateLimit: any,
  getConversation: any,
  options?: {
    rateLimitAllowed?: boolean;
    conversationState?: any;
  }
) => {
  setupAuthMock(auth);
  setupRateLimitMock(checkRateLimit, {
    allowed: options?.rateLimitAllowed ?? true,
  });
  setupConversationMock(getConversation, options?.conversationState ?? null);
};

export const createMockMessages = (count: number = 2) => {
  const messages = [];
  for (let i = 0; i < count; i++) {
    messages.push({
      role: i % 2 === 0 ? ('user' as const) : ('assistant' as const),
      content: i % 2 === 0 ? `Message ${i + 1}` : `Response ${i + 1}`,
      timestamp: new Date(),
    });
  }
  return messages;
};

/**
 * Common test assertion helpers
 */
export const expectUnauthorized = async (response: Response) => {
  expect(response.status).toBe(401);
  const data = await response.json();
  expect(data.error).toBe('Unauthorized');
};

export const expectInternalServerError = async (response: Response) => {
  expect(response.status).toBe(500);
  const data = await response.json();
  expect(data.error).toBe('Internal server error');
};

export const expectSuccess = async (response: Response) => {
  expect(response.status).toBe(200);
};
