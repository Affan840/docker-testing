import { z } from 'zod';
import {
  type ErrorCode,
  FaultTypeSchema,
  SutServiceNameSchema,
} from '../constants/faultTypes.js';
import { SlaThresholdsSchema } from './scenario.schema.js';

export const TestRunStatusSchema = z.enum([
  'RUNNING',
  'PASSED',
  'FAILED',
  'ABORTED',
  'ERROR',
]);
export type TestRunStatus = z.infer<typeof TestRunStatusSchema>;

export const RunPhaseSchema = z.enum([
  'PREFLIGHT',
  'BASELINE',
  'FAULT_INJECTED',
  'RECOVERING',
  'COOLDOWN',
  'COMPLETED',
]);
export type RunPhase = z.infer<typeof RunPhaseSchema>;

/** One-second aggregated load and resource telemetry sample. */
export const TelemetryPointSchema = z.object({
  secondOffset: z.number().int().nonnegative(),
  timestamp: z.string(),
  phase: RunPhaseSchema,
  rps: z.number().nonnegative(),
  success2xx: z.number().int().nonnegative(),
  error5xx: z.number().int().nonnegative(),
  networkErrors: z.number().int().nonnegative(),
  p50Ms: z.number().nonnegative(),
  p95Ms: z.number().nonnegative(),
  p99Ms: z.number().nonnegative(),
  targetCpuPercent: z.number().nonnegative(),
  targetMemoryPercent: z.number().nonnegative(),
});
export type TelemetryPoint = z.infer<typeof TelemetryPointSchema>;

export const FaultEventTypeSchema = z.enum([
  'RUN_STARTED',
  'BASELINE_COMPLETE',
  'FAULT_INJECTED',
  'CRASH_DETECTED',
  'OOM_DETECTED',
  'RECOVERY_DETECTED',
  'FAULT_REVERTED',
  'RUN_FINISHED',
  'RUN_ABORTED',
]);
export type FaultEventType = z.infer<typeof FaultEventTypeSchema>;

/** Timestamped milestone marker rendered vertically on telemetry charts. */
export const FaultTimelineEventSchema = z.object({
  type: FaultEventTypeSchema,
  secondOffset: z.number().nonnegative(),
  timestamp: z.string(),
  message: z.string().min(1),
  metadata: z.record(z.unknown()).optional(),
});
export type FaultTimelineEvent = z.infer<typeof FaultTimelineEventSchema>;

/** Individual SLA assertion result computed at the end of a test run. */
export const SlaCheckResultSchema = z.object({
  name: z.string().min(1),
  passed: z.boolean(),
  expected: z.string().min(1),
  actual: z.string().min(1),
});
export type SlaCheckResult = z.infer<typeof SlaCheckResultSchema>;

/** Summary metrics calculated for a finished reliability test run. */
export const TestRunMetricsSchema = z.object({
  totalRequests: z.number().int().nonnegative(),
  successfulRequests: z.number().int().nonnegative(),
  failedRequests: z.number().int().nonnegative(),
  availabilityPct: z.number().min(0).max(100),
  baselineP95Ms: z.number().nonnegative(),
  overallP95Ms: z.number().nonnegative(),
  peakP95Ms: z.number().nonnegative(),
  mttrMs: z.number().nonnegative().nullable(),
  oomKilledObserved: z.boolean(),
  exitCodeObserved: z.number().int().nullable(),
  restartDelta: z.number().int().nonnegative(),
  dataDurabilityPct: z.number().min(0).max(100).nullable(),
  droppedInFlightCount: z.number().int().nonnegative().nullable(),
});
export type TestRunMetrics = z.infer<typeof TestRunMetricsSchema>;

/** Full persisted reliability test run record. */
export const TestRunSchema = z.object({
  id: z.string().min(1),
  scenarioId: z.string().min(1),
  scenarioTitle: z.string().min(1),
  targetService: SutServiceNameSchema,
  faultType: FaultTypeSchema,
  status: TestRunStatusSchema,
  phase: RunPhaseSchema,
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
  durationMs: z.number().nonnegative(),
  slaThresholds: SlaThresholdsSchema,
  slaChecks: z.array(SlaCheckResultSchema),
  metrics: TestRunMetricsSchema,
  events: z.array(FaultTimelineEventSchema),
  telemetry: z.array(TelemetryPointSchema),
  errorMessage: z.string().nullable(),
});
export type TestRun = z.infer<typeof TestRunSchema>;

/** Lightweight run summary for list tables (omits full telemetry arrays). */
export const TestRunSummarySchema = TestRunSchema.omit({
  telemetry: true,
  events: true,
});
export type TestRunSummary = z.infer<typeof TestRunSummarySchema>;

/** Uniform API envelope returned by all Control Plane HTTP endpoints. */
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: ErrorCode;
    message: string;
    details?: unknown;
  };
}
