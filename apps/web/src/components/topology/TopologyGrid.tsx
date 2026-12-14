'use client';

import type { ContainerSnapshot } from '@containerguard/shared';
import { Box, Cpu, HardDrive, RotateCw, Skull, Terminal } from 'lucide-react';
import { useState } from 'react';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { apiClient } from '@/lib/apiClient';

interface TopologyGridProps {
  connected: boolean;
  error: string | null;
  containers: ContainerSnapshot[];
  onRecovered?: () => void;
}

export function TopologyGrid({
  connected,
  error,
  containers,
  onRecovered,
}: TopologyGridProps) {
  const [recoveringService, setRecoveringService] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleRecover = async (service: string): Promise<void> => {
    setRecoveringService(service);
    setActionError(null);
    try {
      await apiClient.recoverContainer(service);
      onRecovered?.();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setRecoveringService(null);
    }
  };

  if (!connected) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Terminal className="mt-0.5 h-5 w-5 text-rose-400" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Docker Engine Not Connected
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {error ?? 'Start Docker Desktop and bring up the target stack to begin live testing.'}
              </p>
            </div>
          </div>
          <code className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs text-sky-300">
            npm run sut:up
          </code>
        </div>
      </div>
    );
  }

  if (containers.length === 0) {
    return (
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              No SUT Containers Detected
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Docker Engine is running, but the System Under Test stack has not been started yet.
            </p>
          </div>
          <code className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs text-sky-300">
            npm run sut:up
          </code>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {actionError && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {actionError}
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {containers.map((c) => {
          const isRecovering = recoveringService === c.service;
          const memBarWidth = Math.min(100, Math.max(0, c.memoryPercent));
          return (
            <article
              key={c.id}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-sky-500/40"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--bg-elevated)] text-sky-400">
                    <Box className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="font-mono text-sm font-semibold text-[var(--text-primary)]">
                      {c.service}
                    </h3>
                    <p className="font-mono text-[11px] text-[var(--text-muted)]">
                      {c.id}
                    </p>
                  </div>
                </div>
                <StatusBadge
                  label={c.health !== 'none' ? c.health : c.state}
                />
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg bg-[var(--bg-elevated)] px-2.5 py-2">
                  <div className="flex items-center gap-1 text-[var(--text-muted)]">
                    <Cpu className="h-3.5 w-3.5" />
                    <span>CPU</span>
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                    {c.cpuPercent.toFixed(1)}%
                  </div>
                </div>

                <div className="rounded-lg bg-[var(--bg-elevated)] px-2.5 py-2">
                  <div className="flex items-center gap-1 text-[var(--text-muted)]">
                    <HardDrive className="h-3.5 w-3.5" />
                    <span>Memory</span>
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                    {c.memoryUsageMb.toFixed(0)}
                    <span className="text-xs font-normal text-[var(--text-muted)]">
                      /{c.memoryLimitMb > 0 ? `${c.memoryLimitMb.toFixed(0)}MB` : '—'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-3">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                  <div
                    className={`h-full transition-all duration-300 ${
                      memBarWidth > 85
                        ? 'bg-rose-500'
                        : memBarWidth > 65
                          ? 'bg-amber-400'
                          : 'bg-sky-400'
                    }`}
                    style={{ width: `${memBarWidth}%` }}
                  />
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-xs">
                <div className="flex items-center gap-2 font-mono text-[var(--text-secondary)]">
                  <span>Restarts: {c.restartCount}</span>
                  {c.oomKilled && (
                    <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                      <Skull className="h-3 w-3" />
                      OOM
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void handleRecover(c.service)}
                  disabled={isRecovering}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-50"
                  title={`Restart & recover ${c.service}`}
                >
                  <RotateCw
                    className={`h-3 w-3 ${isRecovering ? 'animate-spin' : ''}`}
                  />
                  <span>Recover</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
