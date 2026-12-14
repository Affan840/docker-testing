import cors from 'cors';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { logger } from './config/logger.js';
import { InFlightTracker } from './middleware/inFlightTracker.js';
import { createDebugRouter } from './routes/debug.routes.js';
import { createHealthRouter, type HealthState } from './routes/health.routes.js';
import { createItemsRouter, type ItemRepository } from './routes/items.routes.js';
import type { CacheService } from './services/cacheService.js';

export interface AppDependencies {
  enableChaosHooks: boolean;
  cacheService: CacheService;
  itemRepo: ItemRepository;
  checkMongoReady: () => Promise<boolean>;
  tracker?: InFlightTracker;
}

export function createTargetApp(deps: AppDependencies): {
  app: Express;
  tracker: InFlightTracker;
  healthState: HealthState;
} {
  const app = express();
  const tracker = deps.tracker ?? new InFlightTracker();
  const healthState: HealthState = { hangMode: false };

  app.use(helmet());
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));
  app.use(
    pinoHttp({
      logger,
      autoLogging: process.env['NODE_ENV'] !== 'test',
    }),
  );
  app.use(tracker.middleware);

  app.use(
    '/',
    createHealthRouter({
      state: healthState,
      cacheService: deps.cacheService,
      tracker,
      checkMongoReady: deps.checkMongoReady,
    }),
  );
  app.use('/api', createItemsRouter(deps.itemRepo, deps.cacheService));

  if (deps.enableChaosHooks) {
    app.use('/debug', createDebugRouter(healthState));
  }

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    logger.error({ err: err.message }, 'Unhandled request error');
    res.status(500).json({
      success: false,
      error: { message: err.message || 'Internal server error' },
    });
  });

  return { app, tracker, healthState };
}
