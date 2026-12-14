import type { FaultConfig, FaultType, SutServiceName } from '@containerguard/shared';
import type { DockerService } from '../docker/dockerService.js';
import { AppError } from '../utils/appError.js';
import type { ToxiproxyClient } from './toxiproxyClient.js';

export interface ActiveFaultHandle {
  revert: () => Promise<void>;
}

export class FaultInjector {
  private readonly dockerService: DockerService;
  private readonly toxiproxy: ToxiproxyClient;
  private readonly sutApiUrl: string;

  constructor(
    dockerService: DockerService,
    toxiproxy: ToxiproxyClient,
    sutApiUrl: string,
  ) {
    this.dockerService = dockerService;
    this.toxiproxy = toxiproxy;
    this.sutApiUrl = sutApiUrl.replace(/\/+$/, '');
  }

  async inject(
    faultType: FaultType,
    targetService: SutServiceName,
    config: FaultConfig,
  ): Promise<ActiveFaultHandle> {
    switch (faultType) {
      case 'CONTAINER_KILL_SIGKILL':
        await this.dockerService.killContainer(targetService, 'SIGKILL');
        return { revert: async () => undefined };

      case 'CONTAINER_KILL_SIGTERM':
        await this.dockerService.killContainer(targetService, 'SIGTERM');
        return { revert: async () => undefined };

      case 'CONTAINER_PAUSE':
        await this.dockerService.pauseContainer(targetService);
        return {
          revert: async () => {
            await this.dockerService.unpauseContainer(targetService);
          },
        };

      case 'RESOURCE_OOM':
        await this.triggerChaosHook('/debug/oom', 'POST');
        return { revert: async () => undefined };

      case 'RESOURCE_CPU_STRESS': {
        const durationMs = config.durationMs ?? 5_000;
        await this.triggerChaosHook(`/debug/cpu?durationMs=${durationMs}`, 'POST');
        return { revert: async () => undefined };
      }

      case 'APP_HANG':
        await this.triggerChaosHook('/debug/hang', 'POST');
        return {
          revert: async () => {
            await this.triggerChaosHook('/debug/hang', 'DELETE').catch(() => undefined);
          },
        };

      case 'NETWORK_LATENCY': {
        const proxyName = config.proxyName ?? 'mongo';
        const latencyMs = config.latencyMs ?? 1_500;
        const jitterMs = config.jitterMs ?? 300;
        await this.toxiproxy.addLatencyToxic(proxyName, latencyMs, jitterMs);
        return {
          revert: async () => {
            await this.toxiproxy.removeToxic(proxyName, 'cg_latency');
          },
        };
      }

      case 'NETWORK_DROP': {
        const proxyName = config.proxyName ?? 'mongo';
        await this.toxiproxy.addTimeoutToxic(proxyName, 0);
        return {
          revert: async () => {
            await this.toxiproxy.removeToxic(proxyName, 'cg_timeout');
          },
        };
      }
    }
  }

  private async triggerChaosHook(path: string, method: 'POST' | 'DELETE'): Promise<void> {
    const res = await fetch(`${this.sutApiUrl}${path}`, { method });
    if (!res.ok) {
      throw new AppError(
        502,
        'FAULT_INJECTION_FAILED',
        `SUT chaos hook ${method} ${path} failed with HTTP ${res.status}`,
      );
    }
  }
}
