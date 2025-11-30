/**
 * Latency Analysis Script for Multi-Agent Workflow
 *
 * Runs test queries against the multi-agent orchestrator and
 * tracks detailed timing for each agent step.
 *
 * Usage: npm run analyze:latency
 */

import { config } from 'dotenv';
// Load environment variables first
config({ path: '.env.local' });

import { createOrchestratorAgent } from '../src/lib/agents';
import { createRunnerConfig } from '../src/lib/agent-config';
import { AgentInputItem, Runner } from '@openai/agents';
import { createLatencyTracker, LatencyTracker } from '../src/lib/latency-tracker';

interface TestCase {
  name: string;
  category: string;
  query: string;
}

const TEST_CASES: TestCase[] = [
  {
    name: 'Simple Query',
    category: 'simple',
    query: 'What is the school uniform policy?',
  },
  {
    name: 'Complex Query',
    category: 'complex',
    query: 'How do teachers report child protection concerns?',
  },
  {
    name: 'CRAG Trigger',
    category: 'crag_trigger',
    query: 'phone rules in class',
  },
];

/**
 * Tool timing tracker for detailed per-tool telemetry
 */
interface ToolTiming {
  toolName: string;
  agentName: string;
  startTime: number;
  endTime?: number;
  duration?: number;
}

/**
 * Create a Runner with detailed telemetry hooks
 * Tracks timing for each tool call and agent turn
 */
function createInstrumentedRunner(
  runnerConfig: Record<string, unknown>,
  tracker: LatencyTracker
): { runner: Runner; toolTimings: ToolTiming[] } {
  const runner = new Runner(runnerConfig);
  const toolTimings: ToolTiming[] = [];
  const activeToolCalls: Map<string, ToolTiming> = new Map();

  // Hook into agent_tool_start events
  runner.on('agent_tool_start', (context, agent, tool, toolCall) => {
    // Use callId from toolCall if available, otherwise generate one
    const callId = (toolCall as { toolCall?: { callId?: string } })?.toolCall?.callId || `${tool.name}_${Date.now()}`;
    const timing: ToolTiming = {
      toolName: tool.name,
      agentName: agent.name,
      startTime: Date.now(),
    };
    activeToolCalls.set(callId, timing);
    console.log(`    🔧 [${agent.name}] Starting: ${tool.name}`);
  });

  // Hook into agent_tool_end events
  runner.on('agent_tool_end', (context, agent, tool, result, toolCall) => {
    // Use callId from toolCall if available, otherwise generate one
    const callId = (toolCall as { toolCall?: { callId?: string } })?.toolCall?.callId || `${tool.name}_${Date.now()}`;
    const timing = activeToolCalls.get(callId);
    if (timing) {
      timing.endTime = Date.now();
      timing.duration = timing.endTime - timing.startTime;
      toolTimings.push(timing);
      activeToolCalls.delete(callId);
      console.log(`    ✅ [${agent.name}] Completed: ${tool.name} (${timing.duration}ms)`);
    }
  });

  // Hook into agent_start events
  runner.on('agent_start', (context, agent) => {
    console.log(`  🤖 Agent started: ${agent.name}`);
    tracker.startStep(`agent_${agent.name}`);
  });

  // Hook into agent_end events
  runner.on('agent_end', (context, agent, output) => {
    tracker.endStep();
    console.log(`  🏁 Agent ended: ${agent.name}`);
  });

  return { runner, toolTimings };
}

/**
 * Run a single test case with detailed timing
 */
