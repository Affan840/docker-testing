import {
  RunScenarioRequestSchema,
  SCENARIO_DEFINITIONS,
  findScenarioById,
} from '@containerguard/shared';
import { Router } from 'express';
import type { ScenarioRunner } from '../runner/scenarioRunner.js';
import { AppError } from '../utils/appError.js';
import { sendOk } from '../utils/apiResponse.js';

export function createScenariosRouter(runner: ScenarioRunner): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    sendOk(res, {
      scenarios: SCENARIO_DEFINITIONS,
      activeRun: runner.getActiveRun(),
    });
  });

  router.post('/abort', async (_req, res, next) => {
    try {
      const aborted = await runner.abortActiveRun();
      sendOk(res, { aborted });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/run', async (req, res, next) => {
    try {
      const baseScenario = findScenarioById(String(req.params.id));
      if (!baseScenario) {
        throw new AppError(
          404,
          'SCENARIO_NOT_FOUND',
          `Scenario "${req.params.id}" does not exist`,
        );
      }

      const bodyParsed = RunScenarioRequestSchema.safeParse(req.body ?? {});
      if (!bodyParsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid scenario run overrides',
          bodyParsed.error.flatten(),
        );
      }

      if (runner.getActiveRun() !== null) {
        throw new AppError(
          409,
          'RUN_CONFLICT',
          'Another reliability run is already in progress',
        );
      }

      const overrides = bodyParsed.data;
      const scenario = {
        ...baseScenario,
        loadProfile: {
          ...baseScenario.loadProfile,
          targetRps: overrides.targetRps ?? baseScenario.loadProfile.targetRps,
          baselineSeconds:
            overrides.baselineSeconds ?? baseScenario.loadProfile.baselineSeconds,
        },
      };

      // Launch asynchronously so UI receives 202 immediately and streams 1Hz Socket.IO updates.
      const runPromise = runner.runScenario(scenario);
      void runPromise.catch(() => undefined);

      // Wait briefly so synchronous validation/preflight conflicts surface cleanly when possible.
      await new Promise((resolve) => setTimeout(resolve, 60));
      const active = runner.getActiveRun();
      sendOk(res, { started: true, activeRun: active }, 202);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
