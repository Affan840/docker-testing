import type Docker from 'dockerode';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createControlPlaneApp } from '../../src/app.js';
import { FaultInjector } from '../../src/chaos/faultInjector.js';
import { ToxiproxyClient } from '../../src/chaos/toxiproxyClient.js';
import type { DockerService } from '../../src/docker/dockerService.js';
import {
  calculateCpuPercent,
  calculateMemoryStats,
} from '../../src/docker/statsCalculator.js';
import { InMemoryTestRunRepository } from '../../src/runner/runRepository.js';
import { ScenarioRunner } from '../../src/runner/scenarioRunner.js';

describe('statsCalculator & control-plane routes', () => {
  it('calculates normalized Docker CPU and memory percentages', () => {
    const fakeStats = {
      cpu_stats: {
        cpu_usage: { total_usage: 2_000_000_000, percpu_usage: [1, 1] },
        system_cpu_usage: 20_000_000_000,
        online_cpus: 2,
      },
      precpu_stats: {
        cpu_usage: { total_usage: 1_000_000_000 },
        system_cpu_usage: 10_000_000_000,
      },
      memory_stats: {
        usage: 128 * 1024 * 1024,
        limit: 256 * 1024 * 1024,
        stats: { cache: 0 },
      },
    } as unknown as Docker.ContainerStats;

    expect(calculateCpuPercent(fakeStats)).toBe(20);
    const mem = calculateMemoryStats(fakeStats);
    expect(mem.memoryUsageMb).toBe(128);
    expect(mem.memoryLimitMb).toBe(256);
    expect(mem.memoryPercent).toBe(50);
  });

  it('serves /api/health, /api/scenarios, and 404 on unknown run', async () => {
    const mockDocker = {
      getStatus: async () => ({
        connected: false,
        engineVersion: null,
        error: 'Docker offline in unit test',
        containers: [],
        checkedAt: new Date().toISOString(),
      }),
    } as unknown as DockerService;

    const toxiproxy = new ToxiproxyClient('http://localhost:8474');
    const repository = new InMemoryTestRunRepository();
    const runner = new ScenarioRunner({
      dockerService: mockDocker,
      faultInjector: new FaultInjector(mockDocker, toxiproxy, 'http://localhost:4200'),
      toxiproxy,
      repository,
      sutApiUrl: 'http://localhost:4200',
      sink: {
        onState: () => undefined,
        onTelemetry: () => undefined,
        onEvent: () => undefined,
      },
    });

    const app = createControlPlaneApp({
      corsOrigin: 'http://localhost:3000',
      dockerService: mockDocker,
      toxiproxy,
      repository,
      runner,
      storageMode: 'memory',
    });

    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.data.storage).toBe('memory');

    const scenarios = await request(app).get('/api/scenarios');
    expect(scenarios.status).toBe(200);
    expect(scenarios.body.data.scenarios.length).toBe(6);

    const missingRun = await request(app).get('/api/runs/does-not-exist');
    expect(missingRun.status).toBe(404);
    expect(missingRun.body.error.code).toBe('RUN_NOT_FOUND');
  });
});
