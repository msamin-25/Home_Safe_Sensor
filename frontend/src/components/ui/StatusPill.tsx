import { cn } from './cn';
import { Icon, type IconName } from './Icon';

export type Pill = 'idle' | 'cooking' | 'attention' | 'offline' | 'check';

const map: Record<Pill, { icon: IconName; cls: string; label: string }> = {
  idle: { icon: 'checkCircle', cls: 'bg-ok-soft text-ok border-ok/35', label: 'Idle' },
  cooking: { icon: 'pot', cls: 'bg-heat-1-soft text-heat-1 border-heat-1/35', label: 'Cooking' },
  attention: { icon: 'attention', cls: 'bg-heat-3-soft text-heat-3 border-heat-3/40', label: 'Attention' },
  offline: { icon: 'wifiOff', cls: 'bg-slate-soft text-slate border-slate/35', label: 'Offline' },
  check: { icon: 'sensor', cls: 'bg-info-soft text-info border-info/35', label: 'Needs a check' },
};

/** Status is always icon + label + colour, never colour alone. */
export function StatusPill({ status, label, size = 'md', className }: { status: Pill; label?: string; size?: 'md' | 'lg'; className?: string }) {
  const m = map[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border-2 font-bold',
        size === 'lg' ? 'px-4 py-1.5 text-[1rem]' : 'px-3 py-0.5 text-[0.9rem]',
        m.cls,
        className,
      )}
    >
      <Icon name={m.icon} size={size === 'lg' ? 20 : 17} />
      <span>{label ?? m.label}</span>
    </span>
  );
}
