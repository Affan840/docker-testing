'use client';

import type { FaultTimelineEvent, TelemetryPoint } from '@containerguard/shared';
import { memo, useMemo } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface TelemetryChartsProps {
  points: TelemetryPoint[];
  events: FaultTimelineEvent[];
}

interface ChartDatum extends TelemetryPoint {
  failures: number;
}

function findNearestOffset(
  data: readonly ChartDatum[],
  targetSecond: number,
): number | null {
  if (data.length === 0) return null;
  let best = data[0]?.secondOffset ?? 0;
  let bestDist = Infinity;
  for (const d of data) {
    const dist = Math.abs(d.secondOffset - targetSecond);
    if (dist < bestDist) {
      bestDist = dist;
      best = d.secondOffset;
    }
  }
  return best;
}

function ChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: ChartDatum; name?: string; value?: number; color?: string }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const datum = payload[0]?.payload;
  if (!datum) return null;

  return (
    <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs shadow-lg">
      <div className="mb-1.5 flex items-center justify-between gap-4 border-b border-[var(--border-default)] pb-1 font-mono text-[11px]">
        <span className="font-semibold text-[var(--text-primary)]">
          +{datum.secondOffset}s
        </span>
        <span className="text-[var(--text-muted)]">{datum.phase}</span>
      </div>
      <div className="space-y-1 font-mono text-[11px] tabular-nums">
        {payload.map((entry, i) => (
          <div key={i} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color }}
              />
              {entry.name}
            </span>
            <span className="font-semibold text-[var(--text-primary)]">
              {entry.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function EmptyChartPlaceholder() {
  return (
    <div className="flex h-[240px] items-center justify-center rounded-lg border border-dashed border-[var(--border-default)] bg-[var(--bg-muted)]/40 text-xs text-[var(--text-muted)]">
      No telemetry samples yet — start an experiment in Chaos Lab to stream live metrics.
    </div>
  );
}

function ThroughputChart({
  data,
  faultX,
  recoveredX,
}: {
  data: ChartDatum[];
  faultX: number | null;
  recoveredX: number | null;
}) {
  if (data.length === 0) return <EmptyChartPlaceholder />;

  return (
    <div className="h-[240px] w-full" role="img" aria-label="Throughput & Error Rate">
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 560, height: 240 }}>
        <ComposedChart data={data} margin={{ top: 18, right: 20, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="cgSuccessFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10b981" stopOpacity={0.22} />
              <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
          <XAxis
            dataKey="secondOffset"
            tickFormatter={(v) => `${v}s`}
            tick={{ fontSize: 11, fill: 'var(--chart-axis)' }}
            axisLine={{ stroke: 'var(--chart-grid)' }}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: 'var(--chart-axis)' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<ChartTooltip />} />
          <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
          {faultX !== null && (
            <ReferenceLine
              x={faultX}
              stroke="#e11d48"
              strokeDasharray="4 4"
              label={{
                value: 'Fault',
                position: 'insideTopRight',
                fill: '#e11d48',
                fontSize: 11,
                fontWeight: 600,
              }}
            />
          )}
          {recoveredX !== null && recoveredX !== faultX && (
            <ReferenceLine
              x={recoveredX}
              stroke="#059669"
              strokeDasharray="4 4"
              label={{
                value: 'Recovered',
                position: 'insideTopRight',
                fill: '#059669',
                fontSize: 11,
                fontWeight: 600,
              }}
            />
          )}
          <Area
            type="monotone"
            dataKey="success2xx"
            name="2xx Success (req/s)"
            stroke="#10b981"
            strokeWidth={2}
            fill="url(#cgSuccessFill)"
            isAnimationActive={false}
          />
          <Bar
            dataKey="failures"
            name="5xx + Net Errors"
            fill="#f43f5e"
            radius={[3, 3, 0, 0]}
            maxBarSize={14}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

function LatencyMemoryChart({
  data,
  faultX,
  recoveredX,
}: {
  data: ChartDatum[];
  faultX: number | null;
  recoveredX: number | null;
}) {
  if (data.length === 0) return <EmptyChartPlaceholder />;

  return (
    <div className="h-[240px] w-full" role="img" aria-label="p95 Latency & Memory Usage">
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 560, height: 240 }}>
        <ComposedChart data={data} margin={{ top: 18, right: 20, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
          <XAxis
            dataKey="secondOffset"
            tickFormatter={(v) => `${v}s`}
            tick={{ fontSize: 11, fill: 'var(--chart-axis)' }}
            axisLine={{ stroke: 'var(--chart-grid)' }}
            tickLine={false}
          />
          <YAxis
            yAxisId="left"
            tickFormatter={(v) => `${v}ms`}
            tick={{ fontSize: 11, fill: 'var(--chart-axis)' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            yAxisId="right"
            orientation="right"
            domain={[0, 100]}
            tickFormatter={(v) => `${v}%`}
            tick={{ fontSize: 11, fill: 'var(--chart-axis)' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<ChartTooltip />} />
          <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
          {faultX !== null && (
            <ReferenceLine
              yAxisId="left"
              x={faultX}
              stroke="#e11d48"
              strokeDasharray="4 4"
              label={{
                value: 'Fault',
                position: 'insideTopRight',
                fill: '#e11d48',
                fontSize: 11,
                fontWeight: 600,
              }}
            />
          )}
          {recoveredX !== null && recoveredX !== faultX && (
            <ReferenceLine
              yAxisId="left"
              x={recoveredX}
              stroke="#059669"
              strokeDasharray="4 4"
              label={{
                value: 'Recovered',
                position: 'insideTopRight',
                fill: '#059669',
                fontSize: 11,
                fontWeight: 600,
              }}
            />
          )}
          <Line
            yAxisId="left"
            type="monotone"
            dataKey="p95Ms"
            name="p95 Latency (ms)"
            stroke="#2563eb"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            yAxisId="right"
            type="monotone"
            dataKey="targetMemoryPercent"
            name="Target Memory (%)"
            stroke="#d97706"
            strokeWidth={1.75}
            strokeDasharray="4 2"
            dot={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export const TelemetryCharts = memo(function TelemetryCharts({
  points,
  events,
}: TelemetryChartsProps) {
  const { data, faultX, recoveredX } = useMemo(() => {
    const chartData: ChartDatum[] = points.map((p) => ({
      ...p,
      failures: p.error5xx + p.networkErrors,
    }));

    const faultEvt = events.find((e) => e.type === 'FAULT_INJECTED');
    const recoveredEvt = events.find((e) => e.type === 'RECOVERY_DETECTED');

    return {
      data: chartData,
      faultX: faultEvt ? findNearestOffset(chartData, faultEvt.secondOffset) : null,
      recoveredX: recoveredEvt
        ? findNearestOffset(chartData, recoveredEvt.secondOffset)
        : null,
    };
  }, [points, events]);

  return (
    <Tabs defaultValue="split" className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Live Telemetry &amp; Recovery Curves
        </h2>
        <TabsList>
          <TabsTrigger value="split">Split View</TabsTrigger>
          <TabsTrigger value="throughput">Throughput &amp; Errors</TabsTrigger>
          <TabsTrigger value="latency">Latency &amp; Memory</TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="split">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader className="py-3">
              <CardTitle>Throughput &amp; Error Rate</CardTitle>
            </CardHeader>
            <CardContent className="pt-3">
              <ThroughputChart data={data} faultX={faultX} recoveredX={recoveredX} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="py-3">
              <CardTitle>p95 Latency &amp; Memory Usage</CardTitle>
            </CardHeader>
            <CardContent className="pt-3">
              <LatencyMemoryChart data={data} faultX={faultX} recoveredX={recoveredX} />
            </CardContent>
          </Card>
        </div>
      </TabsContent>

      <TabsContent value="throughput">
        <Card>
          <CardHeader className="py-3">
            <CardTitle>Throughput &amp; Error Rate</CardTitle>
          </CardHeader>
          <CardContent className="pt-3">
            <ThroughputChart data={data} faultX={faultX} recoveredX={recoveredX} />
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="latency">
        <Card>
          <CardHeader className="py-3">
            <CardTitle>p95 Latency &amp; Memory Usage</CardTitle>
          </CardHeader>
          <CardContent className="pt-3">
            <LatencyMemoryChart data={data} faultX={faultX} recoveredX={recoveredX} />
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
});
