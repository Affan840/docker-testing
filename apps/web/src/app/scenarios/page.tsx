'use client';

import type { ScenarioDefinition } from '@containerguard/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Play, ShieldAlert, Target } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useLiveTelemetry } from '@/app/providers';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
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
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const scenariosQuery = useQuery({
    queryKey: ['scenarios'],
    queryFn: () => apiClient.getScenarios(),
  });

  const runMutation = useMutation({
    mutationFn: (vars: { id: string; targetRps: number }) =>
      apiClient.runScenario(vars.id, { targetRps: vars.targetRps }),
    onSuccess: () => {
      setPendingScenario(null);
      setErrorMessage(null);
      router.push('/');
    },
    onError: (err) => {
      setErrorMessage((err as Error).message);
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
          <h1 className="text-xl font-semibold tracking-tight">Chaos Lab</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Select a reliability hypothesis to inject controlled faults and measure recovery against SLA budgets.
          </p>
        </div>
        {isBusy && (
          <StatusBadge label={`Active Run: ${activeState.phase}`} tone="sky" />
        )}
      </div>

      {errorMessage && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {errorMessage}
        </div>
      )}

      {/* Category Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              selectedCategory === cat
                ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {cat === 'ALL' ? 'All Scenarios' : formatCategoryLabel(cat)}
          </button>
        ))}
      </div>

      {scenariosQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-56 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((scenario) => (
            <article
              key={scenario.id}
              className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] text-sky-400">
                    {formatCategoryLabel(scenario.category)}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--text-muted)]">
                    <Target className="h-3.5 w-3.5" />
                    {scenario.targetService}
                  </span>
                </div>

                <h2 className="mt-3 text-base font-semibold text-[var(--text-primary)]">
                  {scenario.title}
                </h2>
                <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                  {scenario.description}
                </p>

                <div className="mt-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs">
                  <div className="font-semibold text-[var(--text-primary)]">
                    Hypothesis
                  </div>
                  <p className="mt-1 text-[var(--text-secondary)]">
                    {scenario.hypothesis}
                  </p>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                  <div className="rounded-lg bg-[var(--bg-elevated)] px-2.5 py-2">
                    <div className="text-[10px] text-[var(--text-muted)]">Max MTTR</div>
                    <div className="mt-0.5 font-semibold">
                      {formatMs(scenario.slaThresholds.maxMttrMs)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-elevated)] px-2.5 py-2">
                    <div className="text-[10px] text-[var(--text-muted)]">Min Avail</div>
                    <div className="mt-0.5 font-semibold">
                      {scenario.slaThresholds.minAvailabilityPct}%
                    </div>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-elevated)] px-2.5 py-2">
                    <div className="text-[10px] text-[var(--text-muted)]">Max p95</div>
                    <div className="mt-0.5 font-semibold">
                      {formatMs(scenario.slaThresholds.maxP95LatencyMs)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
                <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--text-muted)]">
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                  {scenario.faultType}
                </span>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setTargetRpsOverride(scenario.loadProfile.targetRps);
                    setPendingScenario(scenario);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Run Experiment</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmModal
        open={pendingScenario !== null}
        title={`Run "${pendingScenario?.title ?? ''}"?`}
        description={`This will inject ${pendingScenario?.faultType ?? ''} against "${pendingScenario?.targetService ?? ''}" while sending live load. Automatic cleanup runs when finished.`}
        confirmLabel="Inject Fault & Run"
        isSubmitting={runMutation.isPending}
        onCancel={() => setPendingScenario(null)}
        onConfirm={() => {
          if (!pendingScenario) return;
          runMutation.mutate({
            id: pendingScenario.id,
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
            className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-sm text-[var(--text-primary)]"
          />
        </label>
      </ConfirmModal>
    </div>
  );
}
