import { describe, expect, it } from 'vitest';
import {
  TelemetryAggregator,
  evaluateSlas,
  percentile,
} from '../../src/load/telemetryAggregator.js';

describe('TelemetryAggregator & SLA evaluator', () => {
  it('computes accurate percentiles and 1-second buckets', () => {
    expect(percentile([], 95)).toBe(0);
    expect(percentile([10, 20, 30, 40, 100], 95)).toBe(100);
    expect(percentile([10, 20, 30, 40, 100], 50)).toBe(30);

    const agg = new TelemetryAggregator();
    agg.recordSample({ statusGroup: '2xx', latencyMs: 12 });
    agg.recordSample({ statusGroup: '2xx', latencyMs: 22 });
    agg.recordSample({ statusGroup: '5xx', latencyMs: 150 });
    agg.recordSample({ statusGroup: 'network_error', latencyMs: 300 });

    const point = agg.flushSecond(0, 'BASELINE', 14.5, 28.2);
    expect(point.rps).toBe(4);
    expect(point.success2xx).toBe(2);
    expect(point.error5xx).toBe(1);
    expect(point.networkErrors).toBe(1);
    expect(point.p95Ms).toBe(300);

    const metrics = agg.buildMetrics({
      mttrMs: 4200,
      oomKilledObserved: false,
      exitCodeObserved: 137,
      restartDelta: 1,
      dataDurabilityPct: 100,
      droppedInFlightCount: 0,
    });
    expect(metrics.availabilityPct).toBe(50);
    expect(metrics.mttrMs).toBe(4200);
  });

  it('evaluates SLA thresholds accurately for pass and fail cases', () => {
    const agg = new TelemetryAggregator();
    agg.recordSample({ statusGroup: '2xx', latencyMs: 25 });
    agg.flushSecond(0, 'BASELINE', 10, 20);

    const metrics = agg.buildMetrics({
      mttrMs: 8500,
      oomKilledObserved: true,
      exitCodeObserved: 137,
      restartDelta: 1,
      dataDurabilityPct: 100,
      droppedInFlightCount: 0,
    });

    const passing = evaluateSlas(
      {
        maxMttrMs: 10_000,
        minAvailabilityPct: 95,
        maxP95LatencyMs: 200,
        expectOomKilled: true,
        minDataDurabilityPct: 100,
        maxDroppedInFlight: 0,
      },
      metrics,
    );
    expect(passing.every((c) => c.passed)).toBe(true);

    const failing = evaluateSlas(
      {
        maxMttrMs: 5_000,
        minAvailabilityPct: 95,
        maxP95LatencyMs: 200,
      },
      metrics,
    );
    expect(failing.find((c) => c.name === 'Recovery Time (MTTR)')?.passed).toBe(false);
  });
});
