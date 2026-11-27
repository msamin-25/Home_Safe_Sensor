import { EmptyState, Icon, cn, type IconName } from '@/components/ui';
import type { EventOut } from '@/lib/api';
import { relativeTime } from '@/lib/format';

const KIND_ICON: Record<string, IconName> = {
  cooking_started: 'pot',
  cooking_ended: 'cooling',
  alert_local: 'chime',
  alert_family: 'phone',
  alert_acknowledged: 'check',
  alert_resolved: 'checkCircle',
  alert_rearmed: 'clock',
  sensor_fault: 'sensor',
  sensor_recovered: 'sensor',
  device_offline: 'wifiOff',
  device_online: 'wifi',
  device_unplugged: 'plug',
  battery_low: 'battery',
  test_alert: 'bell',
  device_claimed: 'qr',
  consent_recorded: 'heart',
  feedback: 'info',
  lost_contact: 'wifiOff',
};

const SEVERITY: Record<string, string> = {
  info: 'bg-surface-2 text-muted',
  attention: 'bg-heat-3-soft text-heat-3',
  resolved: 'bg-ok-soft text-ok',
};

/** Cooking *events* in plain language, never minute-by-minute tracking. */
export function Timeline({ events }: { events: EventOut[] }) {
  if (!events.length) {
    return (
      <EmptyState icon="clock" title="Nothing yet">
        Cooking events will show up here, like &ldquo;Stove got hot at 5:12 pm. Dad was in the kitchen.&rdquo;
      </EmptyState>
    );
  }
  return (
    <ol className="grid grid-cols-1 gap-1" aria-label="Recent events" data-testid="timeline">
      {events.map((e) => (
        <li key={e.id} className="flex gap-3 rounded-md px-1 py-2.5">
          <span className={cn('mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full', SEVERITY[e.severity] ?? SEVERITY.info)}>
            <Icon name={KIND_ICON[e.kind] ?? 'info'} size={18} />
          </span>
          <div className="min-w-0">
            <p>{e.text}</p>
            <p className="text-[0.85rem] text-muted">
              <time dateTime={e.ts}>{relativeTime(e.ts)}</time>
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
