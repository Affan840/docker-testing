import { z } from 'zod';
import {
  FaultTypeSchema,
  ScenarioCategorySchema,
  SutServiceNameSchema,
} from '../constants/faultTypes.js';

/** Parameters controlling how a specific fault is injected and sustained. */
export const FaultConfigSchema = z.object({
  durationMs: z.number().int().positive().max(120_000).optional(),
  latencyMs: z.number().int().nonnegative().max(30_000).optional(),
  jitterMs: z.number().int().nonnegative().max(10_000).optional(),
  proxyName: z.string().min(1).optional(),
  verifyDataDurability: z.boolean().optional(),
  verifyInFlightDrain: z.boolean().optional(),
});
export type FaultConfig = z.infer<typeof FaultConfigSchema>;

/** HTTP traffic profile applied during baseline, fault, and recovery phases. */
export const LoadProfileSchema = z.object({
  targetRps: z.number().int().min(1).max(500),
  concurrency: z.number().int().min(1).max(100),
  baselineSeconds: z.number().int().min(3).max(60),
  recoveryTimeoutSeconds: z.number().int().min(5).max(120),
  cooldownSeconds: z.number().int().min(3).max(60),
  endpointPath: z.string().startsWith('/').default('/api/items'),
});
export type LoadProfile = z.infer<typeof LoadProfileSchema>;

/** Explicit Service Level Objective (SLO) pass/fail boundaries for a scenario. */
export const SlaThresholdsSchema = z.object({
  maxMttrMs: z.number().int().nonnegative(),
  minAvailabilityPct: z.number().min(0).max(100),
  maxP95LatencyMs: z.number().int().positive(),
  expectOomKilled: z.boolean().optional(),
  minDataDurabilityPct: z.number().min(0).max(100).optional(),
  maxDroppedInFlight: z.number().int().nonnegative().optional(),
});
export type SlaThresholds = z.infer<typeof SlaThresholdsSchema>;

/** Complete declarative definition of a reliability test scenario. */
export const ScenarioDefinitionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  category: ScenarioCategorySchema,
  description: z.string().min(1),
  hypothesis: z.string().min(1),
  expectedBehavior: z.string().min(1),
  targetService: SutServiceNameSchema,
  faultType: FaultTypeSchema,
  faultConfig: FaultConfigSchema,
  loadProfile: LoadProfileSchema,
  slaThresholds: SlaThresholdsSchema,
});
export type ScenarioDefinition = z.infer<typeof ScenarioDefinitionSchema>;

/** Optional overrides accepted when triggering a scenario via HTTP. */
export const RunScenarioRequestSchema = z.object({
  targetRps: z.number().int().min(1).max(500).optional(),
  baselineSeconds: z.number().int().min(3).max(60).optional(),
});
export type RunScenarioRequest = z.infer<typeof RunScenarioRequestSchema>;
