import { randomUUID } from 'node:crypto';
import type {
  FaultEventType,
  FaultTimelineEvent,
  RunPhase,
  ScenarioDefinition,
  TelemetryPoint,
  TestRun,
  TestRunStatus,
} from '@containerguard/shared';
import type { FaultInjector } from '../chaos/faultInjector.js';
import type { ToxiproxyClient } from '../chaos/toxiproxyClient.js';
import { logger } from '../config/logger.js';
import type { DockerService } from '../docker/dockerService.js';
import { LoadGenerator } from '../load/loadGenerator.js';
import { TelemetryAggregator, evaluateSlas } from '../load/telemetryAggregator.js';
import { AppError } from '../utils/appError.js';
import type { TestRunRepository } from './runRepository.js';

export interface RunnerEventsSink {
  onState: (payload: {
    runId: string;
    scenarioId: string;
    scenarioTitle: string;
    status: TestRunStatus;
    phase: RunPhase;
  }) => void;
  onTelemetry: (runId: string, point: TelemetryPoint) => void;
  onEvent: (runId: string, event: FaultTimelineEvent) => void;
}

export class ScenarioRunner {
  private readonly dockerService: DockerService;
  private readonly faultInjector: FaultInjector;
  private readonly toxiproxy: ToxiproxyClient;
  private readonly repository: TestRunRepository;
  private readonly sutApiUrl: string;
  private readonly sink: RunnerEventsSink;

  private activeRunId: string | null = null;
  private activeAbortController: AbortController | null = null;
  private activeRunSnapshot: TestRun | null = null;

  constructor(deps: {
    dockerService: DockerService;
    faultInjector: FaultInjector;
    toxiproxy: ToxiproxyClient;
    repository: TestRunRepository;
    sutApiUrl: string;
    sink: RunnerEventsSink;
  }) {
    this.dockerService = deps.dockerService;
    this.faultInjector = deps.faultInjector;
    this.toxiproxy = deps.toxiproxy;
    this.repository = deps.repository;
    this.sutApiUrl = deps.sutApiUrl.replace(/\/+$/, '');
    this.sink = deps.sink;
  }

  getActiveRun(): TestRun | null {
    return this.activeRunSnapshot;
  }

  async abortActiveRun(): Promise<boolean> {
    if (!this.activeAbortController || !this.activeRunId) {
      return false;
    }
    this.activeAbortController.abort();
    return true;
  }

