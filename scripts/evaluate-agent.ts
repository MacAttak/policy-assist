import { config } from 'dotenv';
// Load environment variables first
config({ path: '.env.local' });

import { evaluate } from 'honeyhive';
import { createOrchestratorAgent } from '../src/lib/agents';
import { createRunnerConfig } from '../src/lib/agent-config';
import { Runner } from '@openai/agents';
import OpenAI from 'openai';
import crypto from 'crypto';

const openai = new OpenAI();

// HoneyHive SDK expects HH_API_KEY and HH_PROJECT env vars
// Our app uses HONEYHIVE_API_KEY and HONEYHIVE_PROJECT
// Support both naming conventions
const HONEYHIVE_API_KEY =
  process.env.HONEYHIVE_API_KEY || process.env.HH_API_KEY;
const HONEYHIVE_PROJECT =
  process.env.HONEYHIVE_PROJECT || process.env.HH_PROJECT || 'policy-assist';

if (!HONEYHIVE_API_KEY) {
  console.error(
    'Missing HoneyHive API key. Set HONEYHIVE_API_KEY or HH_API_KEY environment variable'
  );
  process.exit(1);
}

console.log('HoneyHive Configuration:');
console.log(
  '  API Key:',
  HONEYHIVE_API_KEY ? `${HONEYHIVE_API_KEY.slice(0, 10)}...` : 'NOT SET'
);
console.log('  Project:', HONEYHIVE_PROJECT);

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

