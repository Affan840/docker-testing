'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowRight, FlaskConical, History, TerminalSquare } from 'lucide-react';
import Link from 'next/link';
import { useLiveTelemetry } from '@/app/providers';
import { TelemetryCharts } from '@/components/telemetry/TelemetryCharts';
import { TopologyGrid } from '@/components/topology/TopologyGrid';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { apiClient } from '@/lib/apiClient';
import { formatMs, formatPct, formatTimestamp } from '@/lib/formatters';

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
          <h1 className="text-xl font-semibold tracking-tight">Live Reliability Console</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Real-time SUT container topology, fault injection stream, and latency/recovery telemetry.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/scenarios"
            className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-3.5 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400"
          >
            <FlaskConical className="h-4 w-4" />
            <span>Launch Chaos Test</span>
          </Link>
          <Link
            href="/runs"
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <History className="h-4 w-4" />
            <span>All Runs</span>
          </Link>
        </div>
      </div>

      {/* Topology Grid */}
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

      {/* Active Run Summary Strip */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs text-[var(--text-muted)]">Active Scenario</p>
          <p className="mt-1 truncate text-sm font-semibold">
            {activeState?.scenarioTitle ?? 'Idle'}
          </p>
          <div className="mt-2">
            <StatusBadge label={activeState?.phase ?? 'IDLE'} />
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs text-[var(--text-muted)]">Live Throughput</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
            {latestPoint ? `${latestPoint.rps} req/s` : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs text-[var(--text-muted)]">Current p95 Latency</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
            {latestPoint ? formatMs(latestPoint.p95Ms) : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs text-[var(--text-muted)]">Errors (Last 1s)</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-rose-400">
            {latestPoint ? latestPoint.error5xx + latestPoint.networkErrors : 0}
          </p>
        </div>
      </section>

      {/* Synchronized Charts */}
      <TelemetryCharts points={points} events={events} />

      {/* Bottom Split: Live Event Feed + Recent Runs */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="mb-3 flex items-center gap-2">
            <TerminalSquare className="h-4 w-4 text-sky-400" />
            <h2 className="text-sm font-semibold">Fault &amp; Recovery Timeline</h2>
          </div>
          {events.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--text-muted)]">
              No active fault timeline events yet.
            </p>
          ) : (
            <ul className="max-h-60 space-y-2 overflow-y-auto pr-1 font-mono text-xs">
              {events.map((evt, idx) => (
                <li
                  key={`${evt.timestamp}-${idx}`}
                  className="flex items-start justify-between gap-3 rounded-lg bg-[var(--bg-elevated)] px-3 py-2"
                >
                  <div>
                    <span className="font-semibold text-sky-400">[{evt.type}]</span>{' '}
                    <span className="text-[var(--text-primary)]">{evt.message}</span>
                  </div>
                  <span className="shrink-0 text-[var(--text-muted)] tabular-nums">
                    +{evt.secondOffset.toFixed(1)}s
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Recent Reliability Runs</h2>
            <Link
              href="/runs"
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-400 hover:underline"
            >
              <span>View all</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {recentRuns.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--text-muted)]">
              No completed runs recorded yet.
            </p>
          ) : (
            <div className="space-y-2">
              {recentRuns.map((run) => (
                <Link
                  key={run.id}
                  href={`/runs/${run.id}`}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2.5 text-xs transition-colors hover:border-sky-500/40"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-[var(--text-primary)]">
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
        </section>
      </div>
    </div>
  );
}
