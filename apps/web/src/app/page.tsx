'use client';

import type { FaultEventType } from '@containerguard/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, FlaskConical, History } from 'lucide-react';
import Link from 'next/link';
import { useLiveTelemetry } from '@/app/providers';
import { TelemetryCharts } from '@/components/telemetry/TelemetryCharts';
import { TopologyGrid } from '@/components/topology/TopologyGrid';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { apiClient } from '@/lib/apiClient';
import { formatMs, formatPct, formatTimestamp } from '@/lib/formatters';

const EVENT_LABELS: Record<FaultEventType, string> = {
  RUN_STARTED: 'Started',
  BASELINE_COMPLETE: 'Baseline',
  FAULT_INJECTED: 'Fault',
  CRASH_DETECTED: 'Exited',
  OOM_DETECTED: 'OOM Kill',
  RECOVERY_DETECTED: 'Recovered',
  FAULT_REVERTED: 'Reverted',
  RUN_FINISHED: 'Finished',
  RUN_ABORTED: 'Aborted',
};

export default function LiveConsolePage() {
  const { dockerStatus, activeState, points, events } = useLiveTelemetry();

  const containersQuery = useQuery({
    queryKey: ['containers'],
    queryFn: () => apiClient.getContainers(),
    refetchInterval: 4_000,
  });

  const runsQuery = useQuery({
    queryKey: ['runs'],
    queryFn: () => apiClient.getRuns(5),
  });

  const effectiveDocker = dockerStatus ?? containersQuery.data;
  const latestPoint = points[points.length - 1];
  const recentRuns = runsQuery.data?.runs ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Cluster Overview
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Monitor live SUT containers, throughput, latency spikes, and automated fault recovery.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" asChild>
            <Link href="/runs">
              <History className="h-4 w-4" />
              <span>Run History</span>
            </Link>
          </Button>
          <Button asChild>
            <Link href="/scenarios">
              <FlaskConical className="h-4 w-4" />
              <span>Launch Chaos Test</span>
            </Link>
          </Button>
        </div>
      </div>

      {/* SUT Container Topology */}
      <section aria-label="Container Topology">
        {containersQuery.isLoading && !effectiveDocker ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-44 w-full" />
            ))}
          </div>
        ) : (
          <TopologyGrid
            connected={effectiveDocker?.connected ?? false}
            error={
              effectiveDocker?.error ??
              (containersQuery.error ? (containersQuery.error as Error).message : null)
            }
            containers={effectiveDocker?.containers ?? []}
            onRecovered={() => void containersQuery.refetch()}
          />
        )}
      </section>

      {/* Unified Segmented Telemetry Strip */}
      <Card>
        <div className="grid grid-cols-2 divide-y divide-[var(--border-default)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="p-4">
            <div className="text-xs font-medium text-[var(--text-muted)]">Active Scenario</div>
            <div className="mt-1 truncate text-sm font-semibold text-[var(--text-primary)]">
              {activeState?.scenarioTitle ?? 'Idle'}
            </div>
            <div className="mt-2">
              <StatusBadge label={activeState?.phase ?? 'IDLE'} />
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs font-medium text-[var(--text-muted)]">Live Throughput</div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {latestPoint ? `${latestPoint.rps}` : '—'}
              {latestPoint && (
                <span className="ml-1 text-xs font-normal text-[var(--text-muted)]">
                  req/s
                </span>
              )}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs font-medium text-[var(--text-muted)]">p95 Latency</div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {latestPoint ? formatMs(latestPoint.p95Ms) : '—'}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs font-medium text-[var(--text-muted)]">Errors (Last 1s)</div>
            <div
              className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                latestPoint && latestPoint.error5xx + latestPoint.networkErrors > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-[var(--text-primary)]'
              }`}
            >
              {latestPoint ? latestPoint.error5xx + latestPoint.networkErrors : 0}
            </div>
          </div>
        </div>
      </Card>

      {/* Recharts Telemetry Plots */}
      <TelemetryCharts points={points} events={events} />

      {/* Event Timeline + Recent Runs */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="py-3">
            <CardTitle>Fault &amp; Recovery Events</CardTitle>
          </CardHeader>
          <CardContent className="pt-3">
            {events.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                No events recorded for the current session yet.
              </p>
            ) : (
              <div className="max-h-64 divide-y divide-[var(--border-default)] overflow-y-auto">
                {events.map((evt, idx) => (
                  <div
                    key={`${evt.timestamp}-${idx}`}
                    className="flex items-start justify-between gap-3 py-2.5 text-xs"
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 shrink-0 rounded bg-[var(--bg-muted)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
                        {EVENT_LABELS[evt.type] ?? evt.type}
                      </span>
                      <span className="text-[var(--text-primary)]">{evt.message}</span>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                      +{evt.secondOffset.toFixed(1)}s
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between py-3">
            <CardTitle>Recent Runs</CardTitle>
            <Link
              href="/runs"
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
            >
              <span>View all</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="pt-3">
            {recentRuns.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                No completed runs yet. Start one from Chaos Lab.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-default)]">
                {recentRuns.map((run) => (
                  <Link
                    key={run.id}
                    href={`/runs/${run.id}`}
                    className="flex items-center justify-between gap-3 py-2.5 text-xs transition-colors hover:bg-[var(--bg-muted)]/50 px-1.5 -mx-1.5 rounded-md"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-[var(--text-primary)]">
                        {run.scenarioTitle}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                        {formatTimestamp(run.startedAt)} · MTTR {formatMs(run.metrics.mttrMs)} ·{' '}
                        {formatPct(run.metrics.availabilityPct)} avail
                      </div>
                    </div>
                    <StatusBadge label={run.status} />
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
