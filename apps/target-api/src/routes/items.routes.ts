import { Router } from 'express';
import { z } from 'zod';
import type { CacheService } from '../services/cacheService.js';

export interface ItemRecord {
  key: string;
  name: string;
  value: unknown;
  sentinel: boolean;
}

export interface ItemRepository {
  listRecent(limit: number): Promise<ItemRecord[]>;
  findByKey(key: string): Promise<ItemRecord | null>;
  upsert(item: ItemRecord): Promise<ItemRecord>;
}

const CreateItemSchema = z.object({
  key: z.string().min(1).max(120),
  name: z.string().min(1).max(200),
  value: z.unknown(),
  sentinel: z.boolean().optional().default(false),
});

const LIST_CACHE_KEY = 'sut:items:recent';

export function createItemsRouter(repo: ItemRepository, cache: CacheService): Router {
  const router = Router();

  router.get('/items', async (_req, res, next) => {
    try {
      const cached = await cache.getSafe(LIST_CACHE_KEY);
      if (cached.hit && cached.value) {
        res.setHeader('X-Cache', 'HIT');
        res.status(200).json({
          success: true,
          source: 'redis',
          data: JSON.parse(cached.value) as ItemRecord[],
        });
        return;
      }

      const items = await repo.listRecent(25);
      if (!cached.fallback) {
        await cache.setSafe(LIST_CACHE_KEY, JSON.stringify(items), 15);
      }

      res.setHeader('X-Cache', cached.fallback ? 'FALLBACK' : 'MISS');
      res.status(200).json({
        success: true,
        source: cached.fallback ? 'mongodb-fallback' : 'mongodb',
        data: items,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/items/:key', async (req, res, next) => {
    try {
      const itemKey = String(req.params.key);
      const item = await repo.findByKey(itemKey);
      if (!item) {
        res.status(404).json({
          success: false,
          error: { message: `Item ${itemKey} not found` },
        });
        return;
      }
      res.status(200).json({ success: true, data: item });
    } catch (err) {
      next(err);
    }
  });

  router.post('/items', async (req, res, next) => {
    try {
      const parsed = CreateItemSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: { message: 'Invalid item payload', details: parsed.error.flatten() },
        });
        return;
      }

      const saved = await repo.upsert({
        key: parsed.data.key,
        name: parsed.data.name,
        value: parsed.data.value ?? null,
        sentinel: parsed.data.sentinel,
      });
      await cache.delSafe(LIST_CACHE_KEY);

      res.status(201).json({ success: true, data: saved });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
