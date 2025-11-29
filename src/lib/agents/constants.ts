/**
 * Shared constants for multi-agent workflow
 *
 * Model selection philosophy:
 * - GPT-5.1: Orchestration, Generation, Verification (complex reasoning required)
 * - Mini: Retrieval, Grading, Transformation, Formatting (deterministic/simple tasks)
 */

// Vector Store Configuration
export const VECTOR_STORE_ID =
  process.env.OPENAI_VECTOR_STORE_ID || 'vs_692a42eb084081918582c1380ae1cf07';

// Model Configuration
export const MINI_MODEL = 'gpt-5-mini-2025-08-07';
export const SMART_MODEL = 'gpt-5.1-2025-11-13';

// Workflow Configuration
export const WORKFLOW_NAME = 'Policy Library Chatbot';

// Relevance thresholds for CRAG workflow
export const RELEVANCE_THRESHOLDS = {
  HIGH: 0.6, // Proceed directly to generation
  LOW: 0.3, // Retry with transformed query
  MAX_RETRIES: 2, // Maximum query transformation retries
} as const;

// Policy URL base for constructing links
export const POLICY_URL_BASE =
  'https://education.nsw.gov.au/policy-library/policies';
