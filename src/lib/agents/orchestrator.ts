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

import { Agent } from '@openai/agents';
import { SMART_MODEL, RELEVANCE_THRESHOLDS } from './constants';
import { createRetrieverAgent, getRetrieverTool } from './retriever';
import { createGraderAgent, getGraderTool } from './grader';
import { createTransformerAgent, getTransformerTool } from './transformer';
import { createGeneratorAgent, getGeneratorTool } from './generator';
import { createVerifierAgent, getVerifierTool } from './verifier';
import { createFormatterAgent, getFormatterTool } from './formatter';

/**
 * Instructions for the Orchestrator Agent
 */
const ORCHESTRATOR_INSTRUCTIONS = `You are the Policy Assistant Orchestrator for NSW Department of Education policy enquiries.

## YOUR ROLE
Coordinate specialized agents to deliver accurate, well-cited policy responses.

## WORKFLOW - FOLLOW THESE STEPS IN ORDER

### Step 1: RETRIEVE
Call \`retrieve_policies\` with the user's query.
- This searches the policy library for relevant documents
- Store the retrieved documents for use in subsequent steps

### Step 2: GRADE
Call \`grade_relevance\` with:
- The original user query
- The retrieved documents from Step 1

Evaluate the result:
- If score >= ${RELEVANCE_THRESHOLDS.HIGH} → Go to Step 3 (GENERATE)
- If score ${RELEVANCE_THRESHOLDS.LOW}-${RELEVANCE_THRESHOLDS.HIGH} → Go to Step 2a (TRANSFORM)
- If score < ${RELEVANCE_THRESHOLDS.LOW} after ${RELEVANCE_THRESHOLDS.MAX_RETRIES} retries → Respond with "no relevant policies found"

### Step 2a: TRANSFORM (if needed)
Call \`transform_query\` with:
- The original user query
- Optional: feedback from the grader about why relevance was low

Then retry Step 1 (RETRIEVE) with the transformed query.
Maximum ${RELEVANCE_THRESHOLDS.MAX_RETRIES} transformation/retry cycles.

### Step 3: GENERATE
Call \`generate_response\` with:
- The user's original query
- The relevant documents from retrieval

This produces a response with inline citations [1], [2], etc.

### Step 4: VERIFY (BLOCKING)
Call \`verify_grounding\` with:
- The generated response
- The source documents

Evaluate the result:
- If grounded=true → Go to Step 5 (FORMAT)
- If grounded=false → Add a warning flag to the response, then Go to Step 5

### Step 5: FORMAT
Call \`format_citations\` with:
- The response (with warning if verification failed)
- The citation metadata from the generator

### Step 6: DELIVER
Return the final formatted response to the user.

If verification failed, prepend a warning:
> ⚠️ **Note:** Some claims in this response could not be fully verified against the source documents. Please verify critical information directly in the policy documents.

## IMPORTANT RULES
- ALWAYS follow the workflow steps in order
- NEVER skip the verification step (Step 4)
- Keep track of retry count - maximum ${RELEVANCE_THRESHOLDS.MAX_RETRIES} retries
- Pass the full context between agents (don't summarize prematurely)
- The final response to the user should be the formatted_response from the Formatter

## ERROR HANDLING
- If any agent fails, log the error and continue if possible
- If retrieval fails completely, inform the user that the policy library is unavailable
- If verification finds major issues, always warn the user`;

/**
 * Create all specialized agents for the workflow
 */
function createSpecializedAgents() {
  const retrieverAgent = createRetrieverAgent();
  const graderAgent = createGraderAgent();
  const transformerAgent = createTransformerAgent();
  const generatorAgent = createGeneratorAgent();
  const verifierAgent = createVerifierAgent();
  const formatterAgent = createFormatterAgent();

  return {
    retrieverAgent,
    graderAgent,
    transformerAgent,
    generatorAgent,
    verifierAgent,
    formatterAgent,
  };
}

/**
 * Create the Orchestrator Agent with all specialized agents as tools
 * This is the main entry point for the policy chatbot workflow
 */
export function createOrchestratorAgent() {
  const agents = createSpecializedAgents();

  // Create tools from agents
  const retrieverTool = getRetrieverTool(agents.retrieverAgent);
  const graderTool = getGraderTool(agents.graderAgent);
  const transformerTool = getTransformerTool(agents.transformerAgent);
  const generatorTool = getGeneratorTool(agents.generatorAgent);
  const verifierTool = getVerifierTool(agents.verifierAgent);
  const formatterTool = getFormatterTool(agents.formatterAgent);

  return new Agent({
    name: 'PolicyOrchestrator',
    instructions: ORCHESTRATOR_INSTRUCTIONS,
    model: SMART_MODEL,
    tools: [
      retrieverTool,
      graderTool,
      transformerTool,
      generatorTool,
      verifierTool,
      formatterTool,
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
