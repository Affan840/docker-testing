import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  CONTROL_PLANE_PORT: z.coerce.number().int().min(1).max(65535).default(4100),
  CONTROL_PLANE_MONGO_URI: z
    .string()
    .min(1)
    .default('mongodb://localhost:27019/containerguard'),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:3000'),
  SUT_API_URL: z.string().url().default('http://localhost:4200'),
  TOXIPROXY_URL: z.string().url().default('http://localhost:8474'),
  DOCKER_HOST: z.string().optional(),
});

export type ControlPlaneEnv = z.infer<typeof EnvSchema>;

export function loadEnv(
  source: Record<string, string | undefined> = process.env,
): ControlPlaneEnv {
  return EnvSchema.parse(source);
}
