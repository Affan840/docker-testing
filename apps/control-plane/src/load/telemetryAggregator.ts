import type {
  RunPhase,
  SlaCheckResult,
  SlaThresholds,
  TelemetryPoint,
  TestRunMetrics,
} from '@containerguard/shared';

export interface RequestSample {
  statusGroup: '2xx' | '5xx' | 'network_error';
  latencyMs: number;
}

export function percentile(sortedValues: readonly number[], p: number): number {
  if (sortedValues.length === 0) return 0;
  const idx = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedValues.length) - 1),
  );
  return Number((sortedValues[idx] ?? 0).toFixed(2));
}

/**
 * Aggregates per-request samples into bounded 1-second time-series buckets
 * so telemetry streaming and MongoDB storage remain O(duration_seconds).
 */
export class TelemetryAggregator {
  private samples: RequestSample[] = [];
  private allPoints: TelemetryPoint[] = [];
  private allLatencies: number[] = [];
  private totalRequests = 0;
  private successfulRequests = 0;
  private failedRequests = 0;

  recordSample(sample: RequestSample): void {
    this.samples.push(sample);
    this.totalRequests += 1;
    if (sample.statusGroup === '2xx') {
      this.successfulRequests += 1;
    } else {
      this.failedRequests += 1;
    }
    if (this.allLatencies.length < 20_000) {
      this.allLatencies.push(sample.latencyMs);
    }
  }

  flushSecond(
    secondOffset: number,
    phase: RunPhase,
    targetCpuPercent: number,
    targetMemoryPercent: number,
  ): TelemetryPoint {
    const batch = this.samples.splice(0, this.samples.length);
    let success2xx = 0;
    let error5xx = 0;
    let networkErrors = 0;
    const latencies: number[] = [];

    for (const s of batch) {
      latencies.push(s.latencyMs);
      if (s.statusGroup === '2xx') success2xx += 1;
      else if (s.statusGroup === '5xx') error5xx += 1;
      else networkErrors += 1;
    }

    latencies.sort((a, b) => a - b);

    const point: TelemetryPoint = {
      secondOffset,
      timestamp: new Date().toISOString(),
      phase,
      rps: batch.length,
      success2xx,
      error5xx,
      networkErrors,
      p50Ms: percentile(latencies, 50),
      p95Ms: percentile(latencies, 95),
      p99Ms: percentile(latencies, 99),
      targetCpuPercent,
      targetMemoryPercent,
    };

    if (this.allPoints.length < 600) {
      this.allPoints.push(point);
    }
    return point;
  }

  getPoints(): TelemetryPoint[] {
    return this.allPoints;
  }

  buildMetrics(extras: {
    mttrMs: number | null;
    oomKilledObserved: boolean;
    exitCodeObserved: number | null;
    restartDelta: number;
    dataDurabilityPct: number | null;
    droppedInFlightCount: number | null;
  }): TestRunMetrics {
    const sorted = [...this.allLatencies].sort((a, b) => a - b);
    const baselinePoints = this.allPoints.filter((p) => p.phase === 'BASELINE');
    const baselineP95Ms =
      baselinePoints.length > 0
        ? Number(
            (
              baselinePoints.reduce((acc, p) => acc + p.p95Ms, 0) /
              baselinePoints.length
            ).toFixed(2),
          )
        : 0;

    const peakP95Ms = this.allPoints.reduce(
      (max, p) => (p.p95Ms > max ? p.p95Ms : max),
      0,
    );

    const availabilityPct =
      this.totalRequests > 0
        ? Number(((this.successfulRequests / this.totalRequests) * 100).toFixed(2))
        : 0;

    return {
      totalRequests: this.totalRequests,
      successfulRequests: this.successfulRequests,
      failedRequests: this.failedRequests,
      availabilityPct,
      baselineP95Ms,
      overallP95Ms: percentile(sorted, 95),
      peakP95Ms,
      mttrMs: extras.mttrMs,
      oomKilledObserved: extras.oomKilledObserved,
      exitCodeObserved: extras.exitCodeObserved,
      restartDelta: extras.restartDelta,
      dataDurabilityPct: extras.dataDurabilityPct,
      droppedInFlightCount: extras.droppedInFlightCount,
    };
  }
}

export function evaluateSlas(
  thresholds: SlaThresholds,
  metrics: TestRunMetrics,
): SlaCheckResult[] {
  const checks: SlaCheckResult[] = [];

  checks.push({
    name: 'Recovery Time (MTTR)',
    passed: metrics.mttrMs !== null && metrics.mttrMs <= thresholds.maxMttrMs,
    expected: `<= ${thresholds.maxMttrMs} ms`,
    actual: metrics.mttrMs !== null ? `${metrics.mttrMs} ms` : 'Did not recover',
  });

  checks.push({
    name: 'Availability',
    passed: metrics.availabilityPct >= thresholds.minAvailabilityPct,
    expected: `>= ${thresholds.minAvailabilityPct}%`,
    actual: `${metrics.availabilityPct}%`,
  });

  checks.push({
    name: 'Overall p95 Latency',
    passed: metrics.overallP95Ms <= thresholds.maxP95LatencyMs,
    expected: `<= ${thresholds.maxP95LatencyMs} ms`,
    actual: `${metrics.overallP95Ms} ms`,
  });

  if (thresholds.expectOomKilled !== undefined) {
    checks.push({
      name: 'OOM Isolation (OOMKilled)',
      passed: metrics.oomKilledObserved === thresholds.expectOomKilled,
      expected: String(thresholds.expectOomKilled),
      actual: String(metrics.oomKilledObserved),
    });
  }

  if (thresholds.minDataDurabilityPct !== undefined) {
    const durability = metrics.dataDurabilityPct ?? 0;
    checks.push({
      name: 'Data Durability',
      passed: durability >= thresholds.minDataDurabilityPct,
      expected: `>= ${thresholds.minDataDurabilityPct}%`,
      actual: `${durability}%`,
    });
  }

  if (thresholds.maxDroppedInFlight !== undefined) {
    const dropped = metrics.droppedInFlightCount ?? 0;
    checks.push({
      name: 'Graceful In-Flight Drain',
      passed: dropped <= thresholds.maxDroppedInFlight,
      expected: `<= ${thresholds.maxDroppedInFlight} dropped`,
      actual: `${dropped} dropped`,
    });
  }

  return checks;
}
