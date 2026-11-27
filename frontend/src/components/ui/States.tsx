import type { ReactNode } from 'react';
import { Button } from './Button';
import { cn } from './cn';
import { Icon, type IconName } from './Icon';

export function Skeleton({ className, label = 'Loading' }: { className?: string; label?: string }) {
  return (
    <div role="status" aria-live="polite" className={cn('animate-pulse rounded-md bg-surface-3', className)}>
      <span className="sr-only">{label}…</span>
    </div>
  );
}

function StateBox({ icon, title, children, action, tone }: { icon: IconName; title: string; children?: ReactNode; action?: ReactNode; tone: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border px-6 py-10 text-center">
      <span className={cn('inline-flex h-14 w-14 items-center justify-center rounded-full', tone)}>
        <Icon name={icon} size={28} />
      </span>
      <p className="text-[1.1rem] font-bold">{title}</p>
      {children ? <div className="max-w-prose text-muted">{children}</div> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function EmptyState({ icon = 'sparkle', title, children, action }: { icon?: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return <StateBox icon={icon} title={title} action={action} tone="bg-surface-2 text-muted">{children}</StateBox>;
}

export function ErrorState({ title = "Something didn't load", children, onRetry }: { title?: string; children?: ReactNode; onRetry?: () => void }) {
  return (
    <div role="alert">
      <StateBox icon="attention" title={title} tone="bg-heat-2-soft text-heat-2" action={onRetry ? <Button variant="secondary" icon="reset" onClick={onRetry}>Try again</Button> : undefined}>
        {children ?? 'Please check your connection and try again.'}
      </StateBox>
    </div>
  );
}

export function OfflineState({ title = "Can't reach StillHot right now", children, action }: { title?: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <StateBox icon="wifiOff" title={title} tone="bg-slate-soft text-slate" action={action}>
      {children ?? 'The app will update by itself when the connection is back.'}
    </StateBox>
  );
}
