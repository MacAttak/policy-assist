/**
 * Upstash Vector Store Integration
 *
 * This module provides the vector search tool for the policy assistant agent.
 * It replaces the OpenAI file_search tool with Upstash Vector for faster retrieval
 * and structured metadata access.
 */

import { Index } from '@upstash/vector';
import { tool } from '@openai/agents';
import { z } from 'zod';
import { policyLogger } from './logger';

// ============================================================
// TYPES
// ============================================================

interface PolicyChunkMetadata {
  policyCode: string;
  policyUrl: string;
  policyTitle: string;
  chunkIndex: number;
  totalChunks: number;
  sectionTitle: string;
  referenceNumber: string;
  lastUpdated: string;
  filename: string;
  [key: string]: string | number;
}

export interface PolicySearchResult {
  id: string;
  score: number;
  content: string;
  metadata: PolicyChunkMetadata;
}

// ============================================================
// UPSTASH VECTOR CLIENT
// ============================================================

let vectorIndex: Index | null = null;

/**
 * Get or create the Upstash Vector client (singleton)
 */
function getVectorIndex(): Index {
  if (!vectorIndex) {
    const url = process.env.UPSTASH_VECTOR_REST_URL;
    const token = process.env.UPSTASH_VECTOR_REST_TOKEN;

    if (!url || !token) {
      throw new Error(
        'Missing UPSTASH_VECTOR_REST_URL or UPSTASH_VECTOR_REST_TOKEN environment variables'
      );
    }

    vectorIndex = new Index({ url, token });
  }

  return vectorIndex;
}

/**
 * Get the namespace based on environment
 * - Production deployment → 'production' namespace
 * - Preview/local dev → 'preview' namespace
 */
function getNamespace(): string {
  const env = process.env.VERCEL_ENV;
  return env === 'production' ? 'production' : 'preview';
}

// ============================================================
// SEARCH FUNCTION
// ============================================================

/**
 * Search policies in Upstash Vector Store
 * Uses Upstash's hosted embedding model for query vectorization
 */
export async function searchPolicies(
  query: string,
  topK: number = 5,
  scoreThreshold: number = 0.5
): Promise<PolicySearchResult[]> {
  const index = getVectorIndex();
  const namespace = getNamespace();
  const target = index.namespace(namespace);

  policyLogger.debug('Searching Upstash Vector', {
    query: query.substring(0, 100),
    topK,
    namespace,
    scoreThreshold,
  });

  const startTime = Date.now();

  const results = await target.query({
    data: query, // Upstash generates embedding from text
    topK,
    includeMetadata: true,
    includeData: true, // Include original chunk content
  });

  const latencyMs = Date.now() - startTime;

  // Filter by score threshold and format results
  const filtered = results
    .filter((r) => r.score >= scoreThreshold)
    .map((r) => ({
      id: r.id as string,
      score: r.score,
      content: (r.data as string) || '',
      metadata: r.metadata as PolicyChunkMetadata,
    }));

  policyLogger.debug('Search complete', {
    totalResults: results.length,
    filteredResults: filtered.length,
    latencyMs,
  });

  return filtered;
}

// ============================================================
// AGENT TOOL
// ============================================================

/**
 * Tool: Search policies using Upstash Vector Store
 * Replaces OpenAI fileSearchTool
 */
export const policySearchTool = tool({
  name: 'search_policies',
  description:
    'Search the NSW Department of Education policy library. ' +
    'Returns relevant policy document chunks with their content and metadata including ' +
    'policy URLs for citations. Use this to find policies related to the user query.',
  parameters: z.object({
    query: z.string().describe('The search query to find relevant policies'),
    max_results: z
      .number()
      .optional()
      .default(5)
      .describe('Maximum number of results to return (default: 5)'),
  }),
  execute: async ({ query, max_results }) => {
    policyLogger.debug('Policy search tool called', {
      queryLength: query.length,
      maxResults: max_results,
    });

    try {
      const results = await searchPolicies(query, max_results);

      if (results.length === 0) {
        return JSON.stringify({
          found: false,
          message: 'No relevant policies found for the query.',
          count: 0,
          policies: [],
        });
      }

      // Format results for the agent with all metadata
      const policies = results.map((r, i) => ({
        index: i + 1,
        policyCode: r.metadata.policyCode,
        policyUrl: r.metadata.policyUrl, // Direct access - no regex needed!
        policyTitle: r.metadata.policyTitle,
        sectionTitle: r.metadata.sectionTitle,
        referenceNumber: r.metadata.referenceNumber,
        lastUpdated: r.metadata.lastUpdated,
        relevanceScore: Math.round(r.score * 100) / 100,
        content: r.content,
      }));

      return JSON.stringify({
        found: true,
        count: policies.length,
        policies,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      policyLogger.error('Policy search failed', { error: message });

      return JSON.stringify({
        found: false,
        message: `Search failed: ${message}`,
        count: 0,
        policies: [],
      });
    }
  },
});

// ============================================================
// UTILITY EXPORTS
// ============================================================

/**
 * Clear the vector index singleton (useful for testing)
 */
export function resetVectorIndex(): void {
  vectorIndex = null;
}

/**
 * Get info about the current vector store configuration
 */
export function getVectorStoreInfo(): {
  namespace: string;
  hasCredentials: boolean;
} {
  return {
    namespace: getNamespace(),
    hasCredentials: !!(
      process.env.UPSTASH_VECTOR_REST_URL &&
      process.env.UPSTASH_VECTOR_REST_TOKEN
    ),
  };
}
