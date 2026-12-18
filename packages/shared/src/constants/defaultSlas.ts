import type { ScenarioDefinition } from '../schemas/scenario.schema.js';

export const DEFAULT_LOAD_PROFILE = {
  targetRps: 25,
  concurrency: 10,
  baselineSeconds: 8,
  recoveryTimeoutSeconds: 45,
  cooldownSeconds: 8,
  endpointPath: '/api/items',
} as const;

/**
 * Canonical catalog of ContainerGuard reliability scenarios.
 * Single source of truth consumed by the Control Plane runner, Vitest suite, and Next.js Chaos Lab.
 */
export const SCENARIO_DEFINITIONS: readonly ScenarioDefinition[] = [
  {
    id: 'crash-recovery-sigkill',
    title: 'Crash Recovery (SIGKILL)',
    category: 'CRASH_RECOVERY',
    description:
      'Terminates the sut-api container abruptly with SIGKILL while serving continuous HTTP traffic.',
    hypothesis:
      'Docker restart policy (unless-stopped) restarts sut-api and /ready passes within 12 seconds.',
    expectedBehavior:
      'Container exits with code 137, restarts automatically, and resumes HTTP 200 responses within SLA.',
    targetService: 'sut-api',
    faultType: 'CONTAINER_KILL_SIGKILL',
    faultConfig: {},
    loadProfile: { ...DEFAULT_LOAD_PROFILE },
    slaThresholds: {
      maxMttrMs: 12_000,
      minAvailabilityPct: 50,
      maxP95LatencyMs: 2_000,
    },
  },
  {
    id: 'graceful-shutdown-sigterm',
    title: 'Graceful Shutdown (SIGTERM)',
    category: 'CRASH_RECOVERY',
    description:
      'Sends SIGTERM to sut-api under active load to verify in-flight request draining before exit.',
    hypothesis:
      'Active HTTP requests finish cleanly before the Node.js process closes connections and restarts.',
    expectedBehavior:
      'Zero in-flight connections are abruptly reset during shutdown, and container recovers cleanly.',
    targetService: 'sut-api',
    faultType: 'CONTAINER_KILL_SIGTERM',
    faultConfig: { verifyInFlightDrain: true },
    loadProfile: { ...DEFAULT_LOAD_PROFILE },
    slaThresholds: {
      maxMttrMs: 16_000,
      minAvailabilityPct: 55,
      maxP95LatencyMs: 2_000,
      maxDroppedInFlight: 0,
    },
  },
  {
    id: 'oom-memory-isolation',
    title: 'OOM Killer & Memory Isolation',
    category: 'RESOURCE_ISOLATION',
    description:
      'Triggers rapid memory allocation inside sut-api to breach its 256 MB cgroup memory limit.',
    hypothesis:
      'Linux cgroup OOM killer terminates only sut-api (OOMKilled=true, ExitCode=137) without affecting MongoDB or Redis.',
    expectedBehavior:
      'Docker records OOMKilled=true, restarts sut-api automatically, and sibling containers remain healthy.',
    targetService: 'sut-api',
    faultType: 'RESOURCE_OOM',
    faultConfig: {},
    loadProfile: { ...DEFAULT_LOAD_PROFILE, recoveryTimeoutSeconds: 50 },
    slaThresholds: {
      maxMttrMs: 15_000,
      minAvailabilityPct: 45,
      maxP95LatencyMs: 2_500,
      expectOomKilled: true,
    },
  },
  {
    id: 'cache-dependency-outage',
    title: 'Cache Outage Graceful Degradation',
    category: 'DEPENDENCY_DEGRADATION',
    description:
      'Pauses the sut-redis container for 10 seconds while sut-api serves read/write traffic.',
    hypothesis:
      'sut-api detects Redis timeout within 300ms and falls back transparently to MongoDB with zero 5xx errors.',
    expectedBehavior:
      '100% HTTP availability is maintained during Redis outage, with only a modest latency increase.',
    targetService: 'sut-redis',
    faultType: 'CONTAINER_PAUSE',
    faultConfig: { durationMs: 10_000 },
    loadProfile: { ...DEFAULT_LOAD_PROFILE },
    slaThresholds: {
      maxMttrMs: 22_000,
      minAvailabilityPct: 99,
      maxP95LatencyMs: 1_500,
    },
  },
  {
    id: 'db-network-latency',
    title: 'Database Network Latency Injection',
    category: 'NETWORK_RESILIENCE',
    description:
      'Injects 1500ms (±300ms jitter) TCP latency between sut-api and sut-mongo via Toxiproxy for 10 seconds.',
    hypothesis:
      'sut-api remains responsive within configured timeouts and recovers baseline latency once latency clears.',
    expectedBehavior:
      'No container crash or connection pool deadlock; p95 latency returns to baseline during cooldown.',
    targetService: 'sut-mongo',
    faultType: 'NETWORK_LATENCY',
    faultConfig: {
      durationMs: 10_000,
      latencyMs: 1_500,
      jitterMs: 300,
      proxyName: 'mongo',
    },
    loadProfile: { ...DEFAULT_LOAD_PROFILE, targetRps: 15, concurrency: 8 },
    slaThresholds: {
      maxMttrMs: 15_000,
      minAvailabilityPct: 80,
      maxP95LatencyMs: 4_000,
    },
  },
  {
    id: 'db-crash-data-durability',
    title: 'Database Crash & Data Durability',
    category: 'DATA_DURABILITY',
    description:
      'Writes sentinel records to sut-mongo, kills sut-mongo with SIGKILL, waits for recovery, and verifies records.',
    hypothesis:
      'Named Docker volume preserves 100% of committed MongoDB documents across an abrupt SIGKILL.',
    expectedBehavior:
      'sut-mongo restarts cleanly, passes healthcheck, and all sentinel items remain readable via sut-api.',
    targetService: 'sut-mongo',
    faultType: 'CONTAINER_KILL_SIGKILL',
    faultConfig: { verifyDataDurability: true },
    loadProfile: { ...DEFAULT_LOAD_PROFILE, targetRps: 10, concurrency: 5 },
    slaThresholds: {
      maxMttrMs: 20_000,
      minAvailabilityPct: 30,
      maxP95LatencyMs: 3_000,
      minDataDurabilityPct: 100,
    },
  },
] as const;

export function findScenarioById(id: string): ScenarioDefinition | undefined {
  return SCENARIO_DEFINITIONS.find((scenario) => scenario.id === id);
}
