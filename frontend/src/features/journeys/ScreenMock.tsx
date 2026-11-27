/** Small, original mockups of what each person sees at a journey step. */
import type { ReactNode } from 'react';
import { Badge, EstimateBadge, Icon, PhoneFrame, StatusPill } from '@/components/ui';
import { possessive } from '@/lib/format';
import type { ScreenId } from './data';

function Note({ title, body, tone = 'border-heat-3/50', actions }: { title: string; body: string; tone?: string; actions?: boolean }) {
  return (
    <div className={`rounded-[1.1rem] border-2 ${tone} bg-surface p-3 shadow-1`}>
      <p className="flex items-center gap-1.5 text-[0.8rem] font-bold text-muted">
        <Icon name="bell" size={14} /> StillHot
      </p>
      <p className="font-bold leading-snug">{title}</p>
      <p className="text-[0.95rem] leading-snug">{body}</p>
      {actions ? (
        <div className="mt-2 grid grid-cols-1 gap-1.5" aria-hidden>
          <span className="rounded-md bg-primary px-3 py-2 text-center text-[0.9rem] font-bold text-on-primary">Acknowledge</span>
          <span className="rounded-md border-2 border-border-strong px-3 py-1.5 text-center text-[0.9rem] font-bold">I’m calling</span>
          <span className="rounded-md bg-surface-2 px-3 py-1.5 text-center text-[0.9rem] font-bold">False alarm</span>
        </div>
      ) : null}
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border-2 border-border bg-surface p-4 shadow-1">
      <p className="mb-2 text-[0.85rem] font-bold uppercase tracking-wide text-muted">{title}</p>
      {children}
    </div>
  );
}

function Device({ chime }: { chime?: boolean }) {
  return (
    <svg viewBox="0 0 240 150" className="mx-auto w-full max-w-xs" aria-hidden>
      <rect x="20" y="10" width="200" height="40" rx="6" fill="var(--surface-3)" stroke="var(--text)" strokeWidth="2.5" />
      <rect x="70" y="56" width="100" height="40" rx="20" fill="var(--surface)" stroke="var(--text)" strokeWidth="3" />
      <circle cx="100" cy="76" r="8" fill={chime ? 'var(--heat-3)' : 'var(--ok)'} />
      <circle cx="140" cy="76" r="12" fill="var(--surface-2)" stroke="var(--text)" strokeWidth="2.5" />
      {chime ? (
        <g stroke="var(--heat-3)" strokeWidth="3" fill="none" strokeLinecap="round">
          <path d="M58 66 q -10 10 0 20" />
          <path d="M46 58 q -18 18 0 36" opacity="0.6" />
          <path d="M182 66 q 10 10 0 20" />
          <path d="M194 58 q 18 18 0 36" opacity="0.6" />
        </g>
      ) : null}
      <text x="120" y="122" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--text-muted)">
        {chime ? 'Soft chime · press “I’m here”' : 'One button: “I’m here”'}
      </text>
    </svg>
  );
}

