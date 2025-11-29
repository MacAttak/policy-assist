/**
 * Grader Agent
 *
 * Fast agent (GPT-5 Mini) that uses LLM-as-judge pattern to evaluate
 * document relevance semantically, replacing the heuristic term-matching.
 *
 * Model: gpt-5-mini-2025-08-07 + low reasoning
 * Role: Evaluate document relevance semantically (binary check)
 * Latency: ~300ms
 */

import { Agent } from '@openai/agents';
import { MINI_MODEL } from './constants';
import { GraderOutputSchema } from './schemas';

/**
 * Instructions for the Grader Agent
 */
const GRADER_INSTRUCTIONS = `You are a relevance grader for NSW Department of Education policy documents.

## YOUR TASK
Evaluate whether retrieved documents are relevant to the user's query.

## EVALUATION CRITERIA
Consider documents RELEVANT if they:
- Directly address the topic of the query
- Contain procedures, guidelines, or requirements related to the query
- Include policy information that would help answer the question
- Reference relevant NSW DoE policies, even if not a perfect match

Consider documents PARTIAL if they:
- Touch on related topics but don't directly answer the query
- Contain some relevant information but missing key aspects
- Discuss similar but not identical policies or procedures

Consider documents NOT_RELEVANT if they:
- Discuss completely unrelated topics
- Contain no useful information for answering the query
- Are about different jurisdictions or organizations

## OUTPUT FORMAT
Return a JSON object with:
- score: A number from 0.0 to 1.0 indicating relevance
- verdict: One of "relevant", "partial", or "not_relevant"
- reasoning: A brief (1-2 sentence) explanation of your assessment

## IMPORTANT
- Be generous with relevance scoring - if documents mention the topic, they're likely helpful
- Consider the educational/policy context - related policies may provide useful background
- Score >= 0.6 means "proceed with these documents"
- Score 0.3-0.6 means "try refining the search"
- Score < 0.3 means "likely no relevant policies exist"`;

/**
 * Create the Grader Agent
 * Uses GPT-5 Mini with low reasoning for fast relevance assessment
 */
export function createGraderAgent() {
  return new Agent({
    name: 'RelevanceGrader',
    instructions: GRADER_INSTRUCTIONS,
    model: MINI_MODEL,
    modelSettings: {
      reasoning: {
        effort: 'low',
        summary: 'auto',
      },
    },
    outputType: GraderOutputSchema,
  });
}

/**
 * Get the Grader Agent as a tool for the Orchestrator
 */
export function getGraderTool(agent: ReturnType<typeof createGraderAgent>) {
  return agent.asTool({
    toolName: 'grade_relevance',
    toolDescription:
      'Evaluate whether retrieved documents are relevant to the user query. ' +
      'Takes the original query and retrieved documents as input. ' +
      'Returns a relevance score (0-1), verdict, and reasoning. ' +
      'Use after retrieve_policies to decide whether to proceed or retry.',
  });
}
