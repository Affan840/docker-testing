import { SutServiceNameSchema } from '@containerguard/shared';
import { Router } from 'express';
import type { ToxiproxyClient } from '../chaos/toxiproxyClient.js';
import type { DockerService } from '../docker/dockerService.js';
import { AppError } from '../utils/appError.js';
import { sendOk } from '../utils/apiResponse.js';

export function createContainersRouter(
  dockerService: DockerService,
  toxiproxy: ToxiproxyClient,
): Router {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const status = await dockerService.getStatus();
      sendOk(res, status);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:service/recover', async (req, res, next) => {
    try {
      const parsed = SutServiceNameSchema.safeParse(req.params.service);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          `Unknown SUT service "${req.params.service}"`,
        );
      }

      await dockerService.unpauseContainer(parsed.data).catch(() => undefined);
      await dockerService.restartContainer(parsed.data);
      await toxiproxy.resetAll();

      const snapshot = await dockerService.getContainerSnapshot(parsed.data);
      sendOk(res, snapshot);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