async function runTestCase(testCase: TestCase): Promise<{
  success: boolean;
  response: string;
  latency: ReturnType<LatencyTracker['getSummary']>;
  metrics: Record<string, number>;
  toolTimings: ToolTiming[];
  error?: string;
}> {
  const tracker = createLatencyTracker(`test_${testCase.category}`, {
    query: testCase.query,
    category: testCase.category,
  });

  console.log(`\n${'─'.repeat(60)}`);
  console.log(`Test: ${testCase.name}`);
  console.log(`Query: "${testCase.query}"`);
  console.log(`${'─'.repeat(60)}`);

  try {
    // Track agent creation
    tracker.startStep('create_orchestrator');
    const orchestratorAgent = createOrchestratorAgent();
    tracker.endStep();

    // Track runner creation with instrumentation
    tracker.startStep('create_runner');
    const conversationId = `latency-test-${Date.now()}`;
    const runnerConfig = createRunnerConfig(conversationId);
    const { runner, toolTimings } = createInstrumentedRunner(runnerConfig, tracker);
    tracker.endStep();

    // Track agent execution (this is the main timing we care about)
    tracker.startStep('agent_execution');
    console.log('  ⏳ Running agent...\n');

    const startTime = Date.now();
    const input: AgentInputItem[] = [
      {
        role: 'user',
        content: [{ type: 'input_text', text: testCase.query }],
      },
    ];
    const result = await runner.run(
      orchestratorAgent,
      input,
      { maxTurns: 3 } // Optimized for latency - must complete within 3 turns
    );
    const executionTime = Date.now() - startTime;
    tracker.endStep({ execution_time_ms: executionTime });

    // Track response extraction
    tracker.startStep('extract_response');
    let response = '';
    if (result && (result as any).finalOutput) {
      response = (result as any).finalOutput;
    }
    tracker.endStep({ response_length: response.length });

    // End workflow
    tracker.endWorkflow({ success: true });
    const summary = tracker.getSummary();
    const metrics = tracker.toHoneyHiveMetrics();

    // Add tool timing metrics
    for (const timing of toolTimings) {
      if (timing.duration) {
        metrics[`tool_${timing.toolName}_ms`] = timing.duration;
      }
    }

    // Print timing breakdown
    console.log('\n' + tracker.toConsoleString());

    // Print detailed tool timing breakdown
    if (toolTimings.length > 0) {
      console.log('\n  📊 Tool Call Breakdown:');
      console.log('  ' + '─'.repeat(50));
      for (const timing of toolTimings) {
        const bar = '█'.repeat(Math.min(20, Math.round((timing.duration || 0) / 1000)));
        console.log(`    ${timing.toolName.padEnd(25)} ${String(timing.duration || 0).padStart(6)}ms ${bar}`);
      }
      const totalToolTime = toolTimings.reduce((sum, t) => sum + (t.duration || 0), 0);
      console.log('  ' + '─'.repeat(50));
      console.log(`    ${'TOTAL TOOL TIME'.padEnd(25)} ${String(totalToolTime).padStart(6)}ms`);
    }

    // Print response preview
    console.log(`\n  Response preview (first 200 chars):`);
    console.log(`  "${response.slice(0, 200)}..."`);

    // Timeout warning
    if (summary.totalDuration > 55000) {
      console.log(`\n  ⚠️  WARNING: Execution time ${summary.totalDuration}ms exceeds Vercel timeout threshold (55s)`);
    } else if (summary.totalDuration > 45000) {
      console.log(`\n  ⚡ CAUTION: Execution time ${summary.totalDuration}ms is approaching timeout threshold`);
    } else {
      console.log(`\n  ✅ Execution completed within safe time window`);
    }

    return {
      success: true,
      response,
      latency: summary,
      metrics,
      toolTimings,
    };
  } catch (error) {
    tracker.endWorkflow({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    const summary = tracker.getSummary();
    const metrics = tracker.toHoneyHiveMetrics();

    console.log(tracker.toConsoleString());
    console.log(`\n  ❌ Error: ${error instanceof Error ? error.message : 'Unknown error'}`);

    return {
      success: false,
      response: '',
      latency: summary,
      metrics,
      toolTimings: [],
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Main function
 */
async function main() {
  console.log('=' .repeat(60));
  console.log('  MULTI-AGENT WORKFLOW LATENCY ANALYSIS');
  console.log('='.repeat(60));
  console.log(`\nEnvironment: ${process.env.VERCEL_ENV || 'local'}`);
  console.log(`Vercel Timeout: 60s (warning at 55s)`);
  console.log(`Test Cases: ${TEST_CASES.length}`);

  const results: Array<{
    testCase: TestCase;
    result: Awaited<ReturnType<typeof runTestCase>>;
  }> = [];

  // Run each test case
  for (const testCase of TEST_CASES) {
    const result = await runTestCase(testCase);
    results.push({ testCase, result });

    // Add delay between tests to avoid rate limiting
    if (TEST_CASES.indexOf(testCase) < TEST_CASES.length - 1) {
      console.log('\n  Waiting 2s before next test...');
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  // Print summary
  console.log('\n' + '='.repeat(60));
  console.log('  SUMMARY');
  console.log('='.repeat(60));

  const successCount = results.filter((r) => r.result.success).length;
  const avgDuration =
    results.reduce((sum, r) => sum + r.result.latency.totalDuration, 0) /
    results.length;

  console.log(`\nResults: ${successCount}/${results.length} succeeded`);
  console.log(`Average Duration: ${Math.round(avgDuration)}ms`);

  console.log('\nPer-Test Summary:');
  console.log('─'.repeat(60));
  for (const { testCase, result } of results) {
    const status = result.success ? '✅' : '❌';
    const duration = `${result.latency.totalDuration}ms`;
    const slowest = result.latency.slowestStep
      ? `(slowest: ${result.latency.slowestStep.name})`
      : '';
    console.log(`  ${status} ${testCase.name.padEnd(20)} ${duration.padStart(8)} ${slowest}`);
  }

  // Aggregate step timing across all tests
  console.log('\nAggregate Step Analysis:');
  console.log('─'.repeat(60));

  const stepTotals: Record<string, { total: number; count: number }> = {};
  for (const { result } of results) {
    for (const [step, duration] of Object.entries(result.latency.stepBreakdown)) {
      if (!stepTotals[step]) {
        stepTotals[step] = { total: 0, count: 0 };
      }
      stepTotals[step].total += duration;
      stepTotals[step].count += 1;
    }
  }

  const sortedSteps = Object.entries(stepTotals)
    .map(([name, { total, count }]) => ({
      name,
      avg: Math.round(total / count),
      total,
      count,
    }))
    .sort((a, b) => b.avg - a.avg);

  for (const step of sortedSteps) {
    const bar = '█'.repeat(Math.round(step.avg / 1000));
    console.log(`  ${step.name.padEnd(25)} avg: ${String(step.avg).padStart(6)}ms ${bar}`);
  }

  // Aggregate tool timing across all tests
  console.log('\n📊 Tool Call Analysis (All Tests):');
  console.log('─'.repeat(60));

  const toolTotals: Record<string, { total: number; count: number }> = {};
  for (const { result } of results) {
    for (const timing of result.toolTimings) {
      if (!toolTotals[timing.toolName]) {
        toolTotals[timing.toolName] = { total: 0, count: 0 };
      }
      toolTotals[timing.toolName].total += timing.duration || 0;
      toolTotals[timing.toolName].count += 1;
    }
  }

  const sortedTools = Object.entries(toolTotals)
    .map(([name, { total, count }]) => ({
      name,
      avg: Math.round(total / count),
      total,
      count,
    }))
    .sort((a, b) => b.avg - a.avg);

  if (sortedTools.length > 0) {
    for (const tool of sortedTools) {
      const bar = '█'.repeat(Math.min(20, Math.round(tool.avg / 1000)));
      console.log(`  ${tool.name.padEnd(25)} avg: ${String(tool.avg).padStart(6)}ms (${tool.count} calls) ${bar}`);
    }
  } else {
    console.log('  No tool calls recorded (events may not be emitted for nested agents)');
  }

  // Recommendations
  console.log('\n' + '='.repeat(60));
  console.log('  RECOMMENDATIONS');
  console.log('='.repeat(60));

  if (avgDuration > 50000) {
    console.log('\n⚠️  CRITICAL: Average duration exceeds safe threshold');
    console.log('   Consider:');
    console.log('   - Reducing Verifier reasoning effort from "high" to "medium"');
    console.log('   - Running Verifier in parallel with Formatter');
    console.log('   - Caching retrieval results for common queries');
    console.log('   - Using streaming to show progress earlier');
  } else if (avgDuration > 40000) {
    console.log('\n⚡ CAUTION: Average duration is approaching timeout threshold');
    console.log('   Consider optimizing slowest steps.');
  } else {
    console.log('\n✅ Latency is within acceptable range for Vercel deployment');
  }

  // Find consistently slow steps
  const slowSteps = sortedSteps.filter((s) => s.avg > 10000);
  if (slowSteps.length > 0) {
    console.log(`\n🐌 Slowest steps (>10s avg):`);
    for (const step of slowSteps) {
      console.log(`   - ${step.name}: ${step.avg}ms average`);
    }
  }

  console.log('\n' + '='.repeat(60));
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
