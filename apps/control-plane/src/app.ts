import cors from 'cors';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { ToxiproxyClient } from './chaos/toxiproxyClient.js';
import { logger } from './config/logger.js';
import type { DockerService } from './docker/dockerService.js';
import { createContainersRouter } from './routes/containers.routes.js';
import { createRunsRouter } from './routes/runs.routes.js';
import { createScenariosRouter } from './routes/scenarios.routes.js';
import type { TestRunRepository } from './runner/runRepository.js';
import type { ScenarioRunner } from './runner/scenarioRunner.js';
import { AppError } from './utils/appError.js';
import { sendFail, sendOk } from './utils/apiResponse.js';

export interface ControlPlaneAppDeps {
  corsOrigin: string;
  dockerService: DockerService;
  toxiproxy: ToxiproxyClient;
  repository: TestRunRepository;
  runner: ScenarioRunner;
  storageMode: 'mongodb' | 'memory';
}

export function createControlPlaneApp(deps: ControlPlaneAppDeps): Express {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: deps.corsOrigin, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(
    rateLimit({
      windowMs: 60_000,
      max: 240,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );
  app.use(
    pinoHttp({
      logger,
      autoLogging: process.env['NODE_ENV'] !== 'test',
    }),
  );

  app.get('/api/health', (_req, res) => {
    sendOk(res, {
      status: 'ok',
      service: 'control-plane',
      storage: deps.storageMode,
      activeRunId: deps.runner.getActiveRun()?.id ?? null,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/containers', createContainersRouter(deps.dockerService, deps.toxiproxy));
  app.use('/api/scenarios', createScenariosRouter(deps.runner));
  app.use('/api/runs', createRunsRouter(deps.repository, deps.runner));

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      sendFail(res, err.statusCode, err.code, err.message, err.details);
      return;
    }
    logger.error({ err: err.message }, 'Unhandled control-plane error');
    sendFail(res, 500, 'INTERNAL_ERROR', err.message || 'Internal server error');
  });

  return app;
}
