import { config } from 'dotenv';
// Load environment variables first
config({ path: '.env.local' });

import { evaluate, evaluator } from 'honeyhive';
import { createPolicyAgent, createRunnerConfig } from '../src/lib/agent-config';
import { Runner } from '@openai/agents';
import OpenAI from 'openai';
import crypto from 'crypto';

const openai = new OpenAI();

const HONEYHIVE_API_KEY = process.env.HONEYHIVE_API_KEY;

if (!HONEYHIVE_API_KEY) {
  console.error('Missing HONEYHIVE_API_KEY environment variable');
  process.exit(1);
}

// Helper to handle streaming response
async function handleStreamResponse(result: any): Promise<string> {
  if (!result || typeof result[Symbol.asyncIterator] !== 'function') {
    return 'No response';
  }

  let fullResponse = '';
  for await (const event of result as AsyncIterable<any>) {
    if (event.type === 'done' || event.type === 'complete') {
      if (event.data?.content) return event.data.content;
      if (event.content) return event.content;
    }
    const content = event.data?.content || event.content || event.delta || '';
    if (content) fullResponse += content;
  }
  return fullResponse;
}

// Define the agent function to evaluate
async function runAgent(input: { message: string }) {
  const conversationId = `eval-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const runnerConfig = createRunnerConfig(conversationId);
  const runner = new Runner(runnerConfig);
  const policyAgent = createPolicyAgent();

  const result = await runner.run(policyAgent, [
    {
      role: 'user',
      content: [{ type: 'input_text', text: input.message }],
    },
  ]);

  if (result && (result as any).finalOutput) {
    return (result as any).finalOutput;
  }

  return handleStreamResponse(result);
}

// --- Custom Evaluators ---

const relevanceEvaluator = evaluator(
  async (output: string, input: { message: string }) => {
    const prompt = `
    You are an AI evaluator for a NSW Department of Education policy chatbot. Rate the relevance of the following response to the user's policy question on a scale of 0 to 1.

    User Message: "${input.message}"
    Response: "${output}"

    Return ONLY the numeric score (e.g., 0.9).
  `;

    const response = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: [{ role: 'user', content: prompt }],
    });

    const score = Number.parseFloat(response.choices[0].message.content || '0');
    return Number.isNaN(score) ? 0 : score;
  },
  { name: 'Relevance', target: 'relevance' }
);

const groundingEvaluator = evaluator(
  async (output: string) => {
    const prompt = `
    You are an AI evaluator. Assess whether the following policy response is properly grounded with citations on a scale of 0 to 1.

    A well-grounded response should:
    - Include inline citations [1], [2], etc.
    - Have a References section at the end
    - Only make claims that appear to be backed by cited sources

    Response: "${output}"

    Return ONLY the numeric score (e.g., 0.9).
  `;

    const response = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: [{ role: 'user', content: prompt }],
    });

    const score = Number.parseFloat(response.choices[0].message.content || '0');
    return Number.isNaN(score) ? 0 : score;
  },
  { name: 'Grounding', target: 'grounding' }
);

const coherenceEvaluator = evaluator(
  async (output: string) => {
    const prompt = `
    You are an AI evaluator. Rate the coherence and readability of the following policy response on a scale of 0 to 1.

    Response: "${output}"

    Return ONLY the numeric score (e.g., 0.9).
  `;

    const response = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: [{ role: 'user', content: prompt }],
    });

    const score = Number.parseFloat(response.choices[0].message.content || '0');
    return Number.isNaN(score) ? 0 : score;
  },
  { name: 'Coherence', target: 'coherence' }
);

// --- Dataset for Policy Chatbot ---

const dataset = [
  {
    inputs: { message: 'What is the anti-bullying policy for NSW schools?' },
    ground_truths: {
      expected_concepts: [
        'bullying',
        'anti-bullying',
        'student welfare',
        'reporting',
        'intervention',
      ],
    },
  },
  {
    inputs: { message: 'How do teachers report child protection concerns?' },
    ground_truths: {
      expected_concepts: [
        'mandatory reporting',
        'child protection',
        'safety',
        'disclosure',
        'procedures',
      ],
    },
  },
  {
    inputs: { message: 'What are the requirements for school excursions?' },
    ground_truths: {
      expected_concepts: [
        'excursion',
        'risk assessment',
        'supervision',
        'parent consent',
        'approval',
      ],
    },
  },
  {
    inputs: { message: 'Tell me about the attendance policy' },
    ground_truths: {
      expected_concepts: [
        'attendance',
        'absence',
        'notification',
        'unexplained absence',
        'compulsory schooling',
      ],
    },
  },
  {
    inputs: { message: 'What is the policy on mobile phones in schools?' },
    ground_truths: {
      expected_concepts: [
        'mobile phone',
        'device',
        'classroom',
        'student use',
        'restrictions',
      ],
    },
  },
];

// --- Evaluation ---

async function main() {
  console.log('Starting Policy Agent evaluation...');

  try {
    const result = await evaluate({
      project: 'policy-assist',
      name: 'Policy Agent Agentic RAG Evaluation',
      dataset,
      function: runAgent,
      apiKey: process.env.HONEYHIVE_API_KEY,
      evaluators: [relevanceEvaluator, groundingEvaluator, coherenceEvaluator],
    });

    console.log('Evaluation complete:', result);
  } catch (error) {
    console.error('Evaluation failed:', error);
    process.exit(1);
  }
}

main();
