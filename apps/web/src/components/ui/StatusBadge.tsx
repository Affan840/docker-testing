import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  PauseCircle,
  Skull,
  XCircle,
} from 'lucide-react';

type BadgeTone = 'emerald' | 'amber' | 'rose' | 'sky' | 'slate';

const TONE_CLASSES: Record<BadgeTone, string> = {
  emerald: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  amber: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  rose: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
  sky: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
  slate: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
};

function resolveTone(value: string): BadgeTone {
  const upper = value.toUpperCase();
  if (['HEALTHY', 'RUNNING', 'PASSED', 'CONNECTED'].includes(upper)) return 'emerald';
  if (['PAUSED', 'STARTING', 'DEGRADED', 'RECOVERING', 'ABORTED'].includes(upper))
    return 'amber';
  if (['UNHEALTHY', 'EXITED', 'DEAD', 'FAILED', 'ERROR', 'OOM'].includes(upper))
    return 'rose';
  if (['BASELINE', 'FAULT_INJECTED', 'PREFLIGHT', 'COOLDOWN'].includes(upper))
    return 'sky';
  return 'slate';
}

function renderIcon(value: string) {
  const upper = value.toUpperCase();
  if (['HEALTHY', 'RUNNING', 'PASSED', 'CONNECTED'].includes(upper)) {
    return <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  if (['PAUSED', 'DEGRADED', 'ABORTED'].includes(upper)) {
    return <PauseCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  if (['FAILED', 'ERROR', 'UNHEALTHY', 'EXITED', 'DEAD'].includes(upper)) {
    return <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  if (upper === 'OOM') {
    return <Skull className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  if (upper === 'FAULT_INJECTED') {
    return <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  return <Activity className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
}

export function StatusBadge({
  label,
  tone,
}: {
  label: string;
  tone?: BadgeTone;
}) {
  const resolved = tone ?? resolveTone(label);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-wide ${TONE_CLASSES[resolved]}`}
    >
      {renderIcon(label)}
      <span>{label}</span>
    </span>
  );
}
