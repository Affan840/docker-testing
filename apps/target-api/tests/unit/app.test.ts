import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createTargetApp } from '../../src/app.js';
import type { ItemRecord, ItemRepository } from '../../src/routes/items.routes.js';
import { CacheService, type CacheClient } from '../../src/services/cacheService.js';

function createMemoryRepo(initial: ItemRecord[] = []): ItemRepository {
  const store = new Map<string, ItemRecord>(initial.map((i) => [i.key, i]));
  return {
    async listRecent(limit: number) {
      return Array.from(store.values()).slice(0, limit);
    },
    async findByKey(key: string) {
      return store.get(key) ?? null;
    },
    async upsert(item: ItemRecord) {
      store.set(item.key, item);
      return item;
    },
  };
}

function createFailingCache(): CacheService {
  const brokenClient: CacheClient = {
    get: async () => {
      throw new Error('Redis paused');
    },
    set: async () => {
      throw new Error('Redis paused');
    },
    del: async () => {
      throw new Error('Redis paused');
    },
    ping: async () => {
      throw new Error('Redis paused');
    },
    quit: async () => 'OK',
  };
  return new CacheService(brokenClient, 100);
}

function createWorkingCache(): CacheService {
  const mem = new Map<string, string>();
  const okClient: CacheClient = {
    get: async (key) => mem.get(key) ?? null,
    set: async (key, value) => {
      mem.set(key, value);
      return 'OK';
    },
    del: async (key) => {
      mem.delete(key);
      return 1;
    },
    ping: async () => 'PONG',
    quit: async () => 'OK',
  };
  return new CacheService(okClient, 100);
}

describe('target-api application', () => {
  it('returns /health 200 and /ready 200 when Mongo is connected', async () => {
    const { app } = createTargetApp({
      enableChaosHooks: false,
      cacheService: createWorkingCache(),
      itemRepo: createMemoryRepo(),
      checkMongoReady: async () => true,
    });

    const healthRes = await request(app).get('/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.status).toBe('ok');

    const readyRes = await request(app).get('/ready');
    expect(readyRes.status).toBe(200);
    expect(readyRes.body.mongo).toBe('connected');
    expect(readyRes.body.redis).toBe('connected');
  });

  it('degrades gracefully to MongoDB when Redis is down', async () => {
    const { app } = createTargetApp({
      enableChaosHooks: false,
      cacheService: createFailingCache(),
      itemRepo: createMemoryRepo([
        { key: 'k1', name: 'Sample', value: { count: 1 }, sentinel: false },
      ]),
      checkMongoReady: async () => true,
    });

    const readyRes = await request(app).get('/ready');
    expect(readyRes.status).toBe(200);
    expect(readyRes.body.redis).toBe('degraded');

    const itemsRes = await request(app).get('/api/items');
    expect(itemsRes.status).toBe(200);
    expect(itemsRes.headers['x-cache']).toBe('FALLBACK');
    expect(itemsRes.body.source).toBe('mongodb-fallback');
    expect(itemsRes.body.data).toHaveLength(1);
  });

  it('caches items in Redis on subsequent reads when healthy', async () => {
    const { app } = createTargetApp({
      enableChaosHooks: false,
      cacheService: createWorkingCache(),
      itemRepo: createMemoryRepo(),
      checkMongoReady: async () => true,
    });

    const postRes = await request(app)
      .post('/api/items')
      .send({ key: 's1', name: 'Sentinel', value: { ok: true }, sentinel: true });
    expect(postRes.status).toBe(201);

    const firstRead = await request(app).get('/api/items');
    expect(firstRead.headers['x-cache']).toBe('MISS');

    const secondRead = await request(app).get('/api/items');
    expect(secondRead.headers['x-cache']).toBe('HIT');
    expect(secondRead.body.source).toBe('redis');
  });

  it('mounts /debug/* hooks only when enableChaosHooks is true', async () => {
    const disabled = createTargetApp({
      enableChaosHooks: false,
      cacheService: createWorkingCache(),
      itemRepo: createMemoryRepo(),
      checkMongoReady: async () => true,
    });
    const res404 = await request(disabled.app).post('/debug/hang');
    expect(res404.status).toBe(404);

    const enabled = createTargetApp({
      enableChaosHooks: true,
      cacheService: createWorkingCache(),
      itemRepo: createMemoryRepo(),
      checkMongoReady: async () => true,
    });
    const hangRes = await request(enabled.app).post('/debug/hang');
    expect(hangRes.status).toBe(200);

    const healthDuringHang = await request(enabled.app).get('/health');
    expect(healthDuringHang.status).toBe(503);

    await request(enabled.app).delete('/debug/hang');
    const recoveredHealth = await request(enabled.app).get('/health');
    expect(recoveredHealth.status).toBe(200);
  });
});
