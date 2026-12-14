'use client';

import type { FaultTimelineEvent, TelemetryPoint } from '@containerguard/shared';
import { memo, useMemo, useState } from 'react';

interface TelemetryChartsProps {
  points: TelemetryPoint[];
  events: FaultTimelineEvent[];
}

interface SeriesSpec {
  label: string;
  color: string;
  getValue: (p: TelemetryPoint) => number;
}

const CHART_WIDTH = 640;
const CHART_HEIGHT = 210;
const PAD_LEFT = 44;
const PAD_RIGHT = 14;
const PAD_TOP = 16;
const PAD_BOTTOM = 26;

function buildPath(
  points: TelemetryPoint[],
  getValue: (p: TelemetryPoint) => number,
  maxY: number,
  maxOffset: number,
): string {
  if (points.length === 0) return '';
  const plotW = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotH = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;

  return points
    .map((p, idx) => {
      const xRatio = maxOffset > 0 ? p.secondOffset / maxOffset : 0;
      const x = PAD_LEFT + xRatio * plotW;
      const val = Math.max(0, getValue(p));
      const y = PAD_TOP + plotH - (val / maxY) * plotH;
      return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

function SingleChart({
  title,
  unit,
  points,
  events,
  series,
}: {
  title: string;
  unit: string;
  points: TelemetryPoint[];
  events: FaultTimelineEvent[];
  series: [SeriesSpec, SeriesSpec];
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const { maxOffset, maxY, pathA, pathB } = useMemo(() => {
    const lastOffset = points[points.length - 1]?.secondOffset ?? 10;
    const mOffset = Math.max(10, lastOffset);

    let peak = 10;
    for (const p of points) {
      peak = Math.max(peak, series[0].getValue(p), series[1].getValue(p));
    }
    const mY = Math.ceil(peak * 1.15);

    return {
      maxOffset: mOffset,
      maxY: mY,
      pathA: buildPath(points, series[0].getValue, mY, mOffset),
      pathB: buildPath(points, series[1].getValue, mY, mOffset),
    };
  }, [points, series]);

  const plotW = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotH = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;
  const hoveredPoint = hoverIdx !== null ? points[hoverIdx] : undefined;

  const markerEvents = events.filter((e) =>
    ['FAULT_INJECTED', 'OOM_DETECTED', 'CRASH_DETECTED', 'RECOVERY_DETECTED'].includes(
      e.type,
    ),
  );

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h3>
        <div className="flex items-center gap-4 text-xs text-[var(--text-secondary)]">
          {series.map((s) => (
            <span key={s.label} className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: s.color }}
              />
              <span>{s.label}</span>
            </span>
          ))}
        </div>
      </div>

      {points.length === 0 ? (
        <div className="flex h-[210px] items-center justify-center rounded-lg border border-dashed border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
          Waiting for telemetry samples — run a scenario from Chaos Lab to observe live metrics.
        </div>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            className="h-[210px] w-full overflow-visible select-none"
            role="img"
            aria-label={title}
            onMouseLeave={() => setHoverIdx(null)}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = ((e.clientX - rect.left) / rect.width) * CHART_WIDTH;
              const ratio = Math.min(1, Math.max(0, (relX - PAD_LEFT) / plotW));
              const targetOffset = ratio * maxOffset;
              let best = 0;
              let bestDist = Infinity;
              points.forEach((p, idx) => {
                const dist = Math.abs(p.secondOffset - targetOffset);
                if (dist < bestDist) {
                  bestDist = dist;
                  best = idx;
                }
              });
              setHoverIdx(best);
            }}
          >
            {/* Horizontal grid lines */}
            {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
              const y = PAD_TOP + plotH - frac * plotH;
              const labelVal = Math.round(frac * maxY);
              return (
                <g key={frac}>
                  <line
                    x1={PAD_LEFT}
                    y1={y}
                    x2={CHART_WIDTH - PAD_RIGHT}
                    y2={y}
                    stroke="var(--border-subtle)"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={PAD_LEFT - 6}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-[var(--text-muted)] font-mono text-[10px]"
                  >
                    {labelVal}
                    {frac === 1 ? unit : ''}
                  </text>
                </g>
              );
            })}

            {/* Vertical fault / recovery markers */}
            {markerEvents.map((evt, idx) => {
              const x = PAD_LEFT + Math.min(1, evt.secondOffset / maxOffset) * plotW;
              const markerColor =
                evt.type === 'RECOVERY_DETECTED' ? '#34d399' : '#fb7185';
              return (
                <g key={`${evt.type}-${idx}`}>
                  <line
                    x1={x}
                    y1={PAD_TOP}
                    x2={x}
                    y2={CHART_HEIGHT - PAD_BOTTOM}
                    stroke={markerColor}
                    strokeWidth={1.5}
                    strokeDasharray="4 3"
                  />
                  <text
                    x={x + 3}
                    y={PAD_TOP + 10}
                    fill={markerColor}
                    className="font-mono text-[9px] font-semibold"
                  >
                    {evt.type === 'RECOVERY_DETECTED' ? 'REC' : 'FAULT'}
                  </text>
                </g>
              );
            })}

            {/* Series paths */}
            <path
              d={pathA}
              fill="none"
              stroke={series[0].color}
              strokeWidth={2.2}
              strokeLinejoin="round"
            />
            <path
              d={pathB}
              fill="none"
              stroke={series[1].color}
              strokeWidth={2}
              strokeLinejoin="round"
            />

            {/* Hover vertical guide */}
            {hoveredPoint && (
              <line
                x1={PAD_LEFT + (hoveredPoint.secondOffset / maxOffset) * plotW}
                y1={PAD_TOP}
                x2={PAD_LEFT + (hoveredPoint.secondOffset / maxOffset) * plotW}
                y2={CHART_HEIGHT - PAD_BOTTOM}
                stroke="#94a3b8"
                strokeWidth={1}
              />
            )}

            {/* X-axis start/end labels */}
            <text
              x={PAD_LEFT}
              y={CHART_HEIGHT - 6}
              className="fill-[var(--text-muted)] font-mono text-[10px]"
            >
              0s
            </text>
            <text
              x={CHART_WIDTH - PAD_RIGHT}
              y={CHART_HEIGHT - 6}
              textAnchor="end"
              className="fill-[var(--text-muted)] font-mono text-[10px]"
            >
              +{maxOffset}s
            </text>
          </svg>

          {hoveredPoint && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 font-mono text-xs tabular-nums">
              <span className="text-[var(--text-muted)]">
                t=+{hoveredPoint.secondOffset}s ({hoveredPoint.phase})
              </span>
              <div className="flex items-center gap-4">
                <span style={{ color: series[0].color }}>
                  {series[0].label}: {series[0].getValue(hoveredPoint)}
                  {unit}
                </span>
                <span style={{ color: series[1].color }}>
                  {series[1].label}: {series[1].getValue(hoveredPoint)}
                  {unit}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export const TelemetryCharts = memo(function TelemetryCharts({
  points,
  events,
}: TelemetryChartsProps) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <SingleChart
        title="Throughput & Error Rate"
        unit="/s"
        points={points}
        events={events}
        series={[
          {
            label: '2xx Success',
            color: '#34d399',
            getValue: (p) => p.success2xx,
          },
          {
            label: '5xx + Net Errors',
            color: '#fb7185',
            getValue: (p) => p.error5xx + p.networkErrors,
          },
        ]}
      />
      <SingleChart
        title="p95 Latency & Memory Usage"
        unit=""
        points={points}
        events={events}
        series={[
          {
            label: 'p95 Latency (ms)',
            color: '#38bdf8',
            getValue: (p) => p.p95Ms,
          },
          {
            label: 'Target Memory (%)',
            color: '#fbbf24',
            getValue: (p) => p.targetMemoryPercent,
          },
        ]}
      />
    </div>
  );
});
