import 'dotenv/config';
import { createServer } from 'node:http';
import mongoose from 'mongoose';
import { createControlPlaneApp } from './app.js';
import { FaultInjector } from './chaos/faultInjector.js';
import { ToxiproxyClient } from './chaos/toxiproxyClient.js';
import { loadEnv } from './config/env.js';
import { logger } from './config/logger.js';
import { DockerService } from './docker/dockerService.js';
import {
  InMemoryTestRunRepository,
  MongoTestRunRepository,
  type TestRunRepository,
} from './runner/runRepository.js';
import { ScenarioRunner } from './runner/scenarioRunner.js';
import { createTelemetrySocket } from './sockets/telemetrySocket.js';

const env = loadEnv();

async function connectStorage(): Promise<{
  repository: TestRunRepository;
  storageMode: 'mongodb' | 'memory';
}> {
  try {
    await mongoose.connect(env.CONTROL_PLANE_MONGO_URI, {
      serverSelectionTimeoutMS: 2500,
    });
    logger.info('Connected to Control Plane MongoDB');
    return { repository: new MongoTestRunRepository(), storageMode: 'mongodb' };
  } catch (err) {
    logger.warn(
      { err: (err as Error).message },
      'Control Plane MongoDB unavailable; using in-memory run repository',
    );
    return { repository: new InMemoryTestRunRepository(), storageMode: 'memory' };
  }
}

async function bootstrap(): Promise<void> {
  const { repository, storageMode } = await connectStorage();

  const dockerService = new DockerService(env.DOCKER_HOST);
  const toxiproxy = new ToxiproxyClient(env.TOXIPROXY_URL);
  const faultInjector = new FaultInjector(dockerService, toxiproxy, env.SUT_API_URL);

  await dockerService.reconcileStaleState();
  await toxiproxy.resetAll();

  const httpServer = createServer();
  const socketLayer = createTelemetrySocket(
    httpServer,
    env.CORS_ORIGIN,
    dockerService,
  );

  const runner = new ScenarioRunner({
    dockerService,
    faultInjector,
    toxiproxy,
    repository,
    sutApiUrl: env.SUT_API_URL,
    sink: socketLayer.sink,
  });

  const app = createControlPlaneApp({
    corsOrigin: env.CORS_ORIGIN,
    dockerService,
    toxiproxy,
    repository,
    runner,
    storageMode,
  });

  httpServer.on('request', app);

  httpServer.listen(env.CONTROL_PLANE_PORT, () => {
    logger.info(
      { port: env.CONTROL_PLANE_PORT, storageMode },
      'ContainerGuard control-plane listening',
    );
  });

  const shutdown = async (): Promise<void> => {
    logger.info('Shutting down control-plane');
    await runner.abortActiveRun();
    socketLayer.close();
    httpServer.close();
    await mongoose.disconnect().catch(() => undefined);
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
}

bootstrap().catch((err) => {
  logger.error({ err: (err as Error).message }, 'Failed to start control-plane');
  process.exit(1);
});
