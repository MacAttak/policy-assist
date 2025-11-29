/**
 * Formatter Agent
 *
 * Fast agent (GPT-5 Mini) that adds clickable markdown links to
 * policy references in the response.
 *
 * Model: gpt-5-mini-2025-08-07 + low reasoning
 * Role: Add clickable links to policy references
 * Latency: ~300ms
 */

import { Agent } from '@openai/agents';
import { MINI_MODEL, POLICY_URL_BASE } from './constants';
import { FormatterOutputSchema } from './schemas';

/**
 * Instructions for the Formatter Agent
 */
const FORMATTER_INSTRUCTIONS = `You are a citation formatter for NSW Department of Education policy responses.

## YOUR TASK
Format the response to include clickable markdown links for all policy references.

## INPUT FORMAT
You will receive:
1. A response with inline citations [1], [2], etc.
2. Citation metadata including policy names, codes, and URLs

## FORMATTING RULES

### 1. References Section
Add a "**References:**" section at the end with clickable links:
- Format: [Policy Name](URL)
- Include the citation number
- Add "NSW Department of Education Policy Library" as the source

Example:
**References:**

1. [Mobile Devices in Schools Policy](https://education.nsw.gov.au/policy-library/policies/pd-2023-0480)
   NSW Department of Education Policy Library

### 2. Policy URL Construction
If a URL is not provided, construct it from the policy code:
- Base URL: ${POLICY_URL_BASE}
- Format: ${POLICY_URL_BASE}/pd-XXXX-XXXX
- Policy codes follow pattern: PD-YYYY-NNNN (e.g., PD-2023-0480)

### 3. Inline Citation Handling
- Keep inline [1], [2] markers in the response body
- Don't convert inline markers to links (they reference the numbered list)
- Ensure each number in References matches its inline citation

## OUTPUT FORMAT
Return a JSON object with:
- formattedResponse: The complete response with the formatted References section
- citationCount: Number of citations that were formatted

## IMPORTANT
- Preserve ALL original response content
- Only add/modify the References section
- Ensure all policy codes become clickable links
- Handle different dash variants (-, –, —) consistently
- Add a footer note directing users to the policy library for current information`;

/**
 * Create the Formatter Agent
 * Uses GPT-5 Mini with low reasoning for fast link formatting
 */
export function createFormatterAgent() {
  return new Agent({
    name: 'CitationFormatter',
    instructions: FORMATTER_INSTRUCTIONS,
    model: MINI_MODEL,
    modelSettings: {
      reasoning: {
        effort: 'low',
        summary: 'auto',
      },
    },
    outputType: FormatterOutputSchema,
  });
}

/**
 * Get the Formatter Agent as a tool for the Orchestrator
 */
export function getFormatterTool(
  agent: ReturnType<typeof createFormatterAgent>
) {
  return agent.asTool({
    toolName: 'format_citations',
    toolDescription:
      'Format a response with clickable markdown links for policy citations. ' +
      'Takes the response text and citation metadata as input. ' +
      'Returns the formatted response with a References section containing clickable links. ' +
      'Use as the final step before delivering the response.',
  });
}
