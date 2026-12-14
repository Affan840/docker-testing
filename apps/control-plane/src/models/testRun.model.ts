import type { TestRun } from '@containerguard/shared';
import mongoose, { Schema } from 'mongoose';

const slaCheckSchema = new Schema(
  {
    name: { type: String, required: true },
    passed: { type: Boolean, required: true },
    expected: { type: String, required: true },
    actual: { type: String, required: true },
  },
  { _id: false },
);

const eventSchema = new Schema(
  {
    type: { type: String, required: true },
    secondOffset: { type: Number, required: true },
    timestamp: { type: String, required: true },
    message: { type: String, required: true },
    metadata: { type: Schema.Types.Mixed },
  },
  { _id: false },
);

const telemetrySchema = new Schema(
  {
    secondOffset: { type: Number, required: true },
    timestamp: { type: String, required: true },
    phase: { type: String, required: true },
    rps: { type: Number, required: true },
    success2xx: { type: Number, required: true },
    error5xx: { type: Number, required: true },
    networkErrors: { type: Number, required: true },
    p50Ms: { type: Number, required: true },
    p95Ms: { type: Number, required: true },
    p99Ms: { type: Number, required: true },
    targetCpuPercent: { type: Number, required: true },
    targetMemoryPercent: { type: Number, required: true },
  },
  { _id: false },
);

const testRunSchema = new Schema<TestRun>(
  {
    id: { type: String, required: true, unique: true, index: true },
    scenarioId: { type: String, required: true, index: true },
    scenarioTitle: { type: String, required: true },
    targetService: { type: String, required: true },
    faultType: { type: String, required: true },
    status: { type: String, required: true, index: true },
    phase: { type: String, required: true },
    startedAt: { type: String, required: true },
    finishedAt: { type: String, default: null },
    durationMs: { type: Number, required: true },
    slaThresholds: { type: Schema.Types.Mixed, required: true },
    slaChecks: { type: [slaCheckSchema], default: [] },
    metrics: { type: Schema.Types.Mixed, required: true },
    events: { type: [eventSchema], default: [] },
    telemetry: { type: [telemetrySchema], default: [] },
    errorMessage: { type: String, default: null },
  },
  { timestamps: true },
);

testRunSchema.index({ startedAt: -1 });

export const TestRunModel: mongoose.Model<TestRun> =
  (mongoose.models.TestRun as mongoose.Model<TestRun> | undefined) ??
  mongoose.model<TestRun>('TestRun', testRunSchema);
