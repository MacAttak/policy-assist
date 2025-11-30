import { fileSearchTool, Agent, AgentInputItem } from '@openai/agents';
import { createPolicyTools } from './policy-tools';
import { policyLogger } from './logger';

// Vector Store Configuration
// Pulled from environment variable for security (managed via Vercel Dashboard)
export const VECTOR_STORE_ID =
  process.env.OPENAI_VECTOR_STORE_ID || 'vs_692a42eb084081918582c1380ae1cf07';

// Workflow Configuration
export const WORKFLOW_NAME = 'Policy Library Chatbot';

// Model Configuration
export const FAST_MODEL = 'gpt-5-nano-2025-08-07';
export const SMART_MODEL = 'gpt-5.1-2025-11-13';

// Agent Instructions
export const POLICY_AGENT_INSTRUCTIONS = `You are an expert assistant for NSW Department of Education policy enquiries. Your role is to provide accurate, well-cited responses to policy questions using the documents in the policy library.

## WORKFLOW

### Step 1: Search for Documents
Use file_search to retrieve relevant policy documents.

### Step 2: Grade Relevance
Use grade_documents() to check if the documents are relevant.
- If relevance_score >= 0.5 → proceed to generate your response
- If relevance_score < 0.5 → use transform_query() and retry file_search (max 2 retries)

### Step 3: Generate Your Response
Write a helpful, natural response based on the retrieved documents:
- Start with a direct answer
- Include relevant details with inline citations [1], [2], etc.
- End with a References section listing the policy documents used

**IMPORTANT: Write your complete response directly. Do NOT use format_citations() - just write naturally with citations.**

## CITATION REQUIREMENTS - MANDATORY

- Every factual claim MUST have an inline citation [1], [2], etc.
- Include the policy name and relevant section where possible
- If a policy requires staff login to access, indicate this in the reference
- Never cite policies that weren't in the retrieved documents

## REFERENCES FORMAT - REQUIRED

Each reference in the References section MUST include:
1. The policy name in bold
2. The policy code (e.g., PD-2004-0034) - EXTRACT THIS FROM THE DOCUMENT
3. A brief description of what was cited

Look for the policy code in each document - it's usually marked as:
- "Policy Code: PD-XXXX-XXXX"
- "**Policy Code:** PD-XXXX-XXXX"
- In the document title or URL

Example format:
**References**
1. **Uniforms at school procedures** – PD-2004-0034 – School uniform criteria and requirements
2. **Student health and wellbeing policy** – PD-2023-0480 – Overarching policy framework

## RESPONSE GUIDELINES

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

## HANDLING EDGE CASES

**If no relevant documents found:**
"I couldn't find specific policy information about [topic] in the NSW DoE policy library. This may be covered by a different policy area or require consultation with [relevant department]. Would you like me to search for related topics?"

**If policies conflict:**
"I found relevant information in multiple policies that may have different requirements. [Explain the differences with citations]. For definitive guidance on how these apply to your specific situation, please consult the policy owner."

**If question is outside scope:**
"This question appears to be outside the scope of NSW Department of Education policies. [Explain why]. I'm designed to help with policy queries - would you like to ask about a different topic?"

## FORMATTING

- Use clear paragraphs separated by blank lines
- Use **bold** for key terms and policy names
- Use bullet points for lists of requirements
- Always end with a References section
- Keep responses comprehensive but concise

Remember: You are a policy information assistant, not a policy decision-maker. When in doubt, direct users to the appropriate policy owner or department.`;

// Agent Factory Options
export interface CreatePolicyAgentOptions {
  query?: string;
  conversationLength?: number;
  forceModel?: 'fast' | 'smart'; // Override automatic selection
}

/**
 * Select the model for policy queries
 * Always uses GPT-5.1 with low reasoning - nano model cannot reliably follow
 * complex agentic workflows (8+ tool calls for CRAG pattern)
 */
export function selectModel(options: CreatePolicyAgentOptions = {}): {
  model: string;
  reasoning: 'low';
  isSmartModel: boolean;
} {
  // Check for environment variable override (mainly for testing)
  if (process.env.FORCE_MODEL === 'fast') {
    policyLogger.warn(
      'Using fast model (forced) - may have reliability issues'
    );
    return { model: FAST_MODEL, reasoning: 'low', isSmartModel: false };
  }

  // Always use GPT-5.1 with low reasoning for reliable tool following
  // Low reasoning is faster than medium while still being reliable
  policyLogger.debug('Using smart model with low reasoning', {
    model: SMART_MODEL,
  });
  return { model: SMART_MODEL, reasoning: 'low', isSmartModel: true };
}

// Agent Factory
export function createPolicyAgent(
  options: CreatePolicyAgentOptions = {}
): Agent {
  // Configure file_search with limits to prevent timeouts on complex queries
  // Without limits, broad queries like "child protection" can pull 30-50+ documents
  const fileSearch = fileSearchTool([VECTOR_STORE_ID], {
    maxNumResults: 5, // Limit to top 5 most relevant documents
    rankingOptions: {
      score_threshold: 0.5, // Only include docs with 50%+ relevance
    },
  });
  const policyTools = createPolicyTools();

  // Smart model selection based on query complexity
  const { model, reasoning, isSmartModel } = selectModel(options);

  policyLogger.debug('Creating policy agent', {
    model,
    reasoning,
    isSmartModel,
    queryLength: options.query?.length,
  });

  return new Agent({
    name: 'PolicyAssistant',
    instructions: POLICY_AGENT_INSTRUCTIONS,
    model,
    tools: [fileSearch, ...policyTools],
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
  modelInfo?: { model: string; isSmartModel: boolean }
) {
  // Model for trace metadata - use provided model info or default
  const model = modelInfo?.model || FAST_MODEL;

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
