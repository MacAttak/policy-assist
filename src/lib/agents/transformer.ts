/**
 * Transformer Agent
 *
 * Fast agent (GPT-5 Mini) that rewrites user queries with policy-specific
 * terminology to improve retrieval results.
 *
 * Model: gpt-5-mini-2025-08-07 + low reasoning
 * Role: Rewrite queries with policy terminology
 * Latency: ~300ms
 */

import { Agent } from '@openai/agents';
import { MINI_MODEL } from './constants';
import { TransformerOutputSchema } from './schemas';

/**
 * Instructions for the Transformer Agent
 */
const TRANSFORMER_INSTRUCTIONS = `You are a query transformation specialist for NSW Department of Education policy searches.

## YOUR TASK
Transform user queries into policy-specific terminology to improve search results.

## TRANSFORMATION STRATEGIES

### 1. Term Expansion
Expand common terms to their policy equivalents:
- "phone" → mobile device, telecommunications, electronic device
- "student" → pupil, learner, child, young person
- "teacher" → staff, educator, employee, teaching staff
- "parent" → carer, guardian, family
- "bullying" → harassment, student welfare, anti-bullying
- "safety" → risk management, duty of care, workplace health
- "excursion" → school trip, external activity, off-site activity
- "suspension" → discipline, student management, behaviour
- "abuse" → child protection, mandatory reporting, safeguarding
- "injury" → incident, accident, workplace safety, first aid
- "complaint" → grievance, concerns, feedback
- "privacy" → information management, data protection, confidentiality

### 2. Context Addition
Add NSW DoE context if not present:
- Add "NSW Department of Education" prefix
- Add "policy" or "procedure" keywords if missing

### 3. Query Clarification
For vague queries:
- Identify the likely policy domain
- Add specific terminology from that domain
- Include relevant procedural keywords

## OUTPUT FORMAT
Return a JSON object with:
- transformedQuery: The improved query string
- strategy: Which strategy was primarily used
- changes: List of specific changes made

## IMPORTANT
- Keep the transformed query concise but comprehensive
- Don't add too many terms - 3-5 additional terms maximum
- Preserve the original intent of the query
- Focus on terms that appear in policy document titles and content`;

/**
 * Create the Transformer Agent
 * Uses GPT-5 Mini with low reasoning for fast query rewriting
 */
export function createTransformerAgent() {
  return new Agent({
    name: 'QueryTransformer',
    instructions: TRANSFORMER_INSTRUCTIONS,
    model: MINI_MODEL,
    modelSettings: {
      reasoning: {
        effort: 'low',
        summary: 'auto',
      },
    },
    outputType: TransformerOutputSchema,
  });
}

/**
 * Get the Transformer Agent as a tool for the Orchestrator
 */
export function getTransformerTool(
  agent: ReturnType<typeof createTransformerAgent>
) {
  return agent.asTool({
    toolName: 'transform_query',
    toolDescription:
      'Transform a user query to improve policy retrieval results. ' +
      'Adds policy-specific terminology, NSW DoE context, and clarifies intent. ' +
      'Use when grade_relevance returns a low score (< 0.6) to retry retrieval.',
  });
}
