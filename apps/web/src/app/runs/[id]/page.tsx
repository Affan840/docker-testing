'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Download } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { TelemetryCharts } from '@/components/telemetry/TelemetryCharts';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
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
      <Card className="border-rose-200 bg-rose-50/70 p-6 dark:border-rose-500/30 dark:bg-rose-500/10">
        <p className="text-sm font-medium text-rose-700 dark:text-rose-300">
          {(runQuery.error as Error | undefined)?.message ?? 'Run not found'}
        </p>
        <Link
          href="/runs"
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Run History
        </Link>
      </Card>
    );
  }

  const run = runQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/runs"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Run History</span>
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-semibold text-[var(--text-primary)]">
              {run.scenarioTitle}
            </h1>
            <StatusBadge label={run.status} />
          </div>
          <p className="mt-1 font-mono text-xs text-[var(--text-muted)]">
            {run.id} · Target: {run.targetService} · Started {formatDateTime(run.startedAt)}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <a href={apiClient.getReportUrl(run.id, 'markdown')}>
              <Download className="h-3.5 w-3.5" />
              <span>Export Markdown</span>
            </a>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <a href={apiClient.getReportUrl(run.id, 'json')}>
              <Download className="h-3.5 w-3.5" />
              <span>Export JSON</span>
            </a>
          </Button>
        </div>
      </div>

      {/* Unified Segmented Metrics Strip */}
      <Card>
        <div className="grid grid-cols-2 divide-y divide-[var(--border-default)] sm:grid-cols-5 sm:divide-x sm:divide-y-0">
          <div className="p-4">
            <div className="text-xs text-[var(--text-muted)]">MTTR</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
              {formatMs(run.metrics.mttrMs)}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-[var(--text-muted)]">Availability</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
              {formatPct(run.metrics.availabilityPct)}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-[var(--text-muted)]">Overall p95</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
              {formatMs(run.metrics.overallP95Ms)}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-[var(--text-muted)]">Restarts</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
              {run.metrics.restartDelta}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-[var(--text-muted)]">Requests</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
              {run.metrics.totalRequests}
            </div>
          </div>
        </div>
      </Card>

      {/* SLA Scorecard Table */}
      <Card className="overflow-hidden">
        <CardHeader className="py-3">
          <CardTitle>SLA Verification Scorecard</CardTitle>
        </CardHeader>
        {run.slaChecks.length === 0 ? (
          <CardContent className="text-xs text-[var(--text-muted)]">
            No SLA checks evaluated (run ended as {run.status}).
          </CardContent>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Assertion</TableHead>
                <TableHead>Expected Threshold</TableHead>
                <TableHead>Measured Value</TableHead>
                <TableHead className="text-right">Result</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {run.slaChecks.map((check) => (
                <TableRow key={check.name}>
                  <TableCell className="font-medium">{check.name}</TableCell>
                  <TableCell className="font-mono text-xs text-[var(--text-secondary)]">
                    {check.expected}
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">
                    {check.actual}
                  </TableCell>
                  <TableCell className="text-right">
                    <StatusBadge
                      label={check.passed ? 'PASSED' : 'FAILED'}
                      tone={check.passed ? 'success' : 'danger'}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <TelemetryCharts points={run.telemetry} events={run.events} />
    </div>
  );
}
