import { Router } from 'express';
import type { CacheService } from '../services/cacheService.js';
import type { InFlightTracker } from '../middleware/inFlightTracker.js';

export interface HealthState {
  hangMode: boolean;
}

export interface HealthRouteDeps {
  state: HealthState;
  cacheService: CacheService;
  tracker: InFlightTracker;
  checkMongoReady: () => Promise<boolean>;
}

export function createHealthRouter(deps: HealthRouteDeps): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    if (deps.state.hangMode || deps.tracker.isShuttingDown()) {
      res.status(503).json({
        status: 'unhealthy',
        hangMode: deps.state.hangMode,
        shuttingDown: deps.tracker.isShuttingDown(),
      });
      return;
    }

    res.status(200).json({
      status: 'ok',
      uptimeSec: Math.floor(process.uptime()),
      activeRequests: deps.tracker.getActiveCount(),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/ready', async (_req, res) => {
    if (deps.state.hangMode || deps.tracker.isShuttingDown()) {
      res.status(503).json({ status: 'not_ready', reason: 'hang_or_shutdown' });
      return;
    }

    const [mongoReady, redisReady] = await Promise.all([
      deps.checkMongoReady(),
      deps.cacheService.isHealthy(),
    ]);

    if (!mongoReady) {
      res.status(503).json({
        status: 'not_ready',
        mongo: 'disconnected',
        redis: redisReady ? 'connected' : 'degraded',
      });
      return;
    }

    res.status(200).json({
      status: 'ready',
      mongo: 'connected',
      redis: redisReady ? 'connected' : 'degraded',
    });
  });

  return router;
}