  async runScenario(scenario: ScenarioDefinition): Promise<TestRun> {
    if (this.activeRunId !== null) {
      throw new AppError(
        409,
        'RUN_CONFLICT',
        `Another reliability run (${this.activeRunId}) is already in progress`,
      );
    }

    const runId = `run_${new Date().toISOString().replace(/[:.]/g, '-')}_${randomUUID().slice(0, 6)}`;
    const abortController = new AbortController();
    this.activeRunId = runId;
    this.activeAbortController = abortController;

    const startedAtMs = Date.now();
    const startedAt = new Date(startedAtMs).toISOString();
    const aggregator = new TelemetryAggregator();
    const loadGenerator = new LoadGenerator();
    const events: FaultTimelineEvent[] = [];

    let phase: RunPhase = 'PREFLIGHT';
    let status: TestRunStatus = 'RUNNING';
    let mttrMs: number | null = null;
    let oomKilledObserved = false;
    let exitCodeObserved: number | null = null;
    let restartDelta = 0;
    let dataDurabilityPct: number | null = null;
    let droppedInFlightCount: number | null = null;
    let errorMessage: string | null = null;
    let revertFault: (() => Promise<void>) | null = null;
    let stopWatchingEvents: (() => void) | null = null;
    let telemetryTimer: NodeJS.Timeout | null = null;
    let secondCounter = 0;
    let telemetryStartedAtMs: number | null = null;
    let sentinelKeys: string[] = [];

    const currentOffsetSec = (atMs = Date.now()): number => {
      if (telemetryStartedAtMs === null) return 0;
      return Math.max(0, Number(((atMs - telemetryStartedAtMs) / 1000).toFixed(1)));
    };

    const emitEvent = (
      type: FaultEventType,
      message: string,
      metadata?: Record<string, unknown>,
      offsetOverrideSec?: number,
    ): void => {
      const evt: FaultTimelineEvent = {
        type,
        secondOffset: offsetOverrideSec ?? currentOffsetSec(),
        timestamp: new Date().toISOString(),
        message,
        metadata,
      };
      events.push(evt);
      this.sink.onEvent(runId, evt);
    };

    const setPhase = (next: RunPhase): void => {
      phase = next;
      if (this.activeRunSnapshot) {
        this.activeRunSnapshot.phase = next;
      }
      this.sink.onState({
        runId,
        scenarioId: scenario.id,
        scenarioTitle: scenario.title,
        status,
        phase: next,
      });
    };

    this.activeRunSnapshot = {
      id: runId,
      scenarioId: scenario.id,
      scenarioTitle: scenario.title,
      targetService: scenario.targetService,
      faultType: scenario.faultType,
      status: 'RUNNING',
      phase: 'PREFLIGHT',
      startedAt,
      finishedAt: null,
      durationMs: 0,
      slaThresholds: scenario.slaThresholds,
      slaChecks: [],
      metrics: aggregator.buildMetrics({
        mttrMs: null,
        oomKilledObserved: false,
        exitCodeObserved: null,
        restartDelta: 0,
        dataDurabilityPct: null,
        droppedInFlightCount: null,
      }),
      events,
      telemetry: [],
      errorMessage: null,
    };

    let completedRun!: TestRun;

    try {
      // 1. PREFLIGHT
      setPhase('PREFLIGHT');
      emitEvent('RUN_STARTED', `Starting preflight checks for ${scenario.title}`);

      await this.dockerService.reconcileStaleState();
      await this.toxiproxy.resetAll();

      const initialTarget = await this.dockerService.getContainerSnapshot(
        scenario.targetService,
      );
      if (initialTarget.state !== 'running') {
        throw new AppError(
          409,
          'SUT_UNHEALTHY',
          `Target service "${scenario.targetService}" is "${initialTarget.state}" instead of running`,
        );
      }

      const readyOk = await this.checkSutReady();
      if (!readyOk) {
        throw new AppError(
          503,
          'SUT_UNHEALTHY',
          'SUT API /ready probe failed during preflight',
        );
      }

      if (scenario.faultConfig.verifyDataDurability) {
        sentinelKeys = await this.writeSentinelRecords(runId, 3);
      }

      // Start 1Hz telemetry ticker & load generator
      telemetryStartedAtMs = Date.now();
      let latestCpu = initialTarget.cpuPercent;
      let latestMem = initialTarget.memoryPercent;
      telemetryTimer = setInterval(() => {
        void this.dockerService
          .getContainerSnapshot(scenario.targetService)
          .then((snap) => {
            latestCpu = snap.cpuPercent;
            latestMem = snap.memoryPercent;
            if (snap.oomKilled) oomKilledObserved = true;
            if (snap.exitCode !== 0) exitCodeObserved = snap.exitCode;
            const delta = snap.restartCount - initialTarget.restartCount;
            if (delta > restartDelta) restartDelta = delta;
          })
          .catch(() => undefined);

        const point = aggregator.flushSecond(
          secondCounter,
          phase,
          latestCpu,
          latestMem,
        );
        secondCounter += 1;
        this.sink.onTelemetry(runId, point);
      }, 1_000);

      loadGenerator.start({
        targetUrl: `${this.sutApiUrl}${scenario.loadProfile.endpointPath}`,
        targetRps: scenario.loadProfile.targetRps,
        concurrency: scenario.loadProfile.concurrency,
        onSample: (sample) => aggregator.recordSample(sample),
      });

      // 2. BASELINE
      setPhase('BASELINE');
      await sleepWithAbort(
        scenario.loadProfile.baselineSeconds * 1_000,
        abortController.signal,
      );
      emitEvent('BASELINE_COMPLETE', 'Baseline load phase completed');

      // 3. FAULT INJECTION
      setPhase('FAULT_INJECTED');
      stopWatchingEvents = await this.dockerService.watchServiceEvents(
        scenario.targetService,
        {
          onOom: () => {
            if (!oomKilledObserved) {
              oomKilledObserved = true;
              emitEvent('OOM_DETECTED', `OOM kill detected on ${scenario.targetService}`);
            }
          },
          onDie: (code) => {
            if (exitCodeObserved === null) {
              exitCodeObserved = code;
              emitEvent(
                'CRASH_DETECTED',
                `${scenario.targetService} exited with code ${code}`,
              );
            }
          },
        },
      );

      let inFlightPromise: Promise<number> | null = null;
      if (scenario.faultConfig.verifyInFlightDrain) {
        inFlightPromise = this.launchInFlightDrainProbe(4);
        await sleepWithAbort(200, abortController.signal);
      }

      const faultInjectedAtMs = Date.now();
      const faultOffsetSec = currentOffsetSec(faultInjectedAtMs);
      const faultHandle = await this.faultInjector.inject(
        scenario.faultType,
        scenario.targetService,
        scenario.faultConfig,
      );
      revertFault = faultHandle.revert;
      emitEvent(
        'FAULT_INJECTED',
        `Injected ${scenario.faultType} on ${scenario.targetService}`,
        undefined,
        faultOffsetSec,
      );

      // 4. RECOVERY OBSERVATION
      setPhase('RECOVERING');
      if (scenario.faultConfig.durationMs) {
        await sleepWithAbort(
          scenario.faultConfig.durationMs,
          abortController.signal,
        );
        await faultHandle.revert();
        revertFault = null;
        emitEvent('FAULT_REVERTED', `Reverted ${scenario.faultType}`);
      }

      const recoveryResult = await this.waitForRecovery({
        targetService: scenario.targetService,
        initialRestartCount: initialTarget.restartCount,
        faultInjectedAtMs,
        timeoutMs: scenario.loadProfile.recoveryTimeoutSeconds * 1_000,
        signal: abortController.signal,
        onOomDetected: () => {
          if (!oomKilledObserved) {
            oomKilledObserved = true;
            emitEvent('OOM_DETECTED', `OOM kill detected on ${scenario.targetService}`);
          }
        },
        onCrashDetected: (code) => {
          if (exitCodeObserved === null) {
            exitCodeObserved = code;
            emitEvent(
              'CRASH_DETECTED',
              `${scenario.targetService} exited with code ${code}`,
            );
          }
        },
      });

      mttrMs = recoveryResult.mttrMs;
      if (recoveryResult.oomKilled) oomKilledObserved = true;
      if (recoveryResult.exitCode !== null) exitCodeObserved = recoveryResult.exitCode;
      if (recoveryResult.restartDelta > restartDelta) {
        restartDelta = recoveryResult.restartDelta;
      }

      if (mttrMs !== null) {
        emitEvent('RECOVERY_DETECTED', `SUT recovered in ${mttrMs} ms`);
      }

      if (inFlightPromise) {
        droppedInFlightCount = await inFlightPromise;
      }

      // 5. COOLDOWN
      setPhase('COOLDOWN');
      await sleepWithAbort(
        scenario.loadProfile.cooldownSeconds * 1_000,
        abortController.signal,
      );

      if (sentinelKeys.length > 0) {
        dataDurabilityPct = await this.verifySentinelRecords(sentinelKeys);
      }

      const metrics = aggregator.buildMetrics({
        mttrMs,
        oomKilledObserved,
        exitCodeObserved,
        restartDelta,
        dataDurabilityPct,
        droppedInFlightCount,
      });
      const slaChecks = evaluateSlas(scenario.slaThresholds, metrics);
      status = slaChecks.every((c) => c.passed) ? 'PASSED' : 'FAILED';
      emitEvent('RUN_FINISHED', `Run finished with status ${status}`);
      setPhase('COMPLETED');
    } catch (err) {
      if (abortController.signal.aborted) {
        status = 'ABORTED';
        errorMessage = 'Run aborted by operator';
        emitEvent('RUN_ABORTED', 'Run aborted; SUT recovery triggered');
      } else {
        status = 'ERROR';
        errorMessage = (err as Error).message || 'Unexpected runner failure';
        emitEvent('RUN_ABORTED', `Runner error: ${errorMessage}`);
        logger.error({ runId, err: errorMessage }, 'Scenario run errored');
      }
      setPhase('COMPLETED');
    } finally {
      loadGenerator.stop();
      if (telemetryTimer) clearInterval(telemetryTimer);
      stopWatchingEvents?.();

      if (revertFault) {
        await revertFault().catch(() => undefined);
      }
      await this.dockerService.reconcileStaleState().catch(() => undefined);
      await this.toxiproxy.resetAll().catch(() => undefined);

      const finishedAtMs = Date.now();
      const finalMetrics = aggregator.buildMetrics({
        mttrMs,
        oomKilledObserved,
        exitCodeObserved,
        restartDelta,
        dataDurabilityPct,
        droppedInFlightCount,
      });
      const finalSlaChecks =
        status === 'PASSED' || status === 'FAILED'
          ? evaluateSlas(scenario.slaThresholds, finalMetrics)
          : [];

      completedRun = {
        id: runId,
        scenarioId: scenario.id,
        scenarioTitle: scenario.title,
        targetService: scenario.targetService,
        faultType: scenario.faultType,
        status,
        phase: 'COMPLETED',
        startedAt,
        finishedAt: new Date(finishedAtMs).toISOString(),
        durationMs: finishedAtMs - startedAtMs,
        slaThresholds: scenario.slaThresholds,
        slaChecks: finalSlaChecks,
        metrics: finalMetrics,
        events,
        telemetry: aggregator.getPoints(),
        errorMessage,
      };

      await this.repository.save(completedRun).catch((saveErr) => {
        logger.error({ err: (saveErr as Error).message }, 'Failed saving test run');
      });

      this.activeRunId = null;
      this.activeAbortController = null;
      this.activeRunSnapshot = null;

      this.sink.onState({
        runId,
        scenarioId: scenario.id,
        scenarioTitle: scenario.title,
        status,
        phase: 'COMPLETED',
      });
    }

    return completedRun;
  }

