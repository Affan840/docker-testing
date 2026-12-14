import { z } from 'zod';
import { SutServiceNameSchema } from '../constants/faultTypes.js';

export const ContainerLifecycleStateSchema = z.enum([
  'created',
  'running',
  'paused',
  'restarting',
  'removing',
  'exited',
  'dead',
  'unknown',
]);
export type ContainerLifecycleState = z.infer<typeof ContainerLifecycleStateSchema>;

export const ContainerHealthStatusSchema = z.enum([
  'healthy',
  'unhealthy',
  'starting',
  'none',
]);
export type ContainerHealthStatus = z.infer<typeof ContainerHealthStatusSchema>;

/** Point-in-time snapshot of a single SUT Docker container's state and resource usage. */
export const ContainerSnapshotSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  service: SutServiceNameSchema,
  image: z.string().min(1),
  state: ContainerLifecycleStateSchema,
  health: ContainerHealthStatusSchema,
  restartCount: z.number().int().nonnegative(),
  oomKilled: z.boolean(),
  exitCode: z.number().int(),
  cpuPercent: z.number().nonnegative(),
  memoryUsageMb: z.number().nonnegative(),
  memoryLimitMb: z.number().nonnegative(),
  memoryPercent: z.number().nonnegative(),
  startedAt: z.string().nullable(),
  timestamp: z.string(),
});
export type ContainerSnapshot = z.infer<typeof ContainerSnapshotSchema>;

/** Overall Docker Engine connectivity and SUT topology summary. */
export const DockerStatusSchema = z.object({
  connected: z.boolean(),
  engineVersion: z.string().nullable(),
  error: z.string().nullable(),
  containers: z.array(ContainerSnapshotSchema),
  checkedAt: z.string(),
});
export type DockerStatus = z.infer<typeof DockerStatusSchema>;
