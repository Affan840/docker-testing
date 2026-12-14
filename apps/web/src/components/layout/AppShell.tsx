'use client';

import {
  Activity,
  FlaskConical,
  History,
  Moon,
  OctagonX,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { useLiveTelemetry } from '@/app/providers';
import { apiClient } from '@/lib/apiClient';
import { StatusBadge } from '@/components/ui/StatusBadge';

const NAV_ITEMS = [
  { href: '/', label: 'Live Console', icon: Activity },
  { href: '/scenarios', label: 'Chaos Lab', icon: FlaskConical },
  { href: '/runs', label: 'Run History', icon: History },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { socketConnected, dockerStatus, activeState } = useLiveTelemetry();
  const [aborting, setAborting] = useState(false);
  const [isLight, setIsLight] = useState(false);

  const toggleTheme = (): void => {
    const next = !document.documentElement.classList.contains('light');
    document.documentElement.classList.toggle('light', next);
    window.localStorage.setItem('cg-theme', next ? 'light' : 'dark');
    setIsLight(next);
  };

  const handleAbort = async (): Promise<void> => {
    setAborting(true);
    try {
      await apiClient.abortActiveRun();
    } finally {
      setAborting(false);
    }
  };

  const isRunning = activeState?.status === 'RUNNING' && activeState.phase !== 'COMPLETED';

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top Status Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/30">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold tracking-tight">
                  ContainerGuard
                </span>
                <span className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                  SRE v1.0
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Docker Reliability &amp; Chaos Verification
              </p>
            </div>
          </div>

          <nav className="flex items-center gap-1" aria-label="Primary navigation">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active =
                href === '/' ? pathname === '/' : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/30'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5">
            {isRunning && (
              <div className="flex items-center gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1">
                <StatusBadge label={activeState.phase} tone="sky" />
                <button
                  type="button"
                  onClick={() => void handleAbort()}
                  disabled={aborting}
                  className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-2 py-0.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/30 disabled:opacity-50"
                >
                  <OctagonX className="h-3.5 w-3.5" />
                  <span>{aborting ? 'Aborting...' : 'Abort & Recover'}</span>
                </button>
              </div>
            )}

            <StatusBadge
              label={
                dockerStatus?.connected
                  ? `Docker ${dockerStatus.engineVersion ?? 'Ready'}`
                  : 'Docker Offline'
              }
              tone={dockerStatus?.connected ? 'emerald' : 'rose'}
            />

            <span
              className={`h-2.5 w-2.5 rounded-full ${
                socketConnected ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
              title={socketConnected ? 'Live stream connected' : 'Reconnecting stream'}
              aria-label={socketConnected ? 'Stream connected' : 'Stream disconnected'}
            />

            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              aria-label="Toggle color theme"
            >
              {isLight ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
