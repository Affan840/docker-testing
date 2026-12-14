import type { DockerStatus } from './containerStats.schema.js';
import type {
  FaultTimelineEvent,
  RunPhase,
  TelemetryPoint,
  TestRunStatus,
} from './testRun.schema.js';

export interface RunStateBroadcast {
  runId: string;
  scenarioId: string;
  scenarioTitle: string;
  status: TestRunStatus;
  phase: RunPhase;
}

export interface ServerToClientEvents {
  'containers:status': (payload: DockerStatus) => void;
  'run:state': (payload: RunStateBroadcast) => void;
  'run:telemetry': (payload: { runId: string; point: TelemetryPoint }) => void;
  'run:event': (payload: { runId: string; event: FaultTimelineEvent }) => void;
}

export interface ClientToServerEvents {
  'telemetry:subscribe': () => void;
}
