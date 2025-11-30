/**
 * Agentic RAG Tools for Policy Chatbot
 *
 * Implements three key agentic patterns:
 * 1. Corrective RAG - Grade documents and transform queries for retry
 * 2. Grounding Verification - Anti-hallucination check
 * 3. Citation Formatting - Inline citations with references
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
 * Tool: Verify response grounding
 *
 * Anti-hallucination check that verifies the generated response
 * is grounded in the source documents. Flags unsupported claims.
 */
export const verifyGrounding = tool({
  name: 'verify_grounding',
  description:
    'Verify that a response is grounded in source documents. ' +
    'Use this BEFORE delivering a response to check for hallucinations. ' +
    'If is_grounded is false, regenerate the response without unsupported claims.',
  parameters: z.object({
    response: z.string().describe('The generated response to verify'),
    source_documents: z
      .string()
      .describe('The source documents the response should be grounded in'),
  }),
  async execute({ response, source_documents }) {
    policyLogger.debug('Verifying response grounding', {
      responseLength: response.length,
      documentsLength: source_documents.length,
    });

    // Extract factual claims from response (sentences with specific statements)
    const sentences = response
      .split(/[.!?]+/)
      .filter((s) => s.trim().length > 10);
    const docLower = source_documents.toLowerCase();

    // Check each sentence for grounding
    const groundedSentences: string[] = [];
    const unsupportedClaims: string[] = [];

    for (const sentence of sentences) {
      const trimmed = sentence.trim();
      if (!trimmed) continue;

      // Skip meta-sentences (questions, transitions, etc.)
      if (
        trimmed.startsWith('Would you') ||
        trimmed.startsWith('Let me') ||
        trimmed.startsWith('I can') ||
        trimmed.includes('?')
      ) {
        groundedSentences.push(trimmed);
        continue;
      }

      // Check for grounding indicators
      const sentenceLower = trimmed.toLowerCase();
      const words = sentenceLower.split(/\s+/).filter((w) => w.length > 4);

      // Count how many significant words appear in documents
      const matchedWords = words.filter((word) => docLower.includes(word));
      const matchRatio = matchedWords.length / Math.max(words.length, 1);

      // Consider grounded if >40% of significant words appear in docs
      // or if it contains citation markers
      if (matchRatio > 0.4 || /\[\d+\]/.test(trimmed)) {
        groundedSentences.push(trimmed);
      } else if (words.length > 3) {
        // Only flag sentences with substantial content
        unsupportedClaims.push(trimmed);
      } else {
        // Short sentences get a pass
        groundedSentences.push(trimmed);
      }
    }

    const isGrounded = unsupportedClaims.length === 0;
    const confidence =
      groundedSentences.length /
      Math.max(groundedSentences.length + unsupportedClaims.length, 1);

    policyLogger.debug('Grounding verification complete', {
      isGrounded,
      confidence,
      groundedCount: groundedSentences.length,
      unsupportedCount: unsupportedClaims.length,
    });

    return JSON.stringify({
      is_grounded: isGrounded,
      confidence: Math.round(confidence * 100) / 100,
      unsupported_claims: unsupportedClaims.slice(0, 5),
      grounded_statements_count: groundedSentences.length,
      recommendation: isGrounded
        ? 'Response is grounded. Proceed with formatting citations.'
        : `Response contains ${unsupportedClaims.length} potentially unsupported claim(s). Regenerate the response, removing or qualifying these statements: ${unsupportedClaims.slice(0, 2).join('; ')}`,
    });
  },
});

/**
 * Tool: Format citations
 *
 * Formats the response with inline citations [1], [2] and
 * generates a references section with policy details.
 */
