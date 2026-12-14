import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4200),
  MONGO_URI: z.string().min(1).default('mongodb://localhost:27017/sut_app'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  ENABLE_CHAOS_HOOKS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  MONGO_TIMEOUT_MS: z.coerce.number().int().min(100).max(30000).default(2500),
  REDIS_TIMEOUT_MS: z.coerce.number().int().min(50).max(5000).default(300),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(5000),
});

export type TargetApiEnv = z.infer<typeof EnvSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): TargetApiEnv {
  return EnvSchema.parse(source);
}
