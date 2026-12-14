import { z } from 'zod';

/** Supported chaos fault mechanisms injected against SUT containers or network links. */
export const FaultTypeSchema = z.enum([
  'CONTAINER_KILL_SIGKILL',
  'CONTAINER_KILL_SIGTERM',
  'CONTAINER_PAUSE',
  'RESOURCE_OOM',
  'RESOURCE_CPU_STRESS',
  'NETWORK_LATENCY',
  'NETWORK_DROP',
  'APP_HANG',
]);
export type FaultType = z.infer<typeof FaultTypeSchema>;

/** Logical service identifiers inside the System Under Test Docker Compose stack. */
export const SutServiceNameSchema = z.enum([
  'sut-api',
  'sut-mongo',
  'sut-redis',
  'toxiproxy',
]);
export type SutServiceName = z.infer<typeof SutServiceNameSchema>;

/** High-level reliability test categories shown in the Chaos Lab UI and reports. */
export const ScenarioCategorySchema = z.enum([
  'CRASH_RECOVERY',
  'RESOURCE_ISOLATION',
  'DEPENDENCY_DEGRADATION',
  'NETWORK_RESILIENCE',
  'DATA_DURABILITY',
]);
export type ScenarioCategory = z.infer<typeof ScenarioCategorySchema>;

/** Standardized API error codes shared across control plane and frontend. */
export const ErrorCodeSchema = z.enum([
  'VALIDATION_ERROR',
  'DOCKER_UNAVAILABLE',
  'CONTAINER_NOT_FOUND',
  'SCENARIO_NOT_FOUND',
  'RUN_NOT_FOUND',
  'RUN_CONFLICT',
  'FAULT_INJECTION_FAILED',
  'SUT_UNHEALTHY',
  'INTERNAL_ERROR',
]);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;
