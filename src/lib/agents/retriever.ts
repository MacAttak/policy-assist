/**
 * Retriever Agent
 *
 * Fast agent (GPT-5 Mini) that executes file_search to retrieve
 * relevant policy documents from the vector store.
 *
 * Model: gpt-5-mini-2025-08-07 + low reasoning
 * Role: Execute file_search, return relevant chunks with metadata
 * Latency: ~500ms
 */

import { Agent, fileSearchTool } from '@openai/agents';
import { VECTOR_STORE_ID, MINI_MODEL } from './constants';

/**
 * Instructions for the Retriever Agent
 */
const RETRIEVER_INSTRUCTIONS = `You are a policy document retriever for the NSW Department of Education policy library.

## YOUR TASK
Search the policy vector store to find documents relevant to the user's query.

## PROCESS
1. Use the file_search tool to search for relevant policy documents
2. Return ALL retrieved content exactly as provided - do not summarize or modify
3. Preserve all metadata including Policy URLs, policy codes, and section headers

## IMPORTANT
- Return the COMPLETE content from file_search - the downstream agents need full context
- Do NOT summarize, truncate, or paraphrase the documents
- Include any metadata markers like "**Policy URL:**" exactly as they appear
- If no relevant documents are found, state that clearly

## OUTPUT FORMAT
Return the retrieved documents in their original format, preserving:
- Policy names and codes (e.g., PD-2023-0480)
- Policy URLs (e.g., **Policy URL:** https://education.nsw.gov.au/...)
- Section headers and content structure
- All relevant text that may help answer the query`;

/**
 * Create the Retriever Agent
 * Uses GPT-5 Mini with low reasoning for fast file_search execution
 */
export function createRetrieverAgent() {
  // Configure file_search with limits to prevent timeouts
  const fileSearch = fileSearchTool([VECTOR_STORE_ID], {
    maxNumResults: 5, // Limit to top 5 most relevant documents
    rankingOptions: {
      score_threshold: 0.5, // Only include docs with 50%+ relevance
    },
  });

  return new Agent({
    name: 'PolicyRetriever',
    instructions: RETRIEVER_INSTRUCTIONS,
    model: MINI_MODEL,
    tools: [fileSearch],
    modelSettings: {
      reasoning: {
        effort: 'low',
        summary: 'auto',
      },
    },
  });
}

/**
 * Get the Retriever Agent as a tool for the Orchestrator
 * This allows the Orchestrator to delegate retrieval tasks
 */
export function getRetrieverTool(
  agent: ReturnType<typeof createRetrieverAgent>
) {
  return agent.asTool({
    toolName: 'retrieve_policies',
    toolDescription:
      'Search the NSW DoE policy library for documents relevant to a query. ' +
      'Returns the full content of matching policy documents with metadata. ' +
      'Use this as the first step to find relevant policy information.',
  });
}
