import { Redis } from 'ioredis';
import { logger } from '../config/logger.js';

export interface CacheReadResult {
  hit: boolean;
  value: string | null;
  fallback: boolean;
}

export interface CacheClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: 'EX', duration: number): Promise<unknown>;
  del(key: string): Promise<unknown>;
  ping(): Promise<string>;
  quit(): Promise<unknown>;
}

/**
 * Wraps Redis operations with strict timeouts so cache outages degrade
 * gracefully to MongoDB without failing user requests.
 */
export class CacheService {
  private readonly client: CacheClient;
  private readonly timeoutMs: number;

  constructor(client: CacheClient, timeoutMs: number) {
    this.client = client;
    this.timeoutMs = timeoutMs;
  }

  static create(redisUrl: string, timeoutMs: number): CacheService {
    const client = new Redis(redisUrl, {
      lazyConnect: true,
      connectTimeout: timeoutMs,
      commandTimeout: timeoutMs,
      maxRetriesPerRequest: 0,
      enableOfflineQueue: false,
      retryStrategy: (times) => Math.min(times * 250, 2000),
    });

    client.on('error', (err) => {
      logger.warn({ err: err.message }, 'Redis client error; falling back to MongoDB');
    });

    return new CacheService(client, timeoutMs);
  }

  async connectBestEffort(): Promise<void> {
    try {
      await this.withTimeout(
        (this.client as Redis).connect ? (this.client as Redis).connect() : Promise.resolve(),
      );
    } catch (err) {
      logger.warn({ err: (err as Error).message }, 'Initial Redis connect failed; continuing degraded');
    }
  }

  async getSafe(key: string): Promise<CacheReadResult> {
    try {
      const value = await this.withTimeout(this.client.get(key));
      return { hit: value !== null, value, fallback: false };
    } catch {
      return { hit: false, value: null, fallback: true };
    }
  }

  async setSafe(key: string, value: string, ttlSeconds = 30): Promise<boolean> {
    try {
      await this.withTimeout(this.client.set(key, value, 'EX', ttlSeconds));
      return true;
    } catch {
      return false;
    }
  }

  async delSafe(key: string): Promise<void> {
    try {
      await this.withTimeout(this.client.del(key));
    } catch {
      // Cache invalidation failure must not fail primary writes.
    }
  }

  async isHealthy(): Promise<boolean> {
    try {
      const res = await this.withTimeout(this.client.ping());
      return res === 'PONG';
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    try {
      await this.client.quit();
    } catch {
      // Ignore shutdown close errors.
    }
  }

  private async withTimeout<T>(promise: Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Redis operation timeout')), this.timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
