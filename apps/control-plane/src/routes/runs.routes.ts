import { Router } from 'express';
import { formatRunMarkdownReport } from '../runner/reportGenerator.js';
import type { TestRunRepository } from '../runner/runRepository.js';
import type { ScenarioRunner } from '../runner/scenarioRunner.js';
import { AppError } from '../utils/appError.js';
import { sendOk } from '../utils/apiResponse.js';

export function createRunsRouter(
  repository: TestRunRepository,
  runner: ScenarioRunner,
): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const limit = Math.min(100, Math.max(1, Number(req.query['limit']) || 30));
      const runs = await repository.list(limit);
      sendOk(res, { runs, activeRun: runner.getActiveRun() });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const active = runner.getActiveRun();
      if (active && active.id === id) {
        sendOk(res, active);
        return;
      }

      const run = await repository.findById(id);
      if (!run) {
        throw new AppError(404, 'RUN_NOT_FOUND', `Test run "${id}" not found`);
      }
      sendOk(res, run);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/report', async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const format = String(req.query['format'] ?? 'markdown').toLowerCase();
      const run = await repository.findById(id);
      if (!run) {
        throw new AppError(404, 'RUN_NOT_FOUND', `Test run "${id}" not found`);
      }

      if (format === 'json') {
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${run.id}.json"`,
        );
        res.status(200).json(run);
        return;
      }

      const markdown = formatRunMarkdownReport(run);
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${run.id}.md"`,
      );
      res.status(200).send(markdown);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
