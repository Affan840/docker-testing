'use client';

import type { ScenarioDefinition } from '@containerguard/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Play, ShieldAlert, Target } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useLiveTelemetry } from '@/app/providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { apiClient } from '@/lib/apiClient';
import { formatCategoryLabel, formatMs } from '@/lib/formatters';

export default function ChaosLabPage() {
  const router = useRouter();
  const { activeState } = useLiveTelemetry();
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [pendingScenario, setPendingScenario] = useState<ScenarioDefinition | null>(
    null,
  );
  const [targetRpsOverride, setTargetRpsOverride] = useState<number>(25);

  const scenariosQuery = useQuery({
    queryKey: ['scenarios'],
    queryFn: () => apiClient.getScenarios(),
  });

  const runMutation = useMutation({
    mutationFn: (vars: { id: string; title: string; targetRps: number }) =>
      apiClient.runScenario(vars.id, { targetRps: vars.targetRps }),
    onSuccess: (_data, vars) => {
      toast.success(`Started "${vars.title}"`);
      setPendingScenario(null);
      router.push('/');
    },
    onError: (err) => {
      toast.error((err as Error).message || 'Failed to start scenario');
      setPendingScenario(null);
    },
  });

  const scenarios = useMemo(
    () => scenariosQuery.data?.scenarios ?? [],
    [scenariosQuery.data],
  );
  const categories = useMemo(
    () => ['ALL', ...Array.from(new Set(scenarios.map((s) => s.category)))],
    [scenarios],
  );
  const filtered = useMemo(
    () =>
      selectedCategory === 'ALL'
        ? scenarios
        : scenarios.filter((s) => s.category === selectedCategory),
    [scenarios, selectedCategory],
  );

  const isBusy =
    activeState?.status === 'RUNNING' && activeState.phase !== 'COMPLETED';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Chaos Lab
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Select a reliability hypothesis to inject controlled faults and validate SLA recovery budgets.
          </p>
        </div>
        {isBusy && (
          <StatusBadge label={`Running: ${activeState.phase}`} tone="info" />
        )}
      </div>

      <Tabs value={selectedCategory} onValueChange={setSelectedCategory}>
        <TabsList className="flex h-auto flex-wrap justify-start">
          {categories.map((cat) => (
            <TabsTrigger key={cat} value={cat}>
              {cat === 'ALL' ? 'All Scenarios' : formatCategoryLabel(cat)}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {scenariosQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-56 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((scenario) => (
            <Card key={scenario.id} className="flex flex-col justify-between">
              <CardContent className="flex h-full flex-col justify-between p-5">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="info">
                      {formatCategoryLabel(scenario.category)}
                    </Badge>
                    <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--text-muted)]">
                      <Target className="h-3.5 w-3.5" />
                      {scenario.targetService}
                    </span>
                  </div>

                  <h2 className="mt-3 text-base font-semibold text-[var(--text-primary)]">
                    {scenario.title}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">
                    {scenario.description}
                  </p>

                  <div className="mt-4 rounded-lg border border-[var(--border-default)] bg-[var(--bg-muted)]/60 p-3 text-xs">
                    <div className="font-semibold text-[var(--text-primary)]">
                      Hypothesis
                    </div>
                    <p className="mt-1 text-[var(--text-secondary)]">
                      {scenario.hypothesis}
                    </p>
                  </div>

                  <div className="mt-4 grid grid-cols-3 divide-x divide-[var(--border-default)] rounded-lg border border-[var(--border-default)] font-mono text-xs tabular-nums">
                    <div className="px-3 py-2">
                      <div className="text-[10px] text-[var(--text-muted)]">Max MTTR</div>
                      <div className="mt-0.5 font-semibold text-[var(--text-primary)]">
                        {formatMs(scenario.slaThresholds.maxMttrMs)}
                      </div>
                    </div>
                    <div className="px-3 py-2">
                      <div className="text-[10px] text-[var(--text-muted)]">Min Avail</div>
                      <div className="mt-0.5 font-semibold text-[var(--text-primary)]">
                        {scenario.slaThresholds.minAvailabilityPct}%
                      </div>
                    </div>
                    <div className="px-3 py-2">
                      <div className="text-[10px] text-[var(--text-muted)]">Max p95</div>
                      <div className="mt-0.5 font-semibold text-[var(--text-primary)]">
                        {formatMs(scenario.slaThresholds.maxP95LatencyMs)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-[var(--border-default)] pt-4">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--text-muted)]">
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                    {scenario.faultType}
                  </span>

                  <Button
                    type="button"
                    size="sm"
                    disabled={isBusy}
                    onClick={() => {
                      setTargetRpsOverride(scenario.loadProfile.targetRps);
                      setPendingScenario(scenario);
                    }}
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Run Experiment</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <ConfirmModal
        open={pendingScenario !== null}
        title={`Run "${pendingScenario?.title ?? ''}"?`}
        description={`This will inject ${pendingScenario?.faultType ?? ''} against "${pendingScenario?.targetService ?? ''}" under live HTTP load. Automatic recovery runs at completion.`}
        confirmLabel="Inject Fault & Run"
        isSubmitting={runMutation.isPending}
        onCancel={() => setPendingScenario(null)}
        onConfirm={() => {
          if (!pendingScenario) return;
          runMutation.mutate({
            id: pendingScenario.id,
            title: pendingScenario.title,
            targetRps: targetRpsOverride,
          });
        }}
      >
        <label className="block text-xs font-medium text-[var(--text-secondary)]">
          Target Load (requests/sec)
          <input
            type="number"
            min={5}
            max={200}
            value={targetRpsOverride}
            onChange={(e) => setTargetRpsOverride(Number(e.target.value) || 25)}
            className="mt-1.5 w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          />
        </label>
      </ConfirmModal>
    </div>
  );
}
