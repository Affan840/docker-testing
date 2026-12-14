import {
  SutServiceNameSchema,
  type ContainerSnapshot,
  type DockerStatus,
  type SutServiceName,
} from '@containerguard/shared';
import Docker from 'dockerode';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/appError.js';
import { buildContainerSnapshot } from './statsCalculator.js';

const SUT_SERVICES: readonly SutServiceName[] = SutServiceNameSchema.options;

function resolveDockerOptions(dockerHost?: string): Docker.DockerOptions {
  if (dockerHost) {
    if (dockerHost.startsWith('npipe://')) {
      return { socketPath: dockerHost.replace('npipe://', '') };
    }
    if (dockerHost.startsWith('unix://')) {
      return { socketPath: dockerHost.replace('unix://', '') };
    }
    const url = new URL(dockerHost);
    return {
      host: url.hostname,
      port: Number(url.port) || 2375,
    };
  }

  return process.platform === 'win32'
    ? { socketPath: '//./pipe/docker_engine' }
    : { socketPath: '/var/run/docker.sock' };
}

export class DockerService {
  private readonly docker: Docker;

  constructor(dockerHost?: string) {
    this.docker = new Docker(resolveDockerOptions(dockerHost));
  }

  async getStatus(): Promise<DockerStatus> {
    const checkedAt = new Date().toISOString();
    try {
      const versionInfo = await this.docker.version();
      const containers = await this.listSutContainers();
      return {
        connected: true,
        engineVersion: versionInfo.Version ?? null,
        error: null,
        containers,
        checkedAt,
      };
    } catch (err) {
      return {
        connected: false,
        engineVersion: null,
        error: (err as Error).message || 'Unable to connect to Docker Engine',
        containers: [],
        checkedAt,
      };
    }
  }

  async listSutContainers(): Promise<ContainerSnapshot[]> {
    const results = await Promise.all(
      SUT_SERVICES.map(async (service) => {
        try {
          return await this.getContainerSnapshot(service);
        } catch {
          return null;
        }
      }),
    );

    return results.filter((snap): snap is ContainerSnapshot => snap !== null);
  }

  async getContainerSnapshot(service: SutServiceName): Promise<ContainerSnapshot> {
    const container = await this.findContainer(service);
    const inspect = await container.inspect();

    let stats: Docker.ContainerStats | null = null;
    if (inspect.State.Running && !inspect.State.Paused) {
      try {
        stats = (await container.stats({ stream: false })) as Docker.ContainerStats;
      } catch {
        stats = null;
      }
    }

    return buildContainerSnapshot(service, inspect, stats);
  }

  async inspectService(service: SutServiceName): Promise<Docker.ContainerInspectInfo> {
    const container = await this.findContainer(service);
    return container.inspect();
  }

  async killContainer(
    service: SutServiceName,
    signal: 'SIGKILL' | 'SIGTERM' = 'SIGKILL',
  ): Promise<void> {
    const container = await this.findContainer(service);
    await container.kill({ signal });
    logger.warn({ service, signal }, 'Injected container kill signal');
  }

  async pauseContainer(service: SutServiceName): Promise<void> {
    const container = await this.findContainer(service);
    const info = await container.inspect();
    if (!info.State.Paused) {
      await container.pause();
      logger.warn({ service }, 'Paused container');
    }
  }

  async unpauseContainer(service: SutServiceName): Promise<void> {
    const container = await this.findContainer(service);
    const info = await container.inspect();
    if (info.State.Paused) {
      await container.unpause();
      logger.info({ service }, 'Unpaused container');
    }
  }

  async restartContainer(service: SutServiceName): Promise<void> {
    const container = await this.findContainer(service);
    await container.restart();
    logger.info({ service }, 'Restarted container');
  }

  async reconcileStaleState(): Promise<void> {
    for (const service of SUT_SERVICES) {
      try {
        const container = await this.findContainer(service);
        const info = await container.inspect();
        if (info.State.Paused) {
          await container.unpause();
          logger.info({ service }, 'Startup reconciliation: unpaused stale container');
        }
      } catch {
        // Ignore if Docker is offline or container is not created yet.
      }
    }
  }

  private async findContainer(service: SutServiceName): Promise<Docker.Container> {
    let containers: Docker.ContainerInfo[];
    try {
      containers = await this.docker.listContainers({
        all: true,
        filters: { name: [service] },
      });
    } catch (err) {
      throw new AppError(
        503,
        'DOCKER_UNAVAILABLE',
        `Docker Engine unavailable: ${(err as Error).message}`,
      );
    }

    const match = containers.find((c) =>
      c.Names.some((n) => n === `/${service}` || n.endsWith(`/${service}`)),
    );

    if (!match) {
      throw new AppError(
        404,
        'CONTAINER_NOT_FOUND',
        `SUT container "${service}" not found. Start the SUT stack with "npm run sut:up".`,
      );
    }

    return this.docker.getContainer(match.Id);
  }
}
