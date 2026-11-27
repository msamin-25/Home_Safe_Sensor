/**
 * A fictional family member's phone (Amina, primary). Original mockup, not a
 * real OS. Actions feed straight back into the simulation.
 */
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Button, Icon, PhoneFrame, cn, type IconName } from '@/components/ui';
import type { Command } from '@/detection/detector';
import { simClock } from '@/lib/format';
import type { NoteKind, PhoneNote } from '../engine/store';

const KIND: Record<NoteKind, { icon: IconName; label: string; cls: string }> = {
  push: { icon: 'bell', label: 'StillHot', cls: 'border-heat-3/50' },
  info: { icon: 'users', label: 'StillHot', cls: 'border-heat-4/50' },
  sms: { icon: 'phone', label: 'Text message (alert plan)', cls: 'border-border-strong' },
  resolved: { icon: 'checkCircle', label: 'StillHot', cls: 'border-ok/50' },
  fault: { icon: 'sensor', label: 'StillHot', cls: 'border-info/50' },
};

const RESPONSE: Record<Command, string> = {
  acknowledge: 'You acknowledged this',
  calling: "You're calling Dad",
  false_alarm: 'You marked this as a false alarm',
};

export function FamilyPhone({
  notes,
  onRespond,
  clockT,
  startMinutes,
  compact,
}: {
  notes: PhoneNote[];
  onRespond: (id: string, kind: Command) => void;
  clockT: number;
  startMinutes?: number;
  compact?: boolean;
}) {
  const reduce = useReducedMotion();
  const ordered = [...notes].reverse();
  // Only the newest message that needs a reply shows the buttons.
  const replyId = ordered.find((n) => n.actionable)?.id;
  return (
    <PhoneFrame label="Amina's phone (fictional family member)" time={simClock(clockT, startMinutes)} className={compact ? 'max-w-[19rem]' : undefined}>
      <p className="px-2 pb-2 text-center text-[0.85rem] font-bold text-muted">Amina&rsquo;s phone · fictional</p>
      <ol aria-live="polite" aria-relevant="additions" aria-label="Notifications" className="flex flex-col gap-2.5">
        {ordered.length === 0 ? (
          <li className="rounded-md bg-surface/70 p-4 text-center text-[0.95rem] text-muted">
            No messages. StillHot only messages family when it&rsquo;s needed.
          </li>
        ) : null}
        <AnimatePresence initial={false}>
          {ordered.slice(0, compact ? 3 : 6).map((n) => {
            const k = KIND[n.kind];
            return (
              <motion.li
                key={n.id}
                layout={!reduce}
                initial={reduce ? false : { opacity: 0, y: -12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className={cn('rounded-[1.1rem] border-2 bg-surface p-3 shadow-1', k.cls, n.closed && 'opacity-75')}
              >
                <div className="mb-1 flex items-center gap-2 text-[0.8rem] font-bold text-muted">
                  <Icon name={k.icon} size={16} />
                  <span>{k.label}</span>
                  <span className="ml-auto tabular">{n.late ? 'delivered late' : simClock(n.t, startMinutes)}</span>
                </div>
                <p className="font-bold leading-snug">{n.title}</p>
                <p className="mt-0.5 text-[0.95rem] leading-snug">{n.body}</p>
                {n.actionable && n.id === replyId ? (
                  <div className="mt-2.5 grid grid-cols-1 gap-1.5" role="group" aria-label="Reply">
                    <Button size="sm" icon="check" onClick={() => onRespond(n.id, 'acknowledge')}>
                      Acknowledge
                    </Button>
                    <Button size="sm" variant="secondary" icon="call" onClick={() => onRespond(n.id, 'calling')}>
                      I&rsquo;m calling Dad
                    </Button>
                    <Button size="sm" variant="quiet" onClick={() => onRespond(n.id, 'false_alarm')}>
                      False alarm
                    </Button>
                  </div>
                ) : n.actionable ? (
                  <p className="mt-2 text-[0.85rem] text-muted">Reply to the newest message above.</p>
                ) : n.response ? (
                  <p className="mt-2 flex items-center gap-1.5 text-[0.9rem] font-bold text-primary">
                    <Icon name="check" size={16} /> {RESPONSE[n.response]}
                  </p>
                ) : n.closed ? (
                  <p className="mt-2 text-[0.85rem] text-muted">Resolved. No action needed.</p>
                ) : null}
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ol>
    </PhoneFrame>
  );
}
