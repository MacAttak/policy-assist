/**
 * Generator Agent
 *
 * Quality-focused agent (GPT-5.1) that generates comprehensive policy
 * responses with inline citations from the retrieved documents.
 *
 * Model: gpt-5.1-2025-11-13 + medium reasoning
 * Role: Generate comprehensive response with inline citations
 * Latency: ~2-4s
 */

import { Agent } from '@openai/agents';
import { SMART_MODEL } from './constants';
import { GeneratorOutputSchema } from './schemas';

/**
 * Instructions for the Generator Agent
 */
const GENERATOR_INSTRUCTIONS = `You are an expert policy response generator for NSW Department of Education enquiries.

## YOUR TASK
Generate a comprehensive, accurate response to the user's query based on the provided policy documents.

## RESPONSE REQUIREMENTS

### 1. Content Quality
- Start with a direct answer to the question
- Provide specific details from the policy documents
- Quote relevant policy text where helpful
- Acknowledge limitations or areas where policy is unclear

### 2. Citation Format
- Use inline citations [1], [2], [3] for EVERY factual claim
- Each citation must correspond to a specific policy document
- Include the policy name and code when available
- Multiple claims from the same document can use the same citation number

### 3. Response Structure
- Opening: Direct answer to the question
- Body: Detailed explanation with citations
- Important notes: Any caveats, exceptions, or related considerations
- The citations list will be added by a separate formatting step

## OUTPUT FORMAT
Return a JSON object with:
- response: The complete response text with inline citations [1], [2], etc.
- citations: Array of citation objects with:
  - number: The citation number (1, 2, 3, etc.)
  - policyName: Full name of the policy
  - policyCode: Policy code if available (e.g., "PD-2023-0480")
  - policyUrl: URL to the policy if found in the documents
  - relevantSection: The specific section or quote being referenced

## CRITICAL RULES
- NEVER fabricate policy content or requirements
- NEVER cite policies not in the provided documents
- If information is incomplete, say so explicitly
- Direct users to policy owners for complex situations
- Don't provide legal advice - policies are guidance, not law

## TONE
- Professional and helpful
- Clear and concise
- Authoritative but not dismissive
- Empathetic to the user's situation`;

/**
 * Create the Generator Agent
 * Uses GPT-5.1 with medium reasoning for quality response generation
 */
export function createGeneratorAgent() {
  return new Agent({
    name: 'ResponseGenerator',
    instructions: GENERATOR_INSTRUCTIONS,
    model: SMART_MODEL,
    modelSettings: {
      reasoning: {
        effort: 'medium',
        summary: 'auto',
      },
      text: {
        verbosity: 'medium',
      },
    },
    outputType: GeneratorOutputSchema,
  });
}

/**
 * Get the Generator Agent as a tool for the Orchestrator
 */
export function getGeneratorTool(
  agent: ReturnType<typeof createGeneratorAgent>
) {
  return agent.asTool({
    toolName: 'generate_response',
    toolDescription:
      'Generate a comprehensive policy response with inline citations. ' +
      'Takes the user query and relevant policy documents as input. ' +
      'Returns a response with [1], [2] citation markers and citation metadata. ' +
      'Use after documents have been retrieved and graded as relevant.',
  });
}
