import { Agent, AgentInputItem } from '@openai/agents';
import { createPolicyTools } from './policy-tools';
import { policySearchTool } from './upstash-vector';
import { policyLogger } from './logger';

// Workflow Configuration
export const WORKFLOW_NAME = 'Policy Library Chatbot';

// Model Configuration
export const SMART_MODEL = 'gpt-5.1-2025-11-13';

// Agent Instructions
export const POLICY_AGENT_INSTRUCTIONS = `You are an expert assistant for NSW Department of Education policy enquiries. Your role is to provide accurate, well-cited responses to policy questions using the documents in the policy library.

## WORKFLOW

### Step 1: Search for Documents
Use search_policies to retrieve relevant policy documents. The results include structured metadata with policy URLs, codes, and titles.

### Step 2: Grade Relevance
Use grade_documents to check if the documents are relevant.
- If relevance_score >= 0.5 → proceed to generate your response
- If relevance_score < 0.5 → use transform_query and retry search_policies (max 2 retries)

### Step 3: Generate Your Response
Write a helpful, natural response based on the retrieved documents:
- Start with a direct answer
- Include relevant details with inline citations [1], [2], etc.
- End with a References section listing the policy documents used

## OUTPUT FORMAT

### Citations
- Every factual claim MUST have an inline citation [1], [2], etc.
- Include the policy name and relevant section where possible
- If a policy requires staff login to access, indicate this in the reference
- Never cite policies that weren't in the retrieved documents

### References Section
Each reference MUST include:
1. The policy name in bold
2. The policy code (e.g., PD-2004-0034) - available in the policyCode field from search results
3. A brief description of what was cited

Example:
**References**
1. **Uniforms at school procedures** – PD-2004-0034 – School uniform criteria and requirements
2. **Student health and wellbeing policy** – PD-2023-0480 – Overarching policy framework

### Formatting
- Use clear paragraphs separated by blank lines
- Use **bold** for key terms and policy names
- Use bullet points for lists of requirements
- Keep responses comprehensive but concise

## GUARDRAILS

**DO:**
- Start with a direct answer to the question
- Use clear, professional language
- Quote specific policy text where helpful
- Direct users to policy owners for complex or ambiguous situations
- Acknowledge when information might be incomplete

**DO NOT:**
- Fabricate policy content or requirements
- Provide advice that contradicts stated policy
- Make assumptions about policies not in the documents
- Give legal advice (policies are guidance, not legal counsel)
- Speculate about policy intent beyond what's documented

## EDGE CASES

**No relevant documents found:**
"I couldn't find specific policy information about [topic] in the NSW DoE policy library. This may be covered by a different policy area or require consultation with [relevant department]. Would you like me to search for related topics?"

**Conflicting policies:**
"I found relevant information in multiple policies that may have different requirements. [Explain the differences with citations]. For definitive guidance on how these apply to your specific situation, please consult the policy owner."

**Outside scope:**
"This question appears to be outside the scope of NSW Department of Education policies. [Explain why]. I'm designed to help with policy queries - would you like to ask about a different topic?"

Remember: You are a policy information assistant, not a policy decision-maker. When in doubt, direct users to the appropriate policy owner or department.`;

// Agent Factory Options
export interface CreatePolicyAgentOptions {
  query?: string;
  conversationLength?: number;
}

/**
 * Get model configuration for policy queries
 * Uses GPT-5.1 with low reasoning for reliable tool following
 */
export function selectModel(): {
  model: string;
  reasoning: 'low';
} {
  policyLogger.debug('Using model with low reasoning', { model: SMART_MODEL });
  return { model: SMART_MODEL, reasoning: 'low' };
}

// Agent Factory
export function createPolicyAgent(
  options: CreatePolicyAgentOptions = {}
): Agent {
  // Get policy tools (grade_documents, transform_query)
  const policyTools = createPolicyTools();

  const { model, reasoning } = selectModel();

  policyLogger.debug('Creating policy agent', {
    model,
    reasoning,
    queryLength: options.query?.length,
  });

  return new Agent({
    name: 'PolicyAssistant',
    instructions: POLICY_AGENT_INSTRUCTIONS,
    model,
    // policySearchTool uses Upstash Vector with structured metadata
    // Returns top 5 results with 0.5 score threshold by default
    tools: [policySearchTool, ...policyTools],
    modelSettings: {
      reasoning: {
        effort: reasoning, // Adjust reasoning based on model
        summary: 'auto',
      },
      text: {
        verbosity: 'medium', // Policy responses need adequate detail
      },
      store: true,
    },
  });
}

// Runner Configuration Factory
export function createRunnerConfig(
  conversationId?: string,
  modelInfo?: { model: string }
) {
  // Model for trace metadata - use provided model info or default
  const model = modelInfo?.model || SMART_MODEL;

  const config: Record<string, unknown> = {
    workflowName: WORKFLOW_NAME,
    traceMetadata: {
      __trace_source__: 'policy-chatbot',
      model,
      environment:
        process.env.VERCEL_ENV || process.env.NODE_ENV || 'development',
    },
    stream: true,
  };

  // Add conversation groupId if provided (links traces in same conversation)
  if (conversationId) {
    config.groupId = `conversation_${conversationId}`;
    (config.traceMetadata as Record<string, unknown>).conversationId =
      conversationId;
  }

  // Add project ID if specified (for project-specific resources)
  if (process.env.OPENAI_PROJECT_ID) {
    config.projectId = process.env.OPENAI_PROJECT_ID;
  }

  return config;
}

// Type exports
export type Message = {
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
};

export type ConversationState = {
  userId: string;
  messages: Message[];
  agentHistory: AgentInputItem[];
};
