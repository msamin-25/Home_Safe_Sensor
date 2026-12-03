import { Button, Icon } from '@/components/ui';
import type { AlertOut, HouseholdOut } from '@/lib/api';
import { possessive } from '@/lib/format';
import { useAcknowledge } from './api';

const ACK_TEXT: Record<string, string> = {
  acknowledge: 'Acknowledged. StillHot keeps watching and checks again if nothing changes.',
  calling: 'Someone is calling. StillHot keeps watching.',
  false_alarm: 'Marked as a false alarm. Thank you, it helps tune StillHot. It still checks again later.',
};

/** Visible but never panicky. One tap to reply. */
export function AlertBanner({ alert, household }: { alert: AlertOut; household: HouseholdOut }) {
  const ack = useAcknowledge(household.id);
  const acknowledged = alert.status === 'acknowledged';
  const p = possessive(household.parent_label);
  return (
    <section
      aria-labelledby={`alert-${alert.id}`}
      className={acknowledged ? 'page-enter rounded-lg border-2 border-primary/40 bg-primary-soft p-5 transition-colors duration-[var(--motion)]' : 'rounded-lg border-2 border-heat-3/50 bg-heat-3-soft p-5 shadow-2'}
      data-testid="alert-banner"
      data-status={alert.status}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <span className={acknowledged ? 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface text-primary' : 'breathe inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface text-heat-3'}>
          <Icon name={acknowledged ? 'check' : 'attention'} size={26} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={`alert-${alert.id}`} className="text-[1.3rem]">
            {alert.headline}
          </h2>
          {!acknowledged ? (
            <p className="sr-only" role="alert">
              {alert.headline}
            </p>
          ) : null}
          <p className="mt-1">
            {acknowledged
              ? ACK_TEXT[alert.ack_kind ?? 'acknowledge']
              : `StillHot chimed in the kitchen first. ${alert.highest_step === 'local' ? `No one has been told yet.` : `The family has been told.`} If you can, call ${household.parent_label} or someone nearby.`}
          </p>
          {!acknowledged ? (
            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Button size="lg" icon="check" loading={ack.isPending && ack.variables?.kind === 'acknowledge'} onClick={() => ack.mutate({ alertId: alert.id, kind: 'acknowledge' })}>
                Acknowledge
              </Button>
              <Button size="lg" variant="secondary" icon="call" loading={ack.isPending && ack.variables?.kind === 'calling'} onClick={() => ack.mutate({ alertId: alert.id, kind: 'calling' })}>
                I&rsquo;m calling {household.parent_label}
              </Button>
              <Button size="lg" variant="quiet" loading={ack.isPending && ack.variables?.kind === 'false_alarm'} onClick={() => ack.mutate({ alertId: alert.id, kind: 'false_alarm' })}>
                False alarm
              </Button>
            </div>
          ) : null}
          {ack.isError ? (
            <p role="alert" className="mt-2 font-bold">
              {ack.error.message}
            </p>
          ) : null}
          <p className="mt-3 text-[0.9rem] text-muted">StillHot can&rsquo;t turn off {p} stove. It&rsquo;s a reminder, not a safety device.</p>
        </div>
      </div>
    </section>
  );
}
