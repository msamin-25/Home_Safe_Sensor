import type { ReactNode } from 'react';
import { cn } from './cn';
import { Icon, type IconName } from './Icon';

export type CalloutTone = 'info' | 'ok' | 'warm' | 'attention' | 'simulated' | 'offline';

const tones: Record<CalloutTone, { cls: string; icon: IconName }> = {
  info: { cls: 'bg-info-soft border-info/40 text-text', icon: 'info' },
  ok: { cls: 'bg-ok-soft border-ok/40 text-text', icon: 'checkCircle' },
  warm: { cls: 'bg-heat-1-soft border-heat-1/40 text-text', icon: 'waves' },
  attention: { cls: 'bg-heat-3-soft border-heat-3/45 text-text', icon: 'attention' },
  simulated: { cls: 'bg-primary-soft border-primary/35 text-text', icon: 'sparkle' },
  offline: { cls: 'bg-slate-soft border-slate/40 text-text', icon: 'wifiOff' },
};

export function Callout({ tone = 'info', title, children, action, className, role }: { tone?: CalloutTone; title?: ReactNode; children?: ReactNode; action?: ReactNode; className?: string; role?: 'status' | 'alert' }) {
  const t = tones[tone];
  return (
    <div role={role} className={cn('flex gap-3 rounded-lg border-2 p-4', t.cls, className)}>
      <Icon name={t.icon} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-bold">{title}</p> : null}
        {children ? <div className={cn(title && 'mt-0.5', 'text-[0.98rem]')}>{children}</div> : null}
        {action ? <div className="mt-3">{action}</div> : null}
      </div>
    </div>
  );
}
