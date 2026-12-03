import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useState } from 'react';
import { Button, EmptyState, Icon, cn, type IconName } from '@/components/ui';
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

/** Events shown before "Show earlier events". */
const INITIAL = 8;

function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(now) - start(d)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return d.toLocaleDateString('en-CA', { weekday: 'long', month: 'short', day: 'numeric' });
}

/** Cooking *events* in plain language, grouped by day, never minute-by-minute tracking. */
export function Timeline({ events }: { events: EventOut[] }) {
  const reduce = useReducedMotion();
  const [all, setAll] = useState(false);
  if (!events.length) {
    return (
      <EmptyState icon="clock" title="Nothing yet">
        Cooking events will show up here, like &ldquo;Stove got hot at 5:12 pm. Dad was in the kitchen.&rdquo;
      </EmptyState>
    );
  }
  const shown = all ? events : events.slice(0, INITIAL);
  const groups: Array<{ label: string; items: EventOut[] }> = [];
  for (const e of shown) {
    const label = dayLabel(e.ts);
    const g = groups[groups.length - 1];
    if (g && g.label === label) g.items.push(e);
    else groups.push({ label, items: [e] });
  }
  const hidden = events.length - shown.length;

  return (
    <div data-testid="timeline" className="grid grid-cols-1 gap-5">
      {groups.map((g) => (
        <section key={g.label}>
          <h3 className="mb-2 text-[0.85rem] font-bold uppercase tracking-[0.08em] text-muted">{g.label}</h3>
          <ol className="grid grid-cols-1" aria-label={g.label === groups[0].label ? 'Recent events' : `Events, ${g.label}`}>
            <AnimatePresence initial={false}>
              {g.items.map((e, k) => (
                <motion.li
                  key={e.id}
                  layout={reduce ? false : 'position'}
                  initial={reduce ? false : { opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, ease: [0.2, 0.7, 0.2, 1] }}
                  className="relative flex gap-3 pb-4 last:pb-0"
                >
                  {k < g.items.length - 1 ? <span className="absolute bottom-0 left-[17px] top-10 w-0.5 rounded-full bg-border" aria-hidden /> : null}
                  <span className={cn('relative mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full ring-4 ring-surface', SEVERITY[e.severity] ?? SEVERITY.info)}>
                    <Icon name={KIND_ICON[e.kind] ?? 'info'} size={18} />
                  </span>
                  <div className="min-w-0 pt-1">
                    <p className={cn(e.severity === 'attention' && 'font-bold')}>{e.text}</p>
                    {g.label === 'Today' ? (
                      <p className="text-[0.85rem] text-muted">
                        <time dateTime={e.ts}>{relativeTime(e.ts)}</time>
                      </p>
                    ) : null}
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ol>
        </section>
      ))}
      {hidden > 0 || all ? (
        <Button variant="quiet" icon={all ? 'chevronDown' : 'clock'} className={cn('justify-self-start', all && '[&>svg]:rotate-180')} onClick={() => setAll((v) => !v)} aria-expanded={all}>
          {all ? 'Show fewer' : `Show ${hidden} earlier event${hidden === 1 ? '' : 's'}`}
        </Button>
      ) : null}
    </div>
  );
}
