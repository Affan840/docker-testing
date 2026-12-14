import type {
  ApiResponse,
  ContainerSnapshot,
  DockerStatus,
  ScenarioDefinition,
  TestRun,
  TestRunSummary,
} from '@containerguard/shared';

export const CONTROL_PLANE_API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4100';

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${CONTROL_PLANE_API_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    cache: 'no-store',
  });

  const payload = (await res.json()) as ApiResponse<T>;
  if (!res.ok || !payload.success || payload.data === undefined) {
    throw new Error(payload.error?.message ?? `Request failed (${res.status})`);
  }
  return payload.data;
}

export const apiClient = {
  getContainers: (): Promise<DockerStatus> =>
    requestJson<DockerStatus>('/api/containers'),

  recoverContainer: (service: string): Promise<ContainerSnapshot> =>
    requestJson<ContainerSnapshot>(`/api/containers/${encodeURIComponent(service)}/recover`, {
      method: 'POST',
    }),

  getScenarios: (): Promise<{
    scenarios: ScenarioDefinition[];
    activeRun: TestRun | null;
  }> => requestJson('/api/scenarios'),

  runScenario: (
    scenarioId: string,
    overrides?: { targetRps?: number; baselineSeconds?: number },
  ): Promise<{ started: boolean; activeRun: TestRun | null }> =>
    requestJson(`/api/scenarios/${encodeURIComponent(scenarioId)}/run`, {
      method: 'POST',
      body: JSON.stringify(overrides ?? {}),
    }),

  abortActiveRun: (): Promise<{ aborted: boolean }> =>
    requestJson('/api/scenarios/abort', { method: 'POST' }),

  getRuns: (limit = 30): Promise<{ runs: TestRunSummary[]; activeRun: TestRun | null }> =>
    requestJson(`/api/runs?limit=${limit}`),

  getRunById: (id: string): Promise<TestRun> =>
    requestJson(`/api/runs/${encodeURIComponent(id)}`),

  getReportUrl: (id: string, format: 'markdown' | 'json'): string =>
    `${CONTROL_PLANE_API_URL}/api/runs/${encodeURIComponent(id)}/report?format=${format}`,
};