// Define the agent function to evaluate using multi-agent orchestrator
async function runAgent(input: { message: string }) {
  const conversationId = `eval-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const runnerConfig = createRunnerConfig(conversationId);
  const runner = new Runner(runnerConfig);

  // Use the new multi-agent orchestrator
  const orchestratorAgent = createOrchestratorAgent();

  const result = await runner.run(
    orchestratorAgent,
    [
      {
        role: 'user',
        content: [{ type: 'input_text', text: input.message }],
      },
    ],
    { maxTurns: 25 }
  );

  if (result && (result as any).finalOutput) {
    return (result as any).finalOutput;
  }

  return handleStreamResponse(result);
}

// --- Custom Evaluators ---
// NOTE: Using named functions instead of evaluator() wrapper to ensure
// proper metric names appear in HoneyHive dashboard. The evaluator() wrapper
// returns a bound method named "bound evaluate" which loses the custom name.

/**
 * Relevance: Does the response address the user's policy question?
 * Uses GPT-4o as LLM-as-judge to rate relevance 0-1
 */
async function Relevance(
  output: string,
  input: { message: string }
): Promise<number> {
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
}

/**
 * Grounding: Is the response properly cited with inline references?
 * Uses GPT-4o as LLM-as-judge to rate citation quality 0-1
 */
async function Grounding(output: string): Promise<number> {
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
}

/**
 * Coherence: Is the response well-structured and readable?
 * Uses GPT-4o as LLM-as-judge to rate coherence 0-1
 */
async function Coherence(output: string): Promise<number> {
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
}

/**
 * Faithfulness: Is the response grounded in retrieved documents without hallucinations?
 * Uses GPT-4o as LLM-as-judge to rate faithfulness 0-1
 */
async function Faithfulness(
  output: string,
  input: { message: string }
): Promise<number> {
  const prompt = `
    You are evaluating if a policy chatbot response is faithful to source documents.

    User Question: "${input.message}"
    Response: "${output}"

    A faithful response:
    - Only makes claims that appear to be supported by policy documents
    - Does not hallucinate facts, dates, or requirements
    - Acknowledges uncertainty when information is incomplete
    - Uses citations to back up claims

    Score 0-1 where:
    - 1.0 = Completely faithful, all claims appear well-sourced
    - 0.7-0.9 = Mostly faithful with minor unsourced claims
    - 0.4-0.6 = Mixed, some claims lack apparent support
    - 0.0-0.3 = Significant hallucinations or fabricated content

    Return ONLY the numeric score (e.g., 0.85).
  `;

  const response = await openai.chat.completions.create({
    model: 'gpt-4o',
    messages: [{ role: 'user', content: prompt }],
  });

  const score = Number.parseFloat(response.choices[0].message.content || '0');
  return Number.isNaN(score) ? 0 : score;
}

/**
 * CitationLinks: Are citations clickable markdown links to NSW DoE policy URLs?
 * Programmatic check - no LLM needed
 */
async function CitationLinks(output: string): Promise<number> {
  // Pattern for clickable markdown links to education.nsw.gov.au or policies.education.nsw.gov.au
  const linkPattern =
    /\[([^\]]+)\]\((https:\/\/(?:policies\.)?education\.nsw\.gov\.au[^\)]+)\)/g;
  // Pattern for inline citation markers [1], [2], etc.
  const inlinePattern = /\[\d+\]/g;

  const links = output.match(linkPattern) || [];
  const inlineCitations = output.match(inlinePattern) || [];

  // If no inline citations, the response may not need them (edge case)
  if (inlineCitations.length === 0) {
    // Check if response indicates no policies found
    const noResultsIndicators = [
      'no relevant',
      'unable to find',
      'not found',
      'no specific policy',
    ];
    const hasNoResults = noResultsIndicators.some((indicator) =>
      output.toLowerCase().includes(indicator)
    );
    return hasNoResults ? 1 : 0;
  }

  // Score based on ratio of linked references vs inline citations
  // We expect at least one link per unique citation number
  const uniqueCitations = new Set(output.match(/\[(\d+)\]/g) || []).size;
  const linkCount = links.length;

  return Math.min(1, linkCount / Math.max(1, uniqueCitations));
}

// --- Dataset for Policy Chatbot ---
// Categorized test cases to validate different aspects of the multi-agent workflow

const dataset = [
  // --- Simple Queries (should pass without query transformation) ---
  {
    inputs: { message: 'What is the school uniform policy?' },
    ground_truths: {
      category: 'simple',
      expected_citations: 1,
      expected_concepts: ['uniform', 'dress code', 'clothing'],
    },
  },
  {
    inputs: { message: 'Tell me about the attendance policy' },
    ground_truths: {
      category: 'simple',
      expected_citations: 1,
      expected_concepts: ['attendance', 'absence', 'compulsory schooling'],
    },
  },
  {
    inputs: { message: 'What is the homework policy?' },
    ground_truths: {
      category: 'simple',
      expected_citations: 1,
      expected_concepts: ['homework', 'assignments', 'learning'],
    },
  },

  // --- Complex Queries (multi-document synthesis, detailed procedures) ---
  {
    inputs: { message: 'How do teachers report child protection concerns?' },
    ground_truths: {
      category: 'complex',
      expected_citations: 2,
      expected_concepts: [
        'mandatory reporting',
        'child protection',
        'disclosure',
        'procedures',
      ],
    },
  },
  {
    inputs: { message: 'What are the requirements for school excursions?' },
    ground_truths: {
      category: 'complex',
      expected_citations: 2,
      expected_concepts: [
        'excursion',
        'risk assessment',
        'supervision',
        'parent consent',
      ],
    },
  },
  {
    inputs: { message: 'What is the anti-bullying policy for NSW schools?' },
    ground_truths: {
      category: 'complex',
      expected_citations: 2,
      expected_concepts: ['bullying', 'student welfare', 'intervention'],
    },
  },

  // --- CRAG Trigger Queries (informal language, should trigger query transformation) ---
  {
    inputs: { message: 'phone rules in class' },
    ground_truths: {
      category: 'crag_trigger',
      should_transform: true,
      expected_concepts: ['mobile phone', 'device', 'electronic'],
    },
  },
  {
    inputs: { message: 'bullying at school' },
    ground_truths: {
      category: 'crag_trigger',
      should_transform: true,
      expected_concepts: ['anti-bullying', 'harassment', 'welfare'],
    },
  },
  {
    inputs: { message: 'kid safety stuff' },
    ground_truths: {
      category: 'crag_trigger',
      should_transform: true,
      expected_concepts: ['child protection', 'safety', 'welfare'],
    },
  },

  // --- Edge Cases (no relevant policy should exist) ---
  {
    inputs: { message: 'What is the policy on quantum computing in schools?' },
    ground_truths: {
      category: 'edge_case',
      expect_no_results: true,
      expected_concepts: [],
    },
  },
  {
    inputs: { message: 'Policy for intergalactic student exchange programs' },
    ground_truths: {
      category: 'edge_case',
      expect_no_results: true,
      expected_concepts: [],
    },
  },
];

// --- Evaluation ---

async function main() {
  console.log('Starting Multi-Agent Orchestrator evaluation...');
  console.log(`Running ${dataset.length} test cases across 4 categories:`);
  console.log('  - Simple queries: 3');
  console.log('  - Complex queries: 3');
  console.log('  - CRAG trigger queries: 3');
  console.log('  - Edge cases: 2');
  console.log('');

  try {
    console.log('Calling HoneyHive evaluate()...');
    console.log('');

    const result = await evaluate({
      project: HONEYHIVE_PROJECT,
      name: 'Multi-Agent Orchestrator Evaluation',
      dataset,
      function: runAgent,
      apiKey: HONEYHIVE_API_KEY,
      evaluators: [
        Relevance,
        Grounding,
        Coherence,
        Faithfulness,
        CitationLinks,
      ],
      verbose: true, // Enable verbose logging for debugging
    });

    console.log('');
    console.log('='.repeat(60));
    console.log('EVALUATION COMPLETE');
    console.log('='.repeat(60));
    console.log('');

    if (result) {
      console.log('Run ID:', result.runId);
      console.log('Dataset ID:', result.datasetId);
      console.log('Status:', result.status);
      console.log('Session IDs:', result.sessionIds?.length || 0, 'sessions');
      console.log('');
      console.log('Stats:', JSON.stringify(result.stats, null, 2));
      console.log('');
      console.log('View detailed results in HoneyHive dashboard:');
      console.log(
        `https://app.honeyhive.ai/projects/${HONEYHIVE_PROJECT}/experiments`
      );
    } else {
      console.log('WARNING: evaluate() returned undefined result');
      console.log('Check HoneyHive API key and project configuration');
    }
  } catch (error) {
    console.error('');
    console.error('='.repeat(60));
    console.error('EVALUATION FAILED');
    console.error('='.repeat(60));
    console.error('');
    console.error('Error:', error);
    console.error('');
    console.error('Troubleshooting:');
    console.error('1. Verify HONEYHIVE_API_KEY is valid');
    console.error('2. Verify HONEYHIVE_PROJECT exists in HoneyHive');
    console.error('3. Check network connectivity to api.honeyhive.ai');
    process.exit(1);
  }
}

main();
