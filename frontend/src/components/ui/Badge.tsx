import type { ReactNode } from 'react';
import { cn } from './cn';
import { Icon, type IconName } from './Icon';

export type BadgeTone = 'neutral' | 'primary' | 'ok' | 'info' | 'slate' | 'heat-1' | 'heat-2' | 'heat-3' | 'heat-4';

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-surface-2 text-text border-border',
  primary: 'bg-primary-soft text-primary border-primary/30',
  ok: 'bg-ok-soft text-ok border-ok/30',
  info: 'bg-info-soft text-info border-info/30',
  slate: 'bg-slate-soft text-slate border-slate/30',
  'heat-1': 'bg-heat-1-soft text-heat-1 border-heat-1/30',
  'heat-2': 'bg-heat-2-soft text-heat-2 border-heat-2/30',
  'heat-3': 'bg-heat-3-soft text-heat-3 border-heat-3/30',
  'heat-4': 'bg-heat-4-soft text-heat-4 border-heat-4/30',
};

export function Badge({ tone = 'neutral', icon, children, className }: { tone?: BadgeTone; icon?: IconName; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-[0.85rem] font-bold leading-tight', tones[tone], className)}>
      {icon ? <Icon name={icon} size={16} /> : null}
      {children}
    </span>
  );
}

/** Shown wherever a device, number or message is simulated. Honesty rule. */
export function SimulatedBadge({ label = 'Simulated device', className }: { label?: string; className?: string }) {
  return (
    <Badge tone="info" icon="sparkle" className={className}>
      {label}
    </Badge>
  );
}

/** Every cost, threshold or projection carries this. */
export function EstimateBadge({ label = 'Directional estimate', className }: { label?: string; className?: string }) {
  return (
    <Badge tone="slate" icon="info" className={className}>
      {label}
    </Badge>
  );
}
