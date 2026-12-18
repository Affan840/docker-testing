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
import { toast } from 'sonner';
import { useLiveTelemetry } from '@/app/providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { apiClient } from '@/lib/apiClient';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { href: '/', label: 'Overview', icon: Activity },
  { href: '/scenarios', label: 'Chaos Lab', icon: FlaskConical },
  { href: '/runs', label: 'Run History', icon: History },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { socketConnected, dockerStatus, activeState } = useLiveTelemetry();
  const [aborting, setAborting] = useState(false);
  const [isDark, setIsDark] = useState(false);

  const toggleTheme = (): void => {
    const nextDark = !document.documentElement.classList.contains('dark');
    document.documentElement.classList.toggle('dark', nextDark);
    window.localStorage.setItem('cg-theme', nextDark ? 'dark' : 'light');
    setIsDark(nextDark);
  };

  const handleAbort = async (): Promise<void> => {
    setAborting(true);
    try {
      await apiClient.abortActiveRun();
      toast.warning('Abort requested — restoring containers to healthy state');
    } catch (err) {
      toast.error((err as Error).message || 'Failed to abort active run');
    } finally {
      setAborting(false);
    }
  };

  const isRunning = activeState?.status === 'RUNNING' && activeState.phase !== 'COMPLETED';
  const containers = dockerStatus?.containers ?? [];

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Left Navigation Rail (Desktop — fixed, non-scrolling) */}
      <aside className="hidden w-60 flex-col justify-between overflow-hidden border-r border-[var(--border-default)] bg-[var(--bg-surface)] lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex">
        <div className="p-4">
          <Link href="/" className="flex items-center gap-2.5 px-2 py-1.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)] text-white shadow-xs">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                ContainerGuard
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Reliability Lab
              </div>
            </div>
          </Link>

          <nav className="mt-6 space-y-1" aria-label="Primary navigation">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active =
                href === '/' ? pathname === '/' : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]',
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Cluster Quick-Status Footer */}
        <div className="border-t border-[var(--border-default)] p-4">
          <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-[var(--text-muted)]">
            <span>Cluster Nodes</span>
            <span>{dockerStatus?.connected ? `v${dockerStatus.engineVersion}` : 'Offline'}</span>
          </div>
          <div className="space-y-1.5">
            {containers.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No active SUT nodes</p>
            ) : (
              containers.map((c) => {
                const ok =
                  c.state === 'running' &&
                  (c.health === 'healthy' || c.health === 'none');
                return (
                  <div
                    key={c.id}
                    className="flex items-center justify-between text-xs"
                  >
                    <span className="font-mono text-[var(--text-secondary)]">
                      {c.service}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                      <span
                        className={cn(
                          'h-2 w-2 rounded-full',
                          ok
                            ? 'bg-emerald-500'
                            : c.state === 'paused' || c.health === 'starting'
                              ? 'bg-amber-500'
                              : 'bg-rose-500',
                        )}
                      />
                      {c.health !== 'none' ? c.health : c.state}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-h-screen min-w-0 flex-1 flex-col lg:pl-60">
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-30 border-b border-[var(--border-default)] bg-[var(--bg-surface)]/95 backdrop-blur-sm">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            {/* Mobile Brand + Nav */}
            <div className="flex items-center gap-3 lg:hidden">
              <Link href="/" className="flex items-center gap-2 font-semibold text-sm">
                <ShieldCheck className="h-4 w-4 text-[var(--accent)]" />
                <span>ContainerGuard</span>
              </Link>
              <nav className="flex items-center gap-1" aria-label="Mobile navigation">
                {NAV_ITEMS.map(({ href, label }) => {
                  const active =
                    href === '/' ? pathname === '/' : pathname.startsWith(href);
                  return (
                    <Link
                      key={href}
                      href={href}
                      className={cn(
                        'rounded-md px-2.5 py-1 text-xs font-medium',
                        active
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'text-[var(--text-secondary)]',
                      )}
                    >
                      {label}
                    </Link>
                  );
                })}
              </nav>
            </div>

            <div className="hidden items-center gap-2 text-xs text-[var(--text-secondary)] lg:flex">
              <span
                className={cn(
                  'h-2 w-2 rounded-full',
                  socketConnected ? 'bg-emerald-500' : 'bg-amber-500',
                )}
              />
              <span>
                {socketConnected ? 'Telemetry stream live (1 Hz)' : 'Connecting telemetry stream...'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {isRunning && (
                <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 dark:border-blue-500/30 dark:bg-blue-500/15">
                  <StatusBadge label={activeState.phase} tone="info" />
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={() => void handleAbort()}
                    disabled={aborting}
                    className="h-7 px-2.5 text-xs"
                  >
                    <OctagonX className="h-3.5 w-3.5" />
                    <span>{aborting ? 'Aborting...' : 'Abort & Recover'}</span>
                  </Button>
                </div>
              )}

              <Badge variant={dockerStatus?.connected ? 'success' : 'danger'}>
                {dockerStatus?.connected
                  ? `Docker ${dockerStatus.engineVersion ?? 'Connected'}`
                  : 'Docker Offline'}
              </Badge>

              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={toggleTheme}
                aria-label="Toggle color theme"
                className="h-8 w-8"
              >
                {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}
