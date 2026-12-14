import type {
  ContainerHealthStatus,
  ContainerLifecycleState,
  ContainerSnapshot,
  SutServiceName,
} from '@containerguard/shared';
import type Docker from 'dockerode';

const BYTES_PER_MB = 1024 * 1024;

export function calculateCpuPercent(stats: Docker.ContainerStats): number {
  const cpuDelta =
    stats.cpu_stats.cpu_usage.total_usage -
    (stats.precpu_stats.cpu_usage?.total_usage ?? 0);
  const systemDelta =
    (stats.cpu_stats.system_cpu_usage ?? 0) -
    (stats.precpu_stats.system_cpu_usage ?? 0);

  if (cpuDelta <= 0 || systemDelta <= 0) {
    return 0;
  }

  const onlineCpus =
    stats.cpu_stats.online_cpus ??
    stats.cpu_stats.cpu_usage.percpu_usage?.length ??
    1;

  const pct = (cpuDelta / systemDelta) * onlineCpus * 100;
  return Number(Math.max(0, pct).toFixed(2));
}

export function calculateMemoryStats(stats: Docker.ContainerStats): {
  memoryUsageMb: number;
  memoryLimitMb: number;
  memoryPercent: number;
} {
  const rawUsage = stats.memory_stats.usage ?? 0;
  const cacheBytes = stats.memory_stats.stats?.cache ?? 0;
  const effectiveUsage = Math.max(0, rawUsage - cacheBytes);
  const limit = stats.memory_stats.limit ?? 0;

  const memoryUsageMb = Number((effectiveUsage / BYTES_PER_MB).toFixed(2));
  const memoryLimitMb = Number((limit / BYTES_PER_MB).toFixed(2));
  const memoryPercent =
    limit > 0 ? Number(((effectiveUsage / limit) * 100).toFixed(2)) : 0;

  return { memoryUsageMb, memoryLimitMb, memoryPercent };
}

function normalizeState(status?: string): ContainerLifecycleState {
  switch (status) {
    case 'created':
    case 'running':
    case 'paused':
    case 'restarting':
    case 'removing':
    case 'exited':
    case 'dead':
      return status;
    default:
      return 'unknown';
  }
}

function normalizeHealth(status?: string): ContainerHealthStatus {
  switch (status) {
    case 'healthy':
    case 'unhealthy':
    case 'starting':
      return status;
    default:
      return 'none';
  }
}

export function buildContainerSnapshot(
  service: SutServiceName,
  inspect: Docker.ContainerInspectInfo,
  stats: Docker.ContainerStats | null,
): ContainerSnapshot {
  const mem = stats
    ? calculateMemoryStats(stats)
    : { memoryUsageMb: 0, memoryLimitMb: 0, memoryPercent: 0 };

  return {
    id: inspect.Id.slice(0, 12),
    name: inspect.Name.replace(/^\//, ''),
    service,
    image: inspect.Config.Image,
    state: normalizeState(inspect.State.Status),
    health: normalizeHealth(inspect.State.Health?.Status),
    restartCount: inspect.RestartCount ?? 0,
    oomKilled: Boolean(inspect.State.OOMKilled),
    exitCode: inspect.State.ExitCode ?? 0,
    cpuPercent: stats ? calculateCpuPercent(stats) : 0,
    memoryUsageMb: mem.memoryUsageMb,
    memoryLimitMb: mem.memoryLimitMb,
    memoryPercent: mem.memoryPercent,
    startedAt: inspect.State.StartedAt || null,
    timestamp: new Date().toISOString(),
  };
}
