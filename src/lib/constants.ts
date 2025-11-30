/**
 * Application-wide constants
 */

export const RATE_LIMITS = {
  /** Maximum requests per minute per user */
  PER_MINUTE: 10,
  /** Maximum requests per day per user */
  PER_DAY: 100,
} as const;

/**
 * Test environment rate limits (much higher to prevent E2E test failures)
 * Used only in local development, not for preview or production deployments
 */
export const TEST_RATE_LIMITS = {
  /** Maximum requests per minute per user in test environments */
  PER_MINUTE: 1000,
  /** Maximum requests per day per user in test environments */
  PER_DAY: 10000,
} as const;

/**
 * Check if the current environment should use production rate limits
 * Returns false only for local development (dev server, unit tests, E2E tests)
 * Preview and production deployments always use production limits
 */
export function shouldUseProductionLimits(): boolean {
  // Use production limits for all Vercel environments (production, preview)
  // Only use test limits for local development (no VERCEL_ENV set)
  return process.env.VERCEL_ENV !== undefined;
}

export const CONVERSATION_TTL = 60 * 60 * 24 * 7; // 7 days in seconds

// ============================================================
// AGENT CONFIGURATION
// ============================================================

/**
 * Maximum number of agent turns (tool calls + responses) per conversation message.
 * Default is 10, but our Corrective RAG workflow may need:
 * - search_policies (1)
 * - grade_documents (1)
 * - transform_query + retry search (2)
 * - grade again (1)
 * - response generation (1)
 * Plus buffer for complex multi-policy queries.
 */
export const AGENT_MAX_TURNS = 25;

// ============================================================
// INPUT VALIDATION
// ============================================================

/**
 * Maximum allowed characters in a user message.
 * Protects against excessive token usage and potential abuse.
 */
export const MAX_MESSAGE_LENGTH = 4000;

// ============================================================
// STREAMING CONFIGURATION
// ============================================================

/**
 * Delay between streaming chunks in real-time streaming mode (milliseconds).
 * Creates natural reading pace without feeling sluggish.
 */
export const STREAM_CHUNK_DELAY_MS = 30;

/**
 * Delay between word chunks in simulated streaming mode (milliseconds).
 * Slightly longer to account for larger chunks (~4 words at a time).
 */
export const STREAM_WORD_CHUNK_DELAY_MS = 80;

/**
 * Number of words to send per chunk in simulated streaming mode.
 * Balances smooth rendering with network efficiency.
 */
export const STREAM_WORDS_PER_CHUNK = 4;