  private async checkSutReady(): Promise<boolean> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1_500);
    try {
      const res = await fetch(`${this.sutApiUrl}/ready`, {
        signal: controller.signal,
      });
      return res.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  private async writeSentinelRecords(runId: string, count: number): Promise<string[]> {
    const keys: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const key = `cg-sentinel-${runId}-${i}`;
      const res = await fetch(`${this.sutApiUrl}/api/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key,
          name: `Durability Sentinel ${i}`,
          value: { runId, seq: i },
          sentinel: true,
        }),
      });
      if (!res.ok) {
        throw new AppError(
          503,
          'SUT_UNHEALTHY',
          `Failed to write sentinel item ${key}: HTTP ${res.status}`,
        );
      }
      keys.push(key);
    }
    return keys;
  }

  private async verifySentinelRecords(keys: string[]): Promise<number> {
    let found = 0;
    for (const key of keys) {
      try {
        const res = await fetch(`${this.sutApiUrl}/api/items/${encodeURIComponent(key)}`);
        if (res.ok) found += 1;
      } catch {
        // Ignore failed lookup; counted as missing.
      }
    }
    return Number(((found / keys.length) * 100).toFixed(2));
  }

  private launchInFlightDrainProbe(count: number): Promise<number> {
    const requests = Array.from({ length: count }, async () => {
      try {
        const res = await fetch(`${this.sutApiUrl}/debug/slow?delayMs=1600`);
        return res.ok ? 0 : 1;
      } catch {
        return 1;
      }
    });
    return Promise.all(requests).then((results) =>
      results.reduce<number>((sum, val) => sum + val, 0),
    );
  }

  private async waitForRecovery(opts: {
    targetService: ScenarioDefinition['targetService'];
    initialRestartCount: number;
    faultInjectedAtMs: number;
    timeoutMs: number;
    signal: AbortSignal;
    onOomDetected: () => void;
    onCrashDetected: (exitCode: number) => void;
  }): Promise<{
    mttrMs: number | null;
    oomKilled: boolean;
    exitCode: number | null;
    restartDelta: number;
  }> {
    const deadline = Date.now() + opts.timeoutMs;
    let consecutiveReady = 0;
    let oomKilled = false;
    let exitCode: number | null = null;
    let restartDelta = 0;

    while (Date.now() < deadline) {
      if (opts.signal.aborted) {
        throw new Error('Aborted');
      }

      const snap = await this.dockerService
        .getContainerSnapshot(opts.targetService)
        .catch(() => null);

      if (snap) {
        if (snap.oomKilled) {
          oomKilled = true;
          opts.onOomDetected();
        }
        if (snap.exitCode !== 0 && exitCode === null) {
          exitCode = snap.exitCode;
          opts.onCrashDetected(snap.exitCode);
        }
        const delta = snap.restartCount - opts.initialRestartCount;
        if (delta > restartDelta) restartDelta = delta;
      }

      const containerHealthy =
        snap !== null &&
        snap.state === 'running' &&
        (snap.health === 'healthy' || snap.health === 'none');
      const ready = containerHealthy ? await this.checkSutReady() : false;

      if (ready) {
        consecutiveReady += 1;
        if (consecutiveReady >= 2) {
          return {
            mttrMs: Date.now() - opts.faultInjectedAtMs,
            oomKilled,
            exitCode,
            restartDelta,
          };
        }
      } else {
        consecutiveReady = 0;
      }

      await sleepWithAbort(450, opts.signal);
    }

    return { mttrMs: null, oomKilled, exitCode, restartDelta };
  }
}

async function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    throw new Error('Aborted');
  }
  await new Promise<void>((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new Error('Aborted'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}
