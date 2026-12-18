import type { ContainerSnapshot, TelemetryPoint } from '@containerguard/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TelemetryCharts } from '@/components/telemetry/TelemetryCharts';
import { TopologyGrid } from '@/components/topology/TopologyGrid';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { TooltipProvider } from '@/components/ui/tooltip';

describe('ContainerGuard Web UI components', () => {
  it('renders StatusBadge labels cleanly', () => {
    render(<StatusBadge label="HEALTHY" />);
    expect(screen.getByText('HEALTHY')).toBeInTheDocument();
  });

  it('renders Docker offline guidance when disconnected', () => {
    render(
      <TooltipProvider>
        <TopologyGrid
          connected={false}
          error="Docker daemon not started"
          containers={[]}
        />
      </TooltipProvider>,
    );
    expect(screen.getByText('Docker Engine Not Connected')).toBeInTheDocument();
    expect(screen.getByText('npm run sut:up')).toBeInTheDocument();
  });

  it('renders container topology cards with CPU, memory, and OOM badge', () => {
    const containers: ContainerSnapshot[] = [
      {
        id: '112233445566',
        name: 'sut-api',
        service: 'sut-api',
        image: 'containerguard-sut-api:latest',
        state: 'running',
        health: 'healthy',
        restartCount: 2,
        oomKilled: true,
        exitCode: 137,
        cpuPercent: 18.4,
        memoryUsageMb: 192,
        memoryLimitMb: 256,
        memoryPercent: 75,
        startedAt: '2026-12-14T10:00:00.000Z',
        timestamp: '2026-12-14T10:01:00.000Z',
      },
    ];

    render(
      <TooltipProvider>
        <TopologyGrid connected={true} error={null} containers={containers} />
      </TooltipProvider>,
    );
    expect(screen.getByText('sut-api')).toBeInTheDocument();
    expect(screen.getByText('Restarts: 2')).toBeInTheDocument();
    expect(screen.getByText('OOM')).toBeInTheDocument();
  });

  it('renders Recharts TelemetryCharts for live telemetry points', () => {
    const points: TelemetryPoint[] = [
      {
        secondOffset: 0,
        timestamp: '2026-12-14T10:00:00.000Z',
        phase: 'BASELINE',
        rps: 25,
        success2xx: 25,
        error5xx: 0,
        networkErrors: 0,
        p50Ms: 10,
        p95Ms: 22,
        p99Ms: 30,
        targetCpuPercent: 15,
        targetMemoryPercent: 40,
      },
      {
        secondOffset: 1,
        timestamp: '2026-12-14T10:00:01.000Z',
        phase: 'FAULT_INJECTED',
        rps: 20,
        success2xx: 12,
        error5xx: 8,
        networkErrors: 0,
        p50Ms: 35,
        p95Ms: 180,
        p99Ms: 250,
        targetCpuPercent: 42,
        targetMemoryPercent: 68,
      },
    ];

    render(<TelemetryCharts points={points} events={[]} />);
    expect(screen.getByRole('img', { name: 'Throughput & Error Rate' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'p95 Latency & Memory Usage' })).toBeInTheDocument();
  });
});
