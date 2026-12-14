'use client';

import { useQuery } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { apiClient } from '@/lib/apiClient';
import { formatDateTime, formatMs, formatPct } from '@/lib/formatters';

export default function RunsHistoryPage() {
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const runsQuery = useQuery({
    queryKey: ['runs', 50],
    queryFn: () => apiClient.getRuns(50),
  });

  const runs = runsQuery.data?.runs ?? [];
  const filtered =
    statusFilter === 'ALL' ? runs : runs.filter((r) => r.status === statusFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Run History</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Historical SLA verification runs, MTTR benchmarks, and exportable reports.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {['ALL', 'PASSED', 'FAILED', 'ABORTED', 'ERROR'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-full border px-3 py-1 text-xs font-medium ${
                statusFilter === st
                  ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {runsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No test runs match this filter
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Run a chaos experiment in Chaos Lab or via `npm run test:reliability`.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs uppercase text-[var(--text-muted)]">
              <tr>
                <th className="px-4 py-3">Scenario</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">MTTR</th>
                <th className="px-4 py-3">Availability</th>
                <th className="px-4 py-3">p95 Latency</th>
                <th className="px-4 py-3">Started</th>
                <th className="px-4 py-3 text-right">Report</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {filtered.map((run) => (
                <tr
                  key={run.id}
                  className="hover:bg-[var(--bg-elevated)]/60 transition-colors"
                >
                  <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                    {run.scenarioTitle}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-[var(--text-secondary)]">
                    {run.targetService}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge label={run.status} />
                  </td>
                  <td className="px-4 py-3 font-mono text-xs tabular-nums">
                    {formatMs(run.metrics.mttrMs)}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs tabular-nums">
                    {formatPct(run.metrics.availabilityPct)}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs tabular-nums">
                    {formatMs(run.metrics.overallP95Ms)}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-[var(--text-muted)]">
                    {formatDateTime(run.startedAt)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/runs/${run.id}`}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-medium text-sky-400 hover:bg-sky-500/10"
                    >
                      <span>Inspect</span>
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
