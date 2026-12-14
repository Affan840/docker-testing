import type { TestRun, TestRunSummary } from '@containerguard/shared';
import { TestRunModel } from '../models/testRun.model.js';

export interface TestRunRepository {
  save(run: TestRun): Promise<void>;
  list(limit?: number): Promise<TestRunSummary[]>;
  findById(id: string): Promise<TestRun | null>;
}

function toSummary(run: TestRun): TestRunSummary {
  const { telemetry: _t, events: _e, ...summary } = run;
  return summary;
}

export class MongoTestRunRepository implements TestRunRepository {
  async save(run: TestRun): Promise<void> {
    await TestRunModel.findOneAndUpdate({ id: run.id }, run, { upsert: true, new: true });
  }

  async list(limit = 30): Promise<TestRunSummary[]> {
    const docs = await TestRunModel.find()
      .select('-telemetry -events -_id -__v -createdAt -updatedAt')
      .sort({ startedAt: -1 })
      .limit(limit)
      .lean();
    return docs as unknown as TestRunSummary[];
  }

  async findById(id: string): Promise<TestRun | null> {
    const doc = await TestRunModel.findOne({ id })
      .select('-_id -__v -createdAt -updatedAt')
      .lean();
    return (doc as unknown as TestRun | null) ?? null;
  }
}

export class InMemoryTestRunRepository implements TestRunRepository {
  private readonly runs = new Map<string, TestRun>();

  async save(run: TestRun): Promise<void> {
    this.runs.set(run.id, run);
  }

  async list(limit = 30): Promise<TestRunSummary[]> {
    return Array.from(this.runs.values())
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, limit)
      .map(toSummary);
  }

  async findById(id: string): Promise<TestRun | null> {
    return this.runs.get(id) ?? null;
  }
}
