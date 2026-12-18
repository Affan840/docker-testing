'use client';

import type { TestRunSummary } from '@containerguard/shared';
import { useQuery } from '@tanstack/react-query';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from '@tanstack/react-table';
import { ArrowUpDown, ExternalLink, Search } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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

const columnHelper = createColumnHelper<TestRunSummary>();

export default function RunsHistoryPage() {
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sorting, setSorting] = useState<SortingState>([
    { id: 'startedAt', desc: true },
  ]);

  const runsQuery = useQuery({
    queryKey: ['runs', 50],
    queryFn: () => apiClient.getRuns(50),
  });

  const filteredData = useMemo(() => {
    const raw = runsQuery.data?.runs ?? [];
    const q = searchQuery.trim().toLowerCase();
    return raw.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (
        q &&
        !r.scenarioTitle.toLowerCase().includes(q) &&
        !r.targetService.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [runsQuery.data, statusFilter, searchQuery]);

  const columns = useMemo(
    () => [
      columnHelper.accessor('scenarioTitle', {
        header: 'Scenario',
        cell: (info) => (
          <span className="font-medium text-[var(--text-primary)]">
            {info.getValue()}
          </span>
        ),
      }),
      columnHelper.accessor('targetService', {
        header: 'Target',
        cell: (info) => (
          <span className="font-mono text-xs text-[var(--text-secondary)]">
            {info.getValue()}
          </span>
        ),
      }),
      columnHelper.accessor('status', {
        header: 'Status',
        cell: (info) => <StatusBadge label={info.getValue()} />,
      }),
      columnHelper.accessor((row) => row.metrics.mttrMs ?? Infinity, {
        id: 'mttrMs',
        header: 'MTTR',
        cell: (info) => (
          <span className="font-mono text-xs tabular-nums">
            {formatMs(info.row.original.metrics.mttrMs)}
          </span>
        ),
      }),
      columnHelper.accessor((row) => row.metrics.availabilityPct, {
        id: 'availabilityPct',
        header: 'Availability',
        cell: (info) => (
          <span className="font-mono text-xs tabular-nums">
            {formatPct(info.getValue())}
          </span>
        ),
      }),
      columnHelper.accessor((row) => row.metrics.overallP95Ms, {
        id: 'overallP95Ms',
        header: 'p95 Latency',
        cell: (info) => (
          <span className="font-mono text-xs tabular-nums">
            {formatMs(info.getValue())}
          </span>
        ),
      }),
      columnHelper.accessor('startedAt', {
        header: 'Started',
        cell: (info) => (
          <span className="font-mono text-xs text-[var(--text-muted)]">
            {formatDateTime(info.getValue())}
          </span>
        ),
      }),
      columnHelper.display({
        id: 'actions',
        header: () => <span className="block text-right">Report</span>,
        cell: (info) => (
          <div className="text-right">
            <Button variant="outline" size="sm" asChild className="h-7 px-2.5 text-xs">
              <Link href={`/runs/${info.row.original.id}`}>
                <span>Inspect</span>
                <ExternalLink className="h-3 w-3" />
              </Link>
            </Button>
          </div>
        ),
      }),
    ],
    [],
  );

  const table = useReactTable({
    data: filteredData,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Run History
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Sortable reliability verification log with MTTR metrics and exportable SLA reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter scenario or service..."
              aria-label="Filter runs"
              className="h-9 w-56 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
          </div>

          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-36" aria-label="Filter by status">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Statuses</SelectItem>
              <SelectItem value="PASSED">Passed</SelectItem>
              <SelectItem value="FAILED">Failed</SelectItem>
              <SelectItem value="ABORTED">Aborted</SelectItem>
              <SelectItem value="ERROR">Error</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {runsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : filteredData.length === 0 ? (
        <Card className="border-dashed p-10 text-center">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No test runs match your filters
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Run a chaos experiment in Chaos Lab or via `npm run test:reliability`.
          </p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => {
                    const canSort = header.column.getCanSort();
                    return (
                      <TableHead key={header.id}>
                        {header.isPlaceholder ? null : canSort ? (
                          <button
                            type="button"
                            onClick={header.column.getToggleSortingHandler()}
                            className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            {flexRender(
                              header.column.columnDef.header,
                              header.getContext(),
                            )}
                            <ArrowUpDown className="h-3 w-3 text-[var(--text-muted)]" />
                          </button>
                        ) : (
                          flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )
                        )}
                      </TableHead>
                    );
                  })}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
