'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Download } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { TelemetryCharts } from '@/components/telemetry/TelemetryCharts';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { apiClient } from '@/lib/apiClient';
import { formatDateTime, formatMs, formatPct } from '@/lib/formatters';

export default function RunDetailPage() {
  const params = useParams<{ id: string }>();
  const runId = String(params.id);

  const runQuery = useQuery({
    queryKey: ['run', runId],
    queryFn: () => apiClient.getRunById(runId),
  });

  if (runQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (runQuery.error || !runQuery.data) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6">
        <p className="text-sm font-medium text-rose-300">
          {(runQuery.error as Error | undefined)?.message ?? 'Run not found'}
        </p>
        <Link
          href="/runs"
          className="mt-3 inline-flex items-center gap-1.5 text-xs text-sky-400 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Run History
        </Link>
      </div>
    );
  }

  const run = runQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/runs"
            className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Run History</span>
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-semibold">{run.scenarioTitle}</h1>
            <StatusBadge label={run.status} />
          </div>
          <p className="mt-1 font-mono text-xs text-[var(--text-muted)]">
            {run.id} · Target: {run.targetService} · Started {formatDateTime(run.startedAt)}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={apiClient.getReportUrl(run.id, 'markdown')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium hover:bg-[var(--bg-elevated)]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Markdown</span>
          </a>
          <a
            href={apiClient.getReportUrl(run.id, 'json')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium hover:bg-[var(--bg-elevated)]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export JSON</span>
          </a>
        </div>
      </div>

      {/* Metrics Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="text-xs text-[var(--text-muted)]">MTTR</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {formatMs(run.metrics.mttrMs)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="text-xs text-[var(--text-muted)]">Availability</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {formatPct(run.metrics.availabilityPct)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="text-xs text-[var(--text-muted)]">Overall p95</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {formatMs(run.metrics.overallP95Ms)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="text-xs text-[var(--text-muted)]">Restarts</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {run.metrics.restartDelta}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="text-xs text-[var(--text-muted)]">Requests</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
            {run.metrics.totalRequests}
          </div>
        </div>
      </div>

      {/* SLA Scorecard */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <h2 className="mb-3 text-sm font-semibold">SLA Verification Scorecard</h2>
        {run.slaChecks.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            No SLA checks evaluated (run ended as {run.status}).
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {run.slaChecks.map((check) => (
              <div
                key={check.name}
                className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5"
              >
                <div>
                  <div className="text-xs font-semibold">{check.name}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                    Expected {check.expected} · Actual {check.actual}
                  </div>
                </div>
                <StatusBadge
                  label={check.passed ? 'PASSED' : 'FAILED'}
                  tone={check.passed ? 'emerald' : 'rose'}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      <TelemetryCharts points={run.telemetry} events={run.events} />
    </div>
  );
}
