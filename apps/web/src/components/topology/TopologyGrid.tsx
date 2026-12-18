'use client';

import type { ContainerSnapshot } from '@containerguard/shared';
import { Box, RotateCw, Skull, Terminal } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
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

  const handleRecover = async (service: string): Promise<void> => {
    setRecoveringService(service);
    try {
      await apiClient.recoverContainer(service);
      toast.success(`Recovered ${service}`);
      onRecovered?.();
    } catch (err) {
      toast.error((err as Error).message || `Failed to recover ${service}`);
    } finally {
      setRecoveringService(null);
    }
  };

  if (!connected) {
    return (
      <Card className="border-rose-200 bg-rose-50/70 dark:border-rose-500/30 dark:bg-rose-500/10">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
          <div className="flex items-start gap-3">
            <Terminal className="mt-0.5 h-5 w-5 text-rose-600 dark:text-rose-400" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Docker Engine Not Connected
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                {error ?? 'Start Docker Desktop and bring up the target stack to begin live testing.'}
              </p>
            </div>
          </div>
          <code className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)]">
            npm run sut:up
          </code>
        </CardContent>
      </Card>
    );
  }

  if (containers.length === 0) {
    return (
      <Card className="border-amber-200 bg-amber-50/70 dark:border-amber-500/30 dark:bg-amber-500/10">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              No SUT Containers Detected
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Docker Engine is running, but the System Under Test stack has not been started yet.
            </p>
          </div>
          <code className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)]">
            npm run sut:up
          </code>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {containers.map((c) => {
        const isRecovering = recoveringService === c.service;
        const memBarWidth = Math.min(100, Math.max(0, c.memoryPercent));
        const memBarTone =
          memBarWidth > 85
            ? 'bg-rose-500'
            : memBarWidth > 65
              ? 'bg-amber-500'
              : 'bg-[var(--accent)]';

        return (
          <Card key={c.id} className="transition-colors hover:border-[var(--border-strong)]">
            <CardContent className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-muted)] text-[var(--text-secondary)]">
                    <Box className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="font-mono text-sm font-semibold text-[var(--text-primary)]">
                      {c.service}
                    </h3>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <p className="cursor-default font-mono text-[11px] text-[var(--text-muted)]">
                          {c.id}
                        </p>
                      </TooltipTrigger>
                      <TooltipContent>{c.image}</TooltipContent>
                    </Tooltip>
                  </div>
                </div>
                <StatusBadge label={c.health !== 'none' ? c.health : c.state} />
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[var(--border-default)] pt-3 text-xs">
                <div>
                  <span className="text-[var(--text-muted)]">CPU</span>
                  <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                    {c.cpuPercent.toFixed(1)}%
                  </div>
                </div>
                <div>
                  <span className="text-[var(--text-muted)]">Memory</span>
                  <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                    {c.memoryUsageMb.toFixed(0)}
                    <span className="text-xs font-normal text-[var(--text-muted)]">
                      /{c.memoryLimitMb > 0 ? `${c.memoryLimitMb.toFixed(0)}MB` : '—'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-2.5">
                <Progress value={memBarWidth} indicatorClassName={memBarTone} />
              </div>

              <div className="mt-3.5 flex items-center justify-between border-t border-[var(--border-default)] pt-3 text-xs">
                <div className="flex items-center gap-2 font-mono text-[var(--text-secondary)]">
                  <span>Restarts: {c.restartCount}</span>
                  {c.oomKilled && (
                    <Badge variant="danger" className="px-1.5 py-0 text-[10px]">
                      <Skull className="h-3 w-3" />
                      OOM
                    </Badge>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleRecover(c.service)}
                  disabled={isRecovering}
                  className="h-7 px-2.5 text-xs"
                  title={`Restart & recover ${c.service}`}
                >
                  <RotateCw
                    className={`h-3 w-3 ${isRecovering ? 'animate-spin' : ''}`}
                  />
                  <span>Recover</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
