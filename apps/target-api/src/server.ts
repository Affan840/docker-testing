import mongoose from 'mongoose';
import { createTargetApp } from './app.js';
import { loadEnv } from './config/env.js';
import { logger } from './config/logger.js';
import { ItemModel } from './models/item.model.js';
import type { ItemRecord, ItemRepository } from './routes/items.routes.js';
import { CacheService } from './services/cacheService.js';

const env = loadEnv();

const mongoRepo: ItemRepository = {
  async listRecent(limit: number): Promise<ItemRecord[]> {
    const docs = await ItemModel.find()
      .sort({ updatedAt: -1 })
      .limit(limit)
      .maxTimeMS(env.MONGO_TIMEOUT_MS)
      .lean();
    return docs.map((d) => ({
      key: d.key,
      name: d.name,
      value: d.value,
      sentinel: Boolean(d.sentinel),
    }));
  },
  async findByKey(key: string): Promise<ItemRecord | null> {
    const doc = await ItemModel.findOne({ key }).maxTimeMS(env.MONGO_TIMEOUT_MS).lean();
    if (!doc) return null;
    return {
      key: doc.key,
      name: doc.name,
      value: doc.value,
      sentinel: Boolean(doc.sentinel),
    };
  },
  async upsert(item: ItemRecord): Promise<ItemRecord> {
    const doc = await ItemModel.findOneAndUpdate(
      { key: item.key },
      { $set: { name: item.name, value: item.value, sentinel: item.sentinel } },
      { upsert: true, new: true, maxTimeMS: env.MONGO_TIMEOUT_MS },
    ).lean();
    return {
      key: doc?.key ?? item.key,
      name: doc?.name ?? item.name,
      value: doc?.value ?? item.value,
      sentinel: Boolean(doc?.sentinel ?? item.sentinel),
    };
  },
};

async function checkMongoReady(): Promise<boolean> {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return false;
  }
  try {
    await Promise.race([
      mongoose.connection.db.admin().ping(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Mongo ping timeout')), env.MONGO_TIMEOUT_MS),
      ),
    ]);
    return true;
  } catch {
    return false;
  }
}

async function bootstrap(): Promise<void> {
  mongoose.set('bufferCommands', false);
  await mongoose.connect(env.MONGO_URI, {
    serverSelectionTimeoutMS: env.MONGO_TIMEOUT_MS,
    socketTimeoutMS: env.MONGO_TIMEOUT_MS,
    connectTimeoutMS: env.MONGO_TIMEOUT_MS,
  });
  logger.info('Connected to SUT MongoDB');

  const cacheService = CacheService.create(env.REDIS_URL, env.REDIS_TIMEOUT_MS);
  await cacheService.connectBestEffort();

  const { app, tracker } = createTargetApp({
    enableChaosHooks: env.ENABLE_CHAOS_HOOKS,
    cacheService,
    itemRepo: mongoRepo,
    checkMongoReady,
  });

  const server = app.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, chaosHooks: env.ENABLE_CHAOS_HOOKS },
      'sut-api listening',
    );
  });

  let shutdownStarted = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shutdownStarted) return;
    shutdownStarted = true;
    logger.info({ signal, activeRequests: tracker.getActiveCount() }, 'Graceful shutdown started');
    tracker.markShuttingDown();

    server.close(async () => {
      await Promise.allSettled([mongoose.disconnect(), cacheService.close()]);
      logger.info('Graceful shutdown complete');
      process.exit(0);
    });

    const drained = await tracker.waitForDrain(env.SHUTDOWN_TIMEOUT_MS);
    if (!drained) {
      logger.warn({ remaining: tracker.getActiveCount() }, 'Drain timeout reached; forcing exit');
      await Promise.allSettled([mongoose.disconnect(), cacheService.close()]);
      process.exit(0);
    }
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  logger.error({ err: (err as Error).message }, 'Failed to start sut-api');
  process.exit(1);
});
