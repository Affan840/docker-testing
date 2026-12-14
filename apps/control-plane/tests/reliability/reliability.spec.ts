import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  SCENARIO_DEFINITIONS,
  type ScenarioDefinition,
  type TestRun,
} from '@containerguard/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FaultInjector } from '../../src/chaos/faultInjector.js';
import { ToxiproxyClient } from '../../src/chaos/toxiproxyClient.js';
import { loadEnv } from '../../src/config/env.js';
import { DockerService } from '../../src/docker/dockerService.js';
import { formatRunMarkdownReport } from '../../src/runner/reportGenerator.js';
import { InMemoryTestRunRepository } from '../../src/runner/runRepository.js';
import { ScenarioRunner } from '../../src/runner/scenarioRunner.js';

const env = loadEnv();
const completedRuns: TestRun[] = [];

describe('ContainerGuard Docker Reliability Suite', () => {
  let runner: ScenarioRunner;

  beforeAll(async () => {
    const dockerService = new DockerService(env.DOCKER_HOST);
    const status = await dockerService.getStatus();

    if (!status.connected) {
      throw new Error(
        `Docker Engine is not reachable (${status.error ?? 'unknown error'}). Start Docker Desktop before running reliability tests.`,
      );
    }

    const runningServices = new Set(
      status.containers.filter((c) => c.state === 'running').map((c) => c.service),
    );
    const required = ['sut-api', 'sut-mongo', 'sut-redis', 'toxiproxy'] as const;
    const missing = required.filter((svc) => !runningServices.has(svc));
    if (missing.length > 0) {
      throw new Error(
        `Missing running SUT containers: ${missing.join(', ')}. Run "npm run sut:up" from the repository root first.`,
      );
    }

    const toxiproxy = new ToxiproxyClient(env.TOXIPROXY_URL);
    const faultInjector = new FaultInjector(dockerService, toxiproxy, env.SUT_API_URL);
    const repository = new InMemoryTestRunRepository();

    runner = new ScenarioRunner({
      dockerService,
      faultInjector,
      toxiproxy,
      repository,
      sutApiUrl: env.SUT_API_URL,
      sink: {
        onState: () => undefined,
        onTelemetry: () => undefined,
        onEvent: () => undefined,
      },
    });
  }, 30_000);

  afterAll(async () => {
    if (completedRuns.length === 0) return;

    const reportsDir = path.resolve(process.cwd(), '../../reports');
    await mkdir(reportsDir, { recursive: true });
    await writeFile(
      path.join(reportsDir, 'latest-reliability-report.json'),
      JSON.stringify(completedRuns, null, 2),
      'utf8',
    );

    const markdownBundle = completedRuns.map(formatRunMarkdownReport).join('\n---\n\n');
    await writeFile(
      path.join(reportsDir, 'latest-reliability-report.md'),
      markdownBundle,
      'utf8',
    );
  });

  it.each(SCENARIO_DEFINITIONS.map((s) => [s.id, s] as const))(
    'meets reliability SLAs for scenario: %s',
    async (_id: string, scenario: ScenarioDefinition) => {
      const run = await runner.runScenario(scenario);
      completedRuns.push(run);

      for (const check of run.slaChecks) {
        expect(check.passed, `${check.name} (${check.actual} vs ${check.expected})`).toBe(
          true,
        );
      }
      expect(run.status).toBe('PASSED');
    },
    120_000,
  );
});