export const formatCitations = tool({
  name: 'format_citations',
  description:
    'Format a response with inline citations and a references section. ' +
    'Use this as the FINAL step before delivering a response. ' +
    'Adds [1], [2], etc. markers and creates a References section with policy sources.',
  parameters: z.object({
    response: z.string().describe('The response text to format with citations'),
    source_documents: z
      .string()
      .describe(
        'The source documents used, including any metadata about policy names and sections'
      ),
  }),
  async execute({ response, source_documents }) {
    policyLogger.debug('Formatting citations', {
      responseLength: response.length,
      documentsLength: source_documents.length,
    });

    // Extract Policy URLs from source documents (format: **Policy URL:** https://...)
    const urlPattern =
      /\*\*Policy URL:\*\*\s*(https:\/\/education\.nsw\.gov\.au\/policy-library\/policies\/[^\s\n]+)/g;
    const foundUrls = new Map<string, { title: string; url: string }>();

    let urlMatch;
    while ((urlMatch = urlPattern.exec(source_documents)) !== null) {
      const url = urlMatch[1].trim();
      // Extract policy code from URL (e.g., pd-2006-0316)
      const codeMatch = url.match(/pd-\d{4}-\d{4}(-\d+)?/i);
      const code = codeMatch ? codeMatch[0].toUpperCase() : url;

      if (!foundUrls.has(url)) {
        // Try to find the title near the URL (usually on line before or in # heading)
        const titlePattern = new RegExp(
          `#\\s*([^\\n]+)(?:[\\s\\S]*?\\*\\*Policy URL:\\*\\*\\s*${url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`,
          'i'
        );
        const titleMatch = source_documents.match(titlePattern);
        const title = titleMatch ? titleMatch[1].trim() : code;
        foundUrls.set(url, { title, url });
      }
    }

    // Fallback: Extract policy document names if no URLs found
    if (foundUrls.size === 0) {
      const policyPatterns = [
        /([A-Z][a-zA-Z\s]+(?:Policy|Procedure|Guidelines|Framework|Standard))/g,
        /PD-?\d{4}-?\d{4}[a-z]?/gi, // Policy document numbers
      ];

      for (const pattern of policyPatterns) {
        const matches = source_documents.match(pattern);
        if (matches) {
          matches.slice(0, 5).forEach((m) => {
            const clean = m.trim();
            if (!foundUrls.has(clean)) {
              // Try to construct URL from policy code
              const codeMatch = clean.match(/pd-?\d{4}-?\d{4}/i);
              if (codeMatch) {
                const normalizedCode = codeMatch[0]
                  .toLowerCase()
                  .replace(/pd(\d{4})(\d{4})/i, 'pd-$1-$2');
                const url = `https://education.nsw.gov.au/policy-library/policies/${normalizedCode}`;
                foundUrls.set(url, { title: clean, url });
              } else {
                foundUrls.set(clean, { title: clean, url: '' });
              }
            }
          });
        }
      }
    }

    // Build references from found policies
    const references: Array<{
      number: number;
      policy: string;
      url: string;
    }> = [];

    let refNumber = 1;
    for (const [, { title, url }] of foundUrls) {
      if (refNumber > 5) break; // Limit to 5 references
      references.push({
        number: refNumber,
        policy: title,
        url,
      });
      refNumber++;
    }

    // If no policies found, create a generic reference
    if (references.length === 0) {
      references.push({
        number: 1,
        policy: 'NSW Department of Education Policy',
        url: 'https://education.nsw.gov.au/policy-library',
      });
    }

    // Format the references section with clickable links
    // Use numbered list format for cleaner markdown rendering
    const referencesSection = references
      .map((ref) => {
        if (ref.url) {
          return `${ref.number}. [${ref.policy}](${ref.url})\n   NSW Department of Education Policy Library`;
        }
        return `${ref.number}. ${ref.policy}\n   NSW Department of Education Policy Library`;
      })
      .join('\n\n');

    // The agent should add inline citations during generation
    // This tool provides the formatted references section
    const formattedResponse = `${response}

---

**References:**

${referencesSection}

*For the most current information, please consult the [NSW Department of Education Policy Library](https://education.nsw.gov.au/policy-library) directly.*`;

    policyLogger.debug('Citation formatting complete', {
      referencesCount: references.length,
      outputLength: formattedResponse.length,
    });

    return JSON.stringify({
      formatted_response: formattedResponse,
      references: references.map((r) => ({
        number: r.number,
        policy: r.policy,
        url: r.url,
      })),
      citation_markers: references.map((r) => `[${r.number}]`),
      instruction:
        'Deliver this formatted response to the user. Ensure inline citations [1], [2], etc. are included in the response body where you reference specific policy content.',
    });
  },
});

/**
 * Export all policy tools
 * Note: verify_grounding and format_citations are kept for potential future use
 * but not included in the default set - the simplified workflow lets the LLM
 * generate responses directly with citations
 */
export function createPolicyTools() {
  return [gradeDocuments, transformQuery];
}