export function ScreenMock({ id, parent }: { id: ScreenId; parent: string }) {
  const p = possessive(parent);
  switch (id) {
    case 'worry':
      return (
        <PhoneFrame size="sm" label="Phone showing a missed call" className="max-w-[17rem]" time="2:14">
          <div className="rounded-[1.1rem] bg-surface p-3 shadow-1">
            <p className="text-[0.8rem] font-bold text-muted">Phone</p>
            <p className="font-bold">Missed call</p>
            <p>Lena (neighbour) · 2 missed calls</p>
          </div>
        </PhoneFrame>
      );
    case 'store':
    case 'store-lte':
      return (
        <Panel title="Product page (mockup)">
          <p className="text-[1.2rem] font-bold">StillHot sensor</p>
          <p className="mt-1">{id === 'store-lte' ? 'Cellular version: no home internet needed' : 'Sticks on above the stove. No wiring, no app for your parent.'}</p>
          <p className="mt-2 text-[1.4rem] font-bold tabular">{id === 'store-lte' ? '$50 + alert plan' : '$50 CAD'}</p>
          <EstimateBadge label="Directional price, untested" className="mt-1" />
          <ul className="mt-3 grid grid-cols-1 gap-1 text-[0.95rem]">
            <li>✓ No camera, no microphone</li>
            <li>✓ Doesn’t turn off the stove: a reminder, not a safety device</li>
            {id === 'store-lte' ? <li>✓ Alert plan: cellular, text messages, more people</li> : <li>✓ Alerts to family phones included</li>}
          </ul>
        </Panel>
      );
    case 'setup':
      return (
        <Panel title="Setup wizard">
          <ol className="grid grid-cols-1 gap-1.5">
            {['Find the code', 'Name it', 'Mount it', 'Invite family', 'Send a test'].map((s, i) => (
              <li key={s} className="flex items-center gap-2">
                <span className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-[0.85rem] font-bold ${i < 3 ? 'bg-ok-soft text-ok' : 'bg-surface-2 text-muted'}`}>{i < 3 ? '✓' : i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
          <p className="mt-3 rounded-md bg-ok-soft p-2 font-bold text-ok">Aimed at the burners ✓ · Signal: Great</p>
        </Panel>
      );
    case 'consent':
      return (
        <Panel title="Agreement checklist">
          <ul className="grid grid-cols-1 gap-1.5 text-[0.95rem]">
            <li>✓ What it notices: warmth and movement. No camera.</li>
            <li>✓ Who is told, and when</li>
            <li>✓ It doesn’t turn off the stove</li>
            <li>✓ You can unplug it any time</li>
          </ul>
          <p className="mt-3 font-bold">Agreement recorded in person</p>
        </Panel>
      );
    case 'device':
      return <Panel title="In the kitchen"><Device /></Panel>;
    case 'chime':
      return <Panel title="In the kitchen"><Device chime /></Panel>;
    case 'dashboard':
    case 'dashboard-lte':
      return (
        <Panel title="Family app">
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold">{p} kitchen</p>
            <StatusPill status="idle" />
          </div>
          {id === 'dashboard-lte' ? <Badge tone="neutral" icon="signal" className="mt-2">Cellular (alert plan)</Badge> : null}
          <ul className="mt-3 grid grid-cols-1 gap-1.5 text-[0.95rem]">
            <li>Stove got hot at 5:12 pm. {parent === 'You' ? 'You were' : `${parent} was`} in the kitchen.</li>
            <li>Stove cooled down at 5:40 pm, after about 28 minutes of cooking.</li>
          </ul>
        </Panel>
      );
    case 'summary':
      return (
        <Panel title="Weekly email (Monday)">
          <p className="text-[1.1rem] font-bold">A calm week in {p} kitchen</p>
          <p className="mt-1 text-[0.95rem]">11 cooking sessions, 11 with someone in the kitchen when the stove got hot. 1 reminder chime, resolved in the kitchen.</p>
          <p className="mt-2 text-[0.85rem] text-muted">StillHot shows cooking events, never minute-by-minute activity.</p>
        </Panel>
      );
    case 'push':
      return (
        <PhoneFrame size="sm" label="Phone with a StillHot message" className="max-w-[17rem]" time="5:23">
          <Note title={`${p} stove is still hot`} body={`${p} stove has been hot for 13 minutes and no one's been in the kitchen for 8 minutes. Can you check in?`} actions />
        </PhoneFrame>
      );
    case 'push-self':
      return (
        <PhoneFrame size="sm" label="Daniel's phone with a StillHot message" className="max-w-[17rem]" time="6:04">
          <Note title="Your stove is still hot" body="Your stove has been hot with no one in the kitchen for 2 minutes. Very high heat, so StillHot didn't wait the usual 5." actions />
        </PhoneFrame>
      );
    case 'resolved':
      return (
        <PhoneFrame size="sm" label="Phone with an all-good message" className="max-w-[17rem]" time="5:31">
          <Note tone="border-ok/50" title="All good" body={`All good: someone is back in ${p} kitchen. No action needed.`} />
        </PhoneFrame>
      );
    case 'falsealarm':
      return (
        <PhoneFrame size="sm" label="Phone after marking a false alarm" className="max-w-[17rem]" time="2:41">
          <Note tone="border-primary/40" title="Marked as a false alarm" body="Thank you, it helps tune StillHot. The chime has stopped. StillHot will still check again in 30 minutes if nothing changes." />
        </PhoneFrame>
      );
    case 'missed':
      return (
        <Panel title="Timeline · report a problem">
          <p className="text-[0.95rem]">Stove got hot at 6:02 pm. {parent === 'You' ? 'You were' : `${parent} was`} in the kitchen.</p>
          <p className="mt-2 rounded-md border-2 border-dashed border-border-strong p-2 text-[0.95rem]">Report a problem: “The stove was left on and StillHot didn’t notice.” Labelled as a missed alert.</p>
          <p className="mt-2 text-[0.85rem] text-muted">Re-check the aim: Setup → Mount it.</p>
        </Panel>
      );
    case 'offline':
      return (
        <Panel title="Family app">
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold">{p} kitchen</p>
            <StatusPill status="offline" />
          </div>
          <p className="mt-2 text-[0.95rem]">Messages from the device are held and sent when Wi-Fi is back. The kitchen chime still works.</p>
        </Panel>
      );
    case 'battery':
      return (
        <PhoneFrame size="sm" label="Phone with a battery notice" className="max-w-[17rem]" time="9:00">
          <Note tone="border-info/40" title={`${p} StillHot battery is low`} body={`The backup battery in ${p} StillHot is getting low. Plan to swap it on your next visit.`} />
        </PhoneFrame>
      );
    case 'unplugged':
      return (
        <PhoneFrame size="sm" label="Phone with an unplugged notice" className="max-w-[17rem]" time="11:12">
          <Note tone="border-info/40" title={`${p} StillHot was unplugged`} body={`${p} StillHot is running on its backup battery. Ask ${parent} to plug it back in when convenient.`} />
        </PhoneFrame>
      );
  }
}
