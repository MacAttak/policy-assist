/**
 * Agentic RAG Tools for Policy Chatbot
 *
 * Implements Corrective RAG pattern:
 * 1. Grade documents for relevance
 * 2. Transform queries for retry when relevance is low
 */

import { tool } from '@openai/agents';
import { z } from 'zod';
import { policyLogger } from './logger';

/**
 * Tool: Grade retrieved documents for relevance
 *
 * Uses LLM-as-Judge pattern to assess whether retrieved documents
 * are relevant to the user's query. Returns a score and verdict
 * to guide the corrective RAG loop.
 */
export const gradeDocuments = tool({
  name: 'grade_documents',
  description:
    'Grade the relevance of retrieved documents to the user query. ' +
    'Use this AFTER search_policies to assess if the retrieved content is relevant. ' +
    'If relevance_score < 0.5, consider using transform_query and retrying retrieval.',
  parameters: z.object({
    query: z.string().describe('The original user query'),
    documents: z
      .string()
      .describe(
        'The retrieved document content from search_policies to evaluate'
      ),
  }),
  async execute({ query, documents }) {
    policyLogger.debug('Grading documents for relevance', {
      queryLength: query.length,
      documentsLength: documents.length,
    });

    // Check for empty or minimal content - return explicit instruction to call search_policies first
    if (!documents || documents.trim().length < 50) {
      return JSON.stringify({
        relevance_score: 0.0,
        verdict: 'no_documents',
        reasoning:
          'No documents provided. You must call search_policies FIRST to retrieve documents before grading.',
        suggestion:
          'Call search_policies with the user query to retrieve policy documents, then call grade_documents with the results.',
        action_required: 'search_policies',
      });
    }

    // Analyze document-query alignment
    // This is a heuristic approach - the agent will use its judgment to score
    const queryTerms = query.toLowerCase().split(/\s+/);
    const docLower = documents.toLowerCase();

    // Count how many query terms appear in documents
    const matchedTerms = queryTerms.filter(
      (term) => term.length > 3 && docLower.includes(term)
    );
    const termMatchRatio = matchedTerms.length / Math.max(queryTerms.length, 1);

    // Check for policy-specific indicators
    const hasPolicyIndicators =
      docLower.includes('policy') ||
      docLower.includes('procedure') ||
      docLower.includes('requirement') ||
      docLower.includes('must') ||
      docLower.includes('shall') ||
      docLower.includes('department of education') ||
      docLower.includes('nsw');

    // Calculate base relevance score
    let relevanceScore = termMatchRatio * 0.6;
    if (hasPolicyIndicators) {
      relevanceScore += 0.3;
    }
    if (documents.length > 500) {
      relevanceScore += 0.1; // Bonus for substantial content
    }

    // Clamp score between 0 and 1
    relevanceScore = Math.min(1.0, Math.max(0.0, relevanceScore));

    // Determine verdict (lowered thresholds for faster responses)
    let verdict: 'relevant' | 'partially_relevant' | 'not_relevant';
    let reasoning: string;

    if (relevanceScore >= 0.5) {
      verdict = 'relevant';
      reasoning =
        'Retrieved documents contain policy content relevant to the query.';
    } else if (relevanceScore >= 0.3) {
      verdict = 'partially_relevant';
      reasoning =
        'Retrieved documents contain some relevant content but may not fully address the query. Consider refining the search.';
    } else {
      verdict = 'not_relevant';
      reasoning =
        'Retrieved documents do not appear to address the query. Query transformation recommended.';
    }

    policyLogger.debug('Document grading complete', {
      relevanceScore,
      verdict,
      termMatchRatio,
      hasPolicyIndicators,
    });

    return JSON.stringify({
      relevance_score: Math.round(relevanceScore * 100) / 100,
      verdict,
      reasoning,
      matched_terms: matchedTerms.slice(0, 10),
      suggestion:
        verdict === 'not_relevant'
          ? 'Use transform_query to rewrite the query with policy-specific terminology.'
          : verdict === 'partially_relevant'
            ? 'Consider expanding the search or clarifying the specific policy area.'
            : 'Proceed with generating a response from these documents.',
    });
  },
});

