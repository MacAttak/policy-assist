/**
 * Zod schemas for multi-agent structured outputs
 *
 * These schemas define the structured data formats that agents return,
 * enabling type-safe communication between agents in the workflow.
 */

import { z } from 'zod';

/**
 * Schema for Grader Agent output
 * Evaluates document relevance to the user query
 */
export const GraderOutputSchema = z.object({
  score: z
    .number()
    .min(0)
    .max(1)
    .describe(
      'Relevance score from 0.0 (not relevant) to 1.0 (highly relevant)'
    ),
  verdict: z
    .enum(['relevant', 'partial', 'not_relevant'])
    .describe('Quick classification of document relevance'),
  reasoning: z
    .string()
    .describe('Brief explanation of why the documents are or are not relevant'),
});

export type GraderOutput = z.infer<typeof GraderOutputSchema>;

/**
 * Schema for Verifier Agent output
 * Checks if response claims are grounded in source documents
 */
export const VerifierOutputSchema = z.object({
  grounded: z
    .boolean()
    .describe(
      'Whether all claims in the response are supported by source documents'
    ),
  confidence: z
    .number()
    .min(0)
    .max(1)
    .describe('Confidence level in the grounding assessment'),
  issues: z
    .array(z.string())
    .describe('List of potentially unsupported claims or issues found'),
});

export type VerifierOutput = z.infer<typeof VerifierOutputSchema>;

/**
 * Schema for Transformer Agent output
 * Returns the transformed query for better retrieval
 */
export const TransformerOutputSchema = z.object({
  transformedQuery: z
    .string()
    .describe('The query rewritten with policy-specific terminology'),
  strategy: z
    .enum(['term_expansion', 'context_addition', 'clarification'])
    .describe('The transformation strategy applied'),
  changes: z
    .array(z.string())
    .describe('List of changes made to the original query'),
});

export type TransformerOutput = z.infer<typeof TransformerOutputSchema>;

/**
 * Schema for Formatter Agent output
 * Returns the response with properly formatted clickable citations
 */
export const FormatterOutputSchema = z.object({
  formattedResponse: z
    .string()
    .describe('The complete response with clickable markdown citation links'),
  citationCount: z
    .number()
    .describe('Number of citations formatted with links'),
});

export type FormatterOutput = z.infer<typeof FormatterOutputSchema>;

/**
 * Schema for Generator Agent output
 * Returns the response with inline citations
 */
export const GeneratorOutputSchema = z.object({
  response: z
    .string()
    .describe(
      'The complete response with inline citation markers [1], [2], etc.'
    ),
  citations: z
    .array(
      z.object({
        number: z.number().describe('Citation number'),
        policyName: z.string().describe('Name of the policy document'),
        policyCode: z
          .string()
          .optional()
          .describe('Policy code e.g. PD-2023-0480'),
        policyUrl: z.string().optional().describe('URL to the policy document'),
        relevantSection: z
          .string()
          .optional()
          .describe('The specific section or quote referenced'),
      })
    )
    .describe('List of citations used in the response'),
});

export type GeneratorOutput = z.infer<typeof GeneratorOutputSchema>;

/**
 * Schema for Retriever Agent output
 * Returns retrieved documents with metadata
 */
export const RetrieverOutputSchema = z.object({
  documents: z
    .array(
      z.object({
        content: z.string().describe('Document text content'),
        policyName: z.string().optional().describe('Name of the policy'),
        policyCode: z.string().optional().describe('Policy code'),
        policyUrl: z.string().optional().describe('URL to the policy'),
        score: z
          .number()
          .optional()
          .describe('Relevance score from file_search'),
      })
    )
    .describe('Retrieved policy documents'),
  totalResults: z.number().describe('Total number of documents found'),
});

export type RetrieverOutput = z.infer<typeof RetrieverOutputSchema>;
