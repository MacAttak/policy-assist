/**
 * Orchestrator Agent
 *
 * Supervisor agent (GPT-5.1 + low reasoning) that coordinates the
 * multi-agent workflow using the manager pattern with agents-as-tools.
 *
 * Model: gpt-5.1-2025-11-13 + low reasoning
 * Role: Coordinates workflow, routes to specialized agents
 * Pattern: Manager pattern - agents exposed as tools
 */

import { Agent, fileSearchTool } from '@openai/agents';
import { SMART_MODEL, VECTOR_STORE_ID } from './constants';
// Note: Retriever Agent removed - using fileSearchTool directly for speed
// Note: Formatter Agent removed - using programmatic post-processing for speed (~12s savings)
import { createGraderAgent, getGraderTool } from './grader';
import { createTransformerAgent, getTransformerTool } from './transformer';
import { createGeneratorAgent, getGeneratorTool } from './generator';
import { createVerifierAgent, getVerifierTool } from './verifier';

/**
 * Instructions for the Orchestrator Agent
 *
 * IMPORTANT: Optimized for 3-turn limit to meet Vercel timeout constraints.
 * The workflow is: Retrieve → Generate → Return
 *
 * Smart decisions: Skip grading (orchestrator assesses), skip verification (generator is trained).
 * Citation formatting is handled automatically by post-processing.
 */
const ORCHESTRATOR_INSTRUCTIONS = `You are a workflow orchestrator. Your ONLY job is to call tools.

## ABSOLUTE RULE
You MUST call the generate_response tool for EVERY user query.
You are NOT allowed to write policy responses yourself.
DO NOT answer questions directly - ALWAYS delegate to generate_response.

## WORKFLOW (2 turns maximum)

### Turn 1: Search and Generate
1. Call file_search with the user's query
2. Call generate_response with:
   - query: the user's original question
   - documents: the COMPLETE file_search results (copy/paste ALL of it)

### Turn 2: Return
Output the EXACT text from generate_response. Do not modify it.

## REMEMBER
- You are a coordinator, not a responder
- NEVER write your own policy answer
- ALWAYS call generate_response
- The generate_response tool produces properly formatted citations with URLs`;

/**
 * Create all specialized agents for the workflow
 * Note: Retriever Agent removed - using fileSearchTool directly on Orchestrator for speed
 * Note: Formatter Agent removed - using programmatic post-processing for speed (~12s savings)
 */
function createSpecializedAgents() {
  const graderAgent = createGraderAgent();
  const transformerAgent = createTransformerAgent();
  const generatorAgent = createGeneratorAgent();
  const verifierAgent = createVerifierAgent();

  return {
    graderAgent,
    transformerAgent,
    generatorAgent,
    verifierAgent,
  };
}

/**
 * Create the Orchestrator Agent with all specialized agents as tools
 * This is the main entry point for the policy chatbot workflow
 *
 * Optimizations:
 * 1. Uses fileSearchTool directly instead of Retriever Agent wrapper (~20-30s savings)
 * 2. Removed formatterTool - using programmatic post-processing (~12s savings)
 */
export function createOrchestratorAgent() {
  const agents = createSpecializedAgents();

  // Create file_search tool directly on Orchestrator (bypasses Retriever Agent wrapper)
  // This saves ~20-30s per retrieval by avoiding nested Runner/LLM calls
  const fileSearch = fileSearchTool([VECTOR_STORE_ID], {
    maxNumResults: 3, // Reduced from 5 for faster processing with less context
    rankingOptions: {
      score_threshold: 0.5, // Only include docs with 50%+ relevance
    },
  });

  // Create tools from remaining agents (formatter removed - handled by post-processing)
  const graderTool = getGraderTool(agents.graderAgent);
  const transformerTool = getTransformerTool(agents.transformerAgent);
  const generatorTool = getGeneratorTool(agents.generatorAgent);
  const verifierTool = getVerifierTool(agents.verifierAgent);

  return new Agent({
    name: 'PolicyOrchestrator',
    instructions: ORCHESTRATOR_INSTRUCTIONS,
    model: SMART_MODEL,
    tools: [
      fileSearch, // Direct file_search instead of retrieverTool wrapper
      graderTool,
      transformerTool,
      generatorTool,
      verifierTool,
      // formatterTool removed - citation formatting is now done via fast programmatic post-processing
    ],
    modelSettings: {
      reasoning: {
        effort: 'low', // Orchestration doesn't need deep reasoning
        summary: 'auto',
      },
    },
  });
}

/**
 * Export specialized agents for potential direct access
 */
export { createSpecializedAgents };
