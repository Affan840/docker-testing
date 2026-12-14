import { describe, expect, it } from 'vitest';
import {
  ContainerSnapshotSchema,
  SCENARIO_DEFINITIONS,
  ScenarioDefinitionSchema,
  TelemetryPointSchema,
  TestRunSchema,
  findScenarioById,
} from '../src/index.js';

describe('@containerguard/shared schemas', () => {
  it('validates all built-in scenario definitions', () => {
    expect(SCENARIO_DEFINITIONS.length).toBeGreaterThanOrEqual(6);
    for (const scenario of SCENARIO_DEFINITIONS) {
      const parsed = ScenarioDefinitionSchema.safeParse(scenario);
      expect(parsed.success).toBe(true);
    }
  });

  it('finds scenario by id and returns undefined for unknown ids', () => {
    expect(findScenarioById('crash-recovery-sigkill')?.targetService).toBe('sut-api');
    expect(findScenarioById('does-not-exist')).toBeUndefined();
  });

  it('validates container snapshots and rejects negative stats', () => {
    const valid = ContainerSnapshotSchema.safeParse({
      id: 'abc123def456',
      name: 'sut-api',
      service: 'sut-api',
      image: 'containerguard-sut-api:latest',
      state: 'running',
      health: 'healthy',
      restartCount: 0,
      oomKilled: false,
      exitCode: 0,
      cpuPercent: 12.4,
      memoryUsageMb: 64.2,
      memoryLimitMb: 256,
      memoryPercent: 25.08,
      startedAt: '2026-12-14T10:00:00.000Z',
      timestamp: '2026-12-14T10:01:00.000Z',
    });
    expect(valid.success).toBe(true);

    const invalid = ContainerSnapshotSchema.safeParse({
      id: 'abc123def456',
      name: 'sut-api',
      service: 'sut-api',
      image: 'containerguard-sut-api:latest',
      state: 'running',
      health: 'healthy',
      restartCount: -1,
      oomKilled: false,
      exitCode: 0,
      cpuPercent: -5,
      memoryUsageMb: 64.2,
      memoryLimitMb: 256,
      memoryPercent: 25.08,
      startedAt: null,
      timestamp: '2026-12-14T10:01:00.000Z',
    });
    expect(invalid.success).toBe(false);
  });

  it('validates telemetry points and test run records', () => {
    const point = TelemetryPointSchema.parse({
      secondOffset: 5,
      timestamp: '2026-12-14T10:01:05.000Z',
      phase: 'BASELINE',
      rps: 25,
      success2xx: 25,
      error5xx: 0,
      networkErrors: 0,
      p50Ms: 8.2,
      p95Ms: 14.5,
      p99Ms: 19.1,
      targetCpuPercent: 18.2,
      targetMemoryPercent: 32.1,
    });

    const run = TestRunSchema.safeParse({
      id: 'run_01',
      scenarioId: 'crash-recovery-sigkill',
      scenarioTitle: 'Crash Recovery (SIGKILL)',
      targetService: 'sut-api',
      faultType: 'CONTAINER_KILL_SIGKILL',
      status: 'PASSED',
      phase: 'COMPLETED',
      startedAt: '2026-12-14T10:01:00.000Z',
      finishedAt: '2026-12-14T10:01:30.000Z',
      durationMs: 30_000,
      slaThresholds: {
        maxMttrMs: 12_000,
        minAvailabilityPct: 50,
        maxP95LatencyMs: 2_000,
      },
      slaChecks: [
        {
          name: 'MTTR <= 12000ms',
          passed: true,
          expected: '<= 12000ms',
          actual: '4200ms',
        },
      ],
      metrics: {
        totalRequests: 500,
        successfulRequests: 420,
        failedRequests: 80,
        availabilityPct: 84,
        baselineP95Ms: 15,
        overallP95Ms: 210,
        peakP95Ms: 890,
        mttrMs: 4200,
        oomKilledObserved: false,
        exitCodeObserved: 137,
        restartDelta: 1,
        dataDurabilityPct: null,
        droppedInFlightCount: null,
      },
      events: [],
      telemetry: [point],
      errorMessage: null,
    });

    expect(run.success).toBe(true);
  });
});
