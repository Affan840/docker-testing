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
    const sigName = signal === 'SIGKILL' ? 'KILL' : 'TERM';

    // Signal the main process via exec (paired with `init: true` in Compose) so Docker
    // treats it as an unexpected process exit and triggers `restart: unless-stopped`.
    try {
      const exec = await container.exec({
        Cmd: [
          'sh',
          '-c',
          `for p in /proc/[0-9]*; do pid=\${p##*/}; [ "$pid" = "1" ] || [ "$pid" = "$$" ] && continue; comm=$(cat "$p/comm" 2>/dev/null); case "$comm" in node|mongod|redis-server) kill -s ${sigName} "$pid" && exit 0 ;; esac; done; exit 1`,
        ],
        AttachStdout: true,
        AttachStderr: true,
      });
      const stream = await exec.start({ hijack: false, stdin: false });
      await new Promise<void>((resolve) => {
        stream.on('end', resolve);
        stream.on('close', resolve);
        setTimeout(resolve, 2_000);
      });
      const inspectExec = await exec.inspect();
      if (inspectExec.ExitCode === 0) {
        logger.warn({ service, signal }, 'Injected in-container process kill signal');
        return;
      }
    } catch {
      // Fall back to Docker Engine kill API if container has no shell/proc.
    }

    await container.kill({ signal });
    logger.warn({ service, signal }, 'Injected container kill signal via Docker API');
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

  async watchServiceEvents(
    service: SutServiceName,
    handlers: {
      onOom: () => void;
      onDie: (exitCode: number) => void;
    },
  ): Promise<() => void> {
    try {
      const stream = (await this.docker.getEvents({
        filters: {
          type: ['container'],
          container: [service],
        },
      })) as NodeJS.ReadableStream & { destroy?: () => void };

      let buffer = '';
      const onData = (chunk: Buffer): void => {
        buffer += chunk.toString('utf8');
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const evt = JSON.parse(trimmed) as {
              Action?: string;
              Actor?: { Attributes?: Record<string, string> };
            };
            if (evt.Action === 'oom') {
              handlers.onOom();
            } else if (evt.Action === 'die') {
              const rawCode = evt.Actor?.Attributes?.['exitCode'];
              const parsed = rawCode !== undefined ? Number(rawCode) : 0;
              handlers.onDie(Number.isFinite(parsed) ? parsed : 0);
            }
          } catch {
            // Ignore malformed event lines.
          }
        }
      };

      stream.on('data', onData);
      stream.on('error', () => undefined);

      return () => {
        stream.removeListener('data', onData);
        stream.destroy?.();
      };
    } catch {
      return () => undefined;
    }
  }

  async reconcileStaleState(): Promise<void> {
    for (const service of SUT_SERVICES) {
      try {
        const container = await this.findContainer(service);
        const info = await container.inspect();
        if (info.State.Paused) {
          await container.unpause();
          logger.info({ service }, 'Startup reconciliation: unpaused stale container');
        } else if (info.State.Status === 'exited' || info.State.Status === 'dead') {
          await container.start();
          logger.info({ service }, 'Startup reconciliation: started exited container');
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