/**
 * Tool: Transform query for better retrieval
 *
 * Rewrites the user query to improve retrieval results.
 * Used when initial retrieval yields poor relevance scores.
 */
export const transformQuery = tool({
  name: 'transform_query',
  description:
    'Transform a query to improve retrieval results. ' +
    'Use this when grade_documents returns low relevance (< 0.7). ' +
    'Expands terminology, adds policy-specific language, and clarifies intent.',
  parameters: z.object({
    original_query: z.string().describe('The original user query'),
    failed_context: z
      .string()
      .default('')
      .describe('Summary of what was retrieved that was not relevant'),
    grading_feedback: z
      .string()
      .default('')
      .describe('Feedback from grade_documents on why relevance was low'),
  }),
  async execute({ original_query, failed_context, grading_feedback }) {
    policyLogger.debug('Transforming query for better retrieval', {
      originalQueryLength: original_query.length,
      hasFailedContext: !!failed_context,
      hasGradingFeedback: !!grading_feedback,
    });

    // Common query transformations for policy domain
    const transformations: Record<string, string[]> = {
      // Common terms to policy language
      phone: ['mobile device', 'telecommunications', 'electronic device'],
      student: ['pupil', 'learner', 'child', 'young person'],
      teacher: ['staff', 'educator', 'employee', 'teaching staff'],
      parent: ['carer', 'guardian', 'family'],
      bullying: ['harassment', 'student welfare', 'anti-bullying'],
      safety: ['risk management', 'duty of care', 'workplace health'],
      excursion: ['school trip', 'external activity', 'off-site activity'],
      suspension: ['discipline', 'student management', 'behaviour'],
      abuse: ['child protection', 'mandatory reporting', 'safeguarding'],
      injury: ['incident', 'accident', 'workplace safety', 'first aid'],
      complaint: ['grievance', 'concerns', 'feedback'],
      privacy: ['information management', 'data protection', 'confidentiality'],
    };

    // Build improved query
    let improvedQuery = original_query;

    // Add NSW DoE context if not present
    if (
      !original_query.toLowerCase().includes('nsw') &&
      !original_query.toLowerCase().includes('department')
    ) {
      improvedQuery = `NSW Department of Education ${improvedQuery}`;
    }

    // Add "policy" or "procedure" if not present
    if (
      !original_query.toLowerCase().includes('policy') &&
      !original_query.toLowerCase().includes('procedure')
    ) {
      improvedQuery = `${improvedQuery} policy procedure`;
    }

    // Apply term expansions
    const expansions: string[] = [];
    for (const [term, replacements] of Object.entries(transformations)) {
      if (original_query.toLowerCase().includes(term)) {
        expansions.push(...replacements);
      }
    }

    if (expansions.length > 0) {
      improvedQuery = `${improvedQuery} ${expansions.slice(0, 3).join(' ')}`;
    }

    // Determine transformation strategy
    let strategy: string;
    if (expansions.length > 0) {
      strategy = 'term_expansion';
    } else if (!original_query.toLowerCase().includes('policy')) {
      strategy = 'policy_context_addition';
    } else {
      strategy = 'query_clarification';
    }

    policyLogger.debug('Query transformation complete', {
      strategy,
      expansionsApplied: expansions.length,
      improvedQueryLength: improvedQuery.length,
    });

    return JSON.stringify({
      improved_query: improvedQuery.trim(),
      strategy,
      changes_made: [
        expansions.length > 0
          ? `Added policy terminology: ${expansions.slice(0, 3).join(', ')}`
          : null,
        !original_query.toLowerCase().includes('nsw')
          ? 'Added NSW Department of Education context'
          : null,
        !original_query.toLowerCase().includes('policy')
          ? 'Added policy/procedure keywords'
          : null,
      ].filter(Boolean),
      recommendation:
        'Use this improved query with search_policies to retrieve more relevant documents.',
    });
  },
});

/**
 * Export policy tools for the agent
 */
export function createPolicyTools() {
  return [gradeDocuments, transformQuery];
}
