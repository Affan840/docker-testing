import { Router } from 'express';
import { z } from 'zod';
import { logger } from '../config/logger.js';
import type { HealthState } from './health.routes.js';

const CpuQuerySchema = z.object({
  durationMs: z.coerce.number().int().min(100).max(15_000).default(3_000),
});

const SlowQuerySchema = z.object({
  delayMs: z.coerce.number().int().min(50).max(10_000).default(1_500),
});

/**
 * Guarded chaos hooks mounted ONLY when ENABLE_CHAOS_HOOKS=true.
 * Used by the Control Plane to deterministically exercise cgroup OOM kills,
 * CPU saturation, healthcheck failures, and graceful SIGTERM request draining.
 */
export function createDebugRouter(state: HealthState): Router {
  const router = Router();
  const leakedBuffers: Buffer[] = [];

  router.post('/oom', (_req, res) => {
    logger.warn('Chaos hook triggered: deterministic OOM memory allocation');
    res.status(202).json({
      success: true,
      message: 'Memory allocation loop started to trigger cgroup OOM kill',
    });

    const interval = setInterval(() => {
      const chunk = Buffer.alloc(16 * 1024 * 1024, 0xaa);
      leakedBuffers.push(chunk);
    }, 50);
    interval.unref();
  });

  router.post('/cpu', (req, res) => {
    const parsed = CpuQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.flatten() });
      return;
    }

    const { durationMs } = parsed.data;
    logger.warn({ durationMs }, 'Chaos hook triggered: CPU stress');
    const deadline = Date.now() + durationMs;
    let acc = 0;
    while (Date.now() < deadline) {
      acc += Math.sqrt(Math.random() * 1000);
    }
    res.status(200).json({ success: true, durationMs, checksum: Math.round(acc) });
  });

  router.post('/hang', (_req, res) => {
    state.hangMode = true;
    logger.warn('Chaos hook triggered: hangMode enabled');
    res.status(200).json({ success: true, hangMode: true });
  });

  router.delete('/hang', (_req, res) => {
    state.hangMode = false;
    logger.info('Chaos hook cleared: hangMode disabled');
    res.status(200).json({ success: true, hangMode: false });
  });

  router.get('/slow', async (req, res) => {
    const parsed = SlowQuerySchema.safeParse(req.query);
    const delayMs = parsed.success ? parsed.data.delayMs : 1_500;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    res.status(200).json({ success: true, delayedMs: delayMs });
  });

  return router;
}
