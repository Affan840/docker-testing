import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  PauseCircle,
  Skull,
  XCircle,
} from 'lucide-react';
import { Badge, type BadgeProps } from '@/components/ui/badge';

type Tone = NonNullable<BadgeProps['variant']>;

const LEGACY_TONE_MAP: Record<string, Tone> = {
  emerald: 'success',
  amber: 'warning',
  rose: 'danger',
  sky: 'info',
  slate: 'default',
  success: 'success',
  warning: 'warning',
  danger: 'danger',
  info: 'info',
  default: 'default',
};

function resolveVariant(value: string): Tone {
  const upper = value.toUpperCase();
  if (['HEALTHY', 'RUNNING', 'PASSED', 'CONNECTED'].includes(upper)) return 'success';
  if (['PAUSED', 'STARTING', 'DEGRADED', 'RECOVERING', 'ABORTED'].includes(upper))
    return 'warning';
  if (['UNHEALTHY', 'EXITED', 'DEAD', 'FAILED', 'ERROR', 'OOM'].includes(upper))
    return 'danger';
  if (['BASELINE', 'FAULT_INJECTED', 'PREFLIGHT', 'COOLDOWN'].includes(upper))
    return 'info';
  return 'default';
}

function renderIcon(value: string) {
  const upper = value.toUpperCase();
  if (['HEALTHY', 'RUNNING', 'PASSED', 'CONNECTED'].includes(upper)) {
    return <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  if (['PAUSED', 'DEGRADED', 'ABORTED', 'STARTING'].includes(upper)) {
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
  tone?: string;
}) {
  const variant = tone ? (LEGACY_TONE_MAP[tone] ?? resolveVariant(label)) : resolveVariant(label);
  return (
    <Badge variant={variant}>
      {renderIcon(label)}
      <span>{label}</span>
    </Badge>
  );
}
