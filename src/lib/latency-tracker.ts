/**
 * Latency Tracker for Multi-Agent Workflow
 *
 * Tracks timing across each agent step in the workflow to identify
 * performance bottlenecks and monitor for timeout risks.
 */

export interface StepTiming {
  name: string;
  startTime: number;
  endTime?: number;
  duration?: number;
  metadata?: Record<string, unknown>;
}

export interface WorkflowLatency {
  workflowId: string;
  startTime: number;
  endTime?: number;
  totalDuration?: number;
  steps: StepTiming[];
  metadata?: Record<string, unknown>;
}

/**
 * Latency Tracker class for tracking multi-step workflow timing
 */
export class LatencyTracker {
  private workflow: WorkflowLatency;
  private currentStep: StepTiming | null = null;

  constructor(workflowId?: string, metadata?: Record<string, unknown>) {
    this.workflow = {
      workflowId: workflowId || `wf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      startTime: Date.now(),
      steps: [],
      metadata,
    };
  }

  /**
   * Start tracking a new step
   */
  startStep(name: string, metadata?: Record<string, unknown>): void {
    // End any current step first
    if (this.currentStep) {
      this.endStep();
    }

    this.currentStep = {
      name,
      startTime: Date.now(),
      metadata,
    };
  }

  /**
   * End the current step
   */
  endStep(metadata?: Record<string, unknown>): StepTiming | null {
    if (!this.currentStep) {
      return null;
    }

    const endTime = Date.now();
    const step: StepTiming = {
      ...this.currentStep,
      endTime,
      duration: endTime - this.currentStep.startTime,
      metadata: { ...this.currentStep.metadata, ...metadata },
    };

    this.workflow.steps.push(step);
    this.currentStep = null;

    return step;
  }

  /**
   * End the workflow and calculate total duration
   */
  endWorkflow(metadata?: Record<string, unknown>): WorkflowLatency {
    // End any current step
    if (this.currentStep) {
      this.endStep();
    }

    const endTime = Date.now();
    this.workflow.endTime = endTime;
    this.workflow.totalDuration = endTime - this.workflow.startTime;
    this.workflow.metadata = { ...this.workflow.metadata, ...metadata };

    return this.workflow;
  }

  /**
   * Get current workflow state
   */
  getWorkflow(): WorkflowLatency {
    return this.workflow;
  }

  /**
   * Get elapsed time since workflow started
   */
  getElapsedTime(): number {
    return Date.now() - this.workflow.startTime;
  }

  /**
   * Check if workflow is at risk of timeout
   */
  isTimeoutRisk(thresholdMs: number = 55000): boolean {
    return this.getElapsedTime() > thresholdMs;
  }

  /**
   * Get summary statistics
   */
  getSummary(): {
    totalDuration: number;
    stepCount: number;
    averageStepDuration: number;
    slowestStep: StepTiming | null;
    stepBreakdown: Record<string, number>;
  } {
    const completedSteps = this.workflow.steps.filter((s) => s.duration);
    const totalDuration = this.workflow.totalDuration || this.getElapsedTime();

    const stepBreakdown: Record<string, number> = {};
    let slowestStep: StepTiming | null = null;
    let maxDuration = 0;

    for (const step of completedSteps) {
      if (step.duration) {
        stepBreakdown[step.name] = step.duration;
        if (step.duration > maxDuration) {
          maxDuration = step.duration;
          slowestStep = step;
        }
      }
    }

    const totalStepDuration = completedSteps.reduce(
      (sum, s) => sum + (s.duration || 0),
      0
    );

    return {
      totalDuration,
      stepCount: completedSteps.length,
      averageStepDuration:
        completedSteps.length > 0
          ? Math.round(totalStepDuration / completedSteps.length)
          : 0,
      slowestStep,
      stepBreakdown,
    };
  }

  /**
   * Format latency for HoneyHive metrics
   */
  toHoneyHiveMetrics(): Record<string, number> {
    const summary = this.getSummary();
    const metrics: Record<string, number> = {
      total_duration_ms: summary.totalDuration,
      step_count: summary.stepCount,
      average_step_duration_ms: summary.averageStepDuration,
    };

    // Add individual step durations
    for (const [name, duration] of Object.entries(summary.stepBreakdown)) {
      const metricName = `step_${name.toLowerCase().replace(/\s+/g, '_')}_ms`;
      metrics[metricName] = duration;
    }

    return metrics;
  }

  /**
   * Format latency for console logging
   */
  toConsoleString(): string {
    const summary = this.getSummary();
    const lines = [
      `\n=== Workflow Latency: ${this.workflow.workflowId} ===`,
      `Total Duration: ${summary.totalDuration}ms`,
      `Steps: ${summary.stepCount}`,
      ``,
      `Step Breakdown:`,
    ];

    for (const step of this.workflow.steps) {
      const duration = step.duration || 0;
      const percent = summary.totalDuration
        ? Math.round((duration / summary.totalDuration) * 100)
        : 0;
      const bar = '█'.repeat(Math.round(percent / 5));
      lines.push(`  ${step.name.padEnd(20)} ${String(duration).padStart(6)}ms ${bar} ${percent}%`);
    }

    if (summary.slowestStep) {
      lines.push(`\nSlowest Step: ${summary.slowestStep.name} (${summary.slowestStep.duration}ms)`);
    }

    return lines.join('\n');
  }
}

/**
 * Create a new latency tracker
 */
export function createLatencyTracker(
  workflowId?: string,
  metadata?: Record<string, unknown>
): LatencyTracker {
  return new LatencyTracker(workflowId, metadata);
}

/**
 * Higher-order function to wrap an async function with timing
 */
export async function withTiming<T>(
  tracker: LatencyTracker,
  stepName: string,
  fn: () => Promise<T>,
  metadata?: Record<string, unknown>
): Promise<T> {
  tracker.startStep(stepName, metadata);
  try {
    const result = await fn();
    tracker.endStep({ success: true });
    return result;
  } catch (error) {
    tracker.endStep({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    throw error;
  }
}
