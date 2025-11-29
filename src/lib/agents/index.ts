/**
 * Multi-Agent Workflow Module
 *
 * Exports the orchestrator agent and all specialized agents for the
 * NSW DoE Policy Chatbot multi-agent workflow.
 *
 * Architecture:
 * - Orchestrator: Coordinates workflow (GPT-5.1 + low reasoning)
 * - Retriever: file_search execution (Mini + low)
 * - Grader: Relevance evaluation (Mini + low)
 * - Transformer: Query rewriting (Mini + low)
 * - Generator: Response generation (GPT-5.1 + medium)
 * - Verifier: Grounding verification (GPT-5.1 + high)
 * - Formatter: Citation link formatting (Mini + low)
 */

// Main orchestrator - primary entry point
export {
  createOrchestratorAgent,
  createSpecializedAgents,
} from './orchestrator';

// Individual agent factories (for testing/direct access)
export { createRetrieverAgent, getRetrieverTool } from './retriever';
export { createGraderAgent, getGraderTool } from './grader';
export { createTransformerAgent, getTransformerTool } from './transformer';
export { createGeneratorAgent, getGeneratorTool } from './generator';
export { createVerifierAgent, getVerifierTool } from './verifier';
export { createFormatterAgent, getFormatterTool } from './formatter';

// Shared constants
export {
  VECTOR_STORE_ID,
  MINI_MODEL,
  SMART_MODEL,
  WORKFLOW_NAME,
  RELEVANCE_THRESHOLDS,
  POLICY_URL_BASE,
} from './constants';

// Zod schemas for structured outputs
export {
  GraderOutputSchema,
  VerifierOutputSchema,
  TransformerOutputSchema,
  FormatterOutputSchema,
  GeneratorOutputSchema,
  RetrieverOutputSchema,
} from './schemas';

// Type exports
export type {
  GraderOutput,
  VerifierOutput,
  TransformerOutput,
  FormatterOutput,
  GeneratorOutput,
  RetrieverOutput,
} from './schemas';
