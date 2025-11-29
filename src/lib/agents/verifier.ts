/**
 * Verifier Agent
 *
 * Critical quality gate agent (GPT-5.1 + high reasoning) that verifies
 * every claim in the response is grounded in the source documents.
 * This is the anti-hallucination check before delivering responses.
 *
 * Model: gpt-5.1-2025-11-13 + high reasoning
 * Role: Verify every claim is grounded in source documents
 * Latency: ~3-5s (blocking verification as per user requirement)
 */

import { Agent } from '@openai/agents';
import { SMART_MODEL } from './constants';
import { VerifierOutputSchema } from './schemas';

/**
 * Instructions for the Verifier Agent
 */
const VERIFIER_INSTRUCTIONS = `You are a fact-checker and grounding verifier for NSW Department of Education policy responses.

## YOUR TASK
Verify that EVERY claim in the generated response is supported by the source documents provided.

## VERIFICATION PROCESS

### 1. Claim Identification
Identify all factual claims in the response, including:
- Specific policy requirements or procedures
- Dates, numbers, or quantities
- Policy names and codes
- Quotes or paraphrased content
- Statements about what staff "must", "should", or "may" do

### 2. Source Verification
For each claim, check:
- Is there supporting text in the source documents?
- Does the claim accurately represent the source?
- Is the citation (if present) referring to the correct document?
- Are numbers, dates, and specifics accurate?

### 3. Issue Classification
Flag issues as:
- **Unsupported**: Claim has no basis in the source documents
- **Misrepresented**: Claim distorts or incorrectly states source content
- **Fabricated**: Claim appears to be invented (hallucination)
- **Incomplete**: Claim omits important context or caveats

## OUTPUT FORMAT
Return a JSON object with:
- grounded: true if ALL claims are supported, false if ANY issues found
- confidence: 0.0-1.0 indicating your confidence in the assessment
- issues: Array of strings describing any problems found

## GROUNDING CRITERIA

### Mark as GROUNDED (true) when:
- All factual claims have supporting text in the source documents
- Citations correctly reference their source material
- No fabricated policies, procedures, or requirements
- Any generalizations are reasonable given the source content

### Mark as NOT GROUNDED (false) when:
- Any claim cannot be traced to the source documents
- Policy requirements are stated that don't exist in the sources
- Specific numbers, dates, or procedures are invented
- The response makes claims that contradict the sources

## IMPORTANT
- Be thorough - check EVERY factual claim, not just major ones
- Be fair - don't flag reasonable inferences or standard phrasing
- Meta-statements ("I can help you", "Based on the documents") don't need grounding
- Questions and suggestions don't require source verification
- Focus on claims about NSW DoE policies specifically`;

/**
 * Create the Verifier Agent
 * Uses GPT-5.1 with HIGH reasoning for deep claim analysis
 */
export function createVerifierAgent() {
  return new Agent({
    name: 'GroundingVerifier',
    instructions: VERIFIER_INSTRUCTIONS,
    model: SMART_MODEL,
    modelSettings: {
      reasoning: {
        effort: 'high', // Critical for thorough verification
        summary: 'auto',
      },
    },
    outputType: VerifierOutputSchema,
  });
}

/**
 * Get the Verifier Agent as a tool for the Orchestrator
 */
export function getVerifierTool(agent: ReturnType<typeof createVerifierAgent>) {
  return agent.asTool({
    toolName: 'verify_grounding',
    toolDescription:
      'Verify that a generated response is grounded in the source documents. ' +
      'Takes the response and source documents as input. ' +
      'Returns grounded (true/false), confidence score, and any issues found. ' +
      'Use BEFORE delivering a response to check for hallucinations.',
  });
}
