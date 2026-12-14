import type { Server as HttpServer } from 'node:http';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from '@containerguard/shared';
import { Server } from 'socket.io';
import type { DockerService } from '../docker/dockerService.js';
import type { RunnerEventsSink } from '../runner/scenarioRunner.js';

export function createTelemetrySocket(
  httpServer: HttpServer,
  corsOrigin: string,
  dockerService: DockerService,
): {
  io: Server<ClientToServerEvents, ServerToClientEvents>;
  sink: RunnerEventsSink;
  close: () => void;
} {
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: { origin: corsOrigin, credentials: true },
  });

  let pollTimer: NodeJS.Timeout | null = null;

  const startPollingIfNeeded = (): void => {
    if (pollTimer || io.engine.clientsCount === 0) return;
    pollTimer = setInterval(() => {
      if (io.engine.clientsCount === 0) {
        if (pollTimer) {
          clearInterval(pollTimer);
          pollTimer = null;
        }
        return;
      }
      void dockerService
        .getStatus()
        .then((status) => io.emit('containers:status', status))
        .catch(() => undefined);
    }, 1_500);
  };

  io.on('connection', (socket) => {
    startPollingIfNeeded();
    void dockerService
      .getStatus()
      .then((status) => socket.emit('containers:status', status))
      .catch(() => undefined);

    socket.on('telemetry:subscribe', () => {
      void dockerService
        .getStatus()
        .then((status) => socket.emit('containers:status', status))
        .catch(() => undefined);
    });
  });

  const sink: RunnerEventsSink = {
    onState: (payload) => io.emit('run:state', payload),
    onTelemetry: (runId, point) => io.emit('run:telemetry', { runId, point }),
    onEvent: (runId, event) => io.emit('run:event', { runId, event }),
  };

  return {
    io,
    sink,
    close: () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      io.close();
    },
  };
}
