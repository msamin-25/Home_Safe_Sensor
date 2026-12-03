import { Badge, Card, Icon, SimulatedBadge, StatusPill } from '@/components/ui';
import type { DeviceOut } from '@/lib/api';
import { relativeTime } from '@/lib/format';

export function DeviceCard({ device, onTest, testing }: { device: DeviceOut; onTest?: () => void; testing?: boolean }) {
  return (
    <Card as="article" aria-label={`${device.name}: ${device.status_label}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2.5 text-[1.15rem]">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-primary-soft text-primary" aria-hidden>
              <Icon name="sensor" />
            </span>
            {device.name}
          </h3>
          <p className="mt-1 text-[0.95rem] text-muted">
            {device.last_seen_at ? `Checked in ${relativeTime(device.last_seen_at)}` : 'Not connected yet'}
          </p>
        </div>
        <StatusPill status={device.status} label={device.status_label} size="lg" />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {device.simulated ? <SimulatedBadge /> : null}
        <Badge tone="neutral" icon={device.connectivity === 'lte-m' ? 'signal' : 'wifi'}>
          {device.connectivity === 'lte-m' ? 'Cellular (alert plan)' : 'Wi-Fi'}
        </Badge>
        <Badge tone="neutral" icon={device.power === 'battery' ? 'battery' : 'plug'}>
          {device.power === 'battery' ? `Backup battery${device.battery_pct !== null ? ` ${device.battery_pct}%` : ''}` : 'Plugged in'}
        </Badge>
      </div>
      {onTest ? (
        <button type="button" onClick={onTest} disabled={testing} className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-md border-2 border-border px-4 font-bold text-primary transition-colors hover:border-primary/50 hover:bg-primary-soft disabled:opacity-60">
          <Icon name="bell" size={18} /> {testing ? 'Sending a test message…' : 'Send a test message'}
        </button>
      ) : null}
    </Card>
  );
}
