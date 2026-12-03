/**
 * Home-page hero: a self-playing, five-beat preview of what StillHot does.
 * Autoplays (paused for reduced-motion users), can be paused, and every beat
 * can be picked directly. Purely illustrative: no simulator engine involved.
 */
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Badge, Icon, cn, type IconName } from '@/components/ui';
import type { State } from '@/detection/detector';
import { STATE_INFO } from '@/lib/states';

interface Beat {
  short: string;
  icon: IconName;
  state: State;
  clock: string;
  caption: string;
  personIn: boolean;
  burner: boolean;
  chime: boolean;
  phone: 'quiet' | 'kitchen-first' | 'alert' | 'resolved';
}

const BEATS: Beat[] = [
  { short: 'Cooking', icon: 'pot', state: 'COOKING_ATTENDED', clock: '5:02 pm', caption: 'Dad is making soup. The stove is hot and he is right there, so StillHot stays quiet.', personIn: true, burner: true, chime: false, phone: 'quiet' },
  { short: 'Steps out', icon: 'personAway', state: 'UNATTENDED_HOT', clock: '5:09 pm', caption: 'He wanders off to watch the news. StillHot notices the stove is still hot and starts counting quietly.', personIn: false, burner: true, chime: false, phone: 'quiet' },
  { short: 'Chime', icon: 'chime', state: 'LOCAL_ALERT', clock: '5:14 pm', caption: 'Five minutes with no one around. A gentle chime plays in the kitchen first: no one else is bothered yet.', personIn: false, burner: true, chime: true, phone: 'kitchen-first' },
  { short: 'Family', icon: 'phone', state: 'FAMILY_ALERT', clock: '5:17 pm', caption: 'Still no one. Amina gets a calm message with one-tap replies, then the rest of the family if needed.', personIn: false, burner: true, chime: true, phone: 'alert' },
  { short: 'All good', icon: 'checkCircle', state: 'COOLING', clock: '5:19 pm', caption: 'Amina calls, Dad heads back and turns the burner off. Everyone gets an "all good". Nothing else to do.', personIn: true, burner: false, chime: false, phone: 'resolved' },
];

const BEAT_MS = 4200;
const LED = ['#3aa38f', '#e0a33a', '#e07a3a', '#d9412e', '#b3261e'];

function Scene({ beat }: { beat: Beat }) {
  const reduce = useReducedMotion();
  const heat = STATE_INFO[beat.state].heat;
  const glow = beat.burner ? 1 : 0;
  return (
    <svg viewBox="0 0 480 250" className="h-auto w-full" aria-hidden>
      <defs>
        <radialGradient id="hero-glow">
          <stop offset="0" stopColor="#ffb562" stopOpacity="0.95" />
          <stop offset="1" stopColor="#ffb562" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="hero-cone" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--primary)" stopOpacity="0.28" />
          <stop offset="1" stopColor="var(--primary)" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <rect width="480" height="250" fill="var(--surface-2)" />
      <rect y="214" width="480" height="36" fill="var(--surface-3)" />
      {/* backsplash */}
      {Array.from({ length: 5 }).map((_, i) => (
        <rect key={i} x={86 + i * 38} y="74" width="36" height="58" rx="2" fill="var(--surface)" stroke="var(--border)" />
      ))}
      {/* doorway */}
      <rect x="378" y="58" width="78" height="156" rx="6" fill="var(--surface-3)" stroke="var(--border-strong)" strokeWidth="2.5" />
      <text x="417" y="50" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--text-muted)">
        Living room
      </text>
      {/* hood */}
      <polygon points="118,10 252,10 282,52 88,52" fill="var(--surface)" stroke="var(--border-strong)" strokeWidth="2.5" />
      {/* sensing cone */}
      <polygon points="185,70 104,136 266,136" fill="url(#hero-cone)" />
      <path
        d="M185 70 L104 136 M185 70 L266 136"
        stroke="var(--primary)"
        strokeWidth="1.5"
        strokeDasharray="4 6"
        opacity="0.6"
        style={reduce ? undefined : { animation: 'sense 1.2s linear infinite' }}
      />
      {/* StillHot puck */}
      <rect x="160" y="54" width="50" height="18" rx="9" fill="var(--surface)" stroke="var(--text)" strokeWidth="2" />
      <circle cx="174" cy="63" r="4" fill={LED[heat]} style={{ transition: 'fill 300ms' }}>
        {heat >= 3 && !reduce ? <animate attributeName="opacity" values="1;0.35;1" dur="1.4s" repeatCount="indefinite" /> : null}
      </circle>
      <circle cx="195" cy="63" r="5" fill="var(--surface-2)" stroke="var(--text)" strokeWidth="1.3" />
      {beat.chime ? (
        <g stroke="var(--heat-3)" strokeWidth="2.2" fill="none" strokeLinecap="round">
          <path d="M152 57 q -7 6 0 12" />
          <path d="M144 51 q -12 12 0 24" opacity="0.6">
            {!reduce ? <animate attributeName="opacity" values="0.7;0.15;0.7" dur="1.3s" repeatCount="indefinite" /> : null}
          </path>
          <path d="M218 57 q 7 6 0 12" />
          <path d="M226 51 q 12 12 0 24" opacity="0.6">
            {!reduce ? <animate attributeName="opacity" values="0.7;0.15;0.7" dur="1.3s" repeatCount="indefinite" /> : null}
          </path>
        </g>
      ) : null}
      {/* cooktop */}
      <polygon points="110,130 262,130 284,160 88,160" fill="var(--surface)" stroke="var(--text)" strokeWidth="2.2" />
      <ellipse cx="145" cy="150" rx="40" ry="11" fill="url(#hero-glow)" opacity={glow} style={{ transition: 'opacity 600ms' }} />
      <ellipse cx="145" cy="150" rx="24" ry="6.5" fill={beat.burner ? '#e8742a' : '#a99c8b'} stroke="var(--text)" strokeWidth="1.3" style={{ transition: 'fill 600ms' }} />
      <ellipse cx="228" cy="150" rx="24" ry="6.5" fill="#a99c8b" stroke="var(--text)" strokeWidth="1.3" />
      {/* pot + steam */}
      <rect x="125" y="118" width="40" height="30" rx="6" fill="var(--surface-3)" stroke="var(--text)" strokeWidth="2.2" />
      <rect x="121" y="113" width="48" height="7" rx="3.5" fill={beat.burner ? '#d9662a' : 'var(--surface)'} stroke="var(--text)" strokeWidth="1.8" style={{ transition: 'fill 600ms' }} />
      <rect x="165" y="125" width="12" height="4.5" rx="2" fill="var(--text)" />
      {beat.burner
        ? [0, 1].map((k) => (
            <path
              key={k}
              d={`M${138 + k * 14} 108 c -5 -7 5 -10 0 -18`}
              stroke="var(--text-muted)"
              strokeWidth="2"
              fill="none"
              strokeLinecap="round"
              className={reduce ? undefined : 'steam'}
              style={{ animationDelay: `${k * 0.6}s` }}
              opacity="0.45"
            />
          ))
        : null}
      {/* stove body */}
      <rect x="88" y="160" width="196" height="54" rx="3" fill="var(--surface)" stroke="var(--text)" strokeWidth="2.2" />
      <rect x="88" y="160" width="196" height="16" fill="var(--surface-3)" stroke="var(--text)" strokeWidth="1.6" />
      {[118, 148, 224, 254].map((x, i) => (
        <circle key={x} cx={x} cy="168" r="5" fill={i === 0 && beat.burner ? 'var(--heat-1-soft)' : 'var(--surface)'} stroke="var(--text)" strokeWidth="1.6" />
      ))}
      <rect x="104" y="182" width="164" height="26" rx="4" fill="var(--surface-3)" stroke="var(--text)" strokeWidth="1.6" />
      {/* Dad: walks between the stove and the doorway */}
      <g
        style={{
          transform: `translateX(${beat.personIn ? 316 : 418}px)`,
          opacity: beat.personIn ? 1 : 0,
          transition: reduce ? undefined : 'transform 700ms cubic-bezier(.2,.7,.2,1), opacity 500ms',
        }}
      >
        <circle cx="0" cy="104" r="13" fill="#e9c9a8" stroke="var(--text)" strokeWidth="2" />
        <path d="M-11 99 q 11 -14 22 0" fill="#d8d2c8" stroke="var(--text)" strokeWidth="1.6" />
        <rect x="-15" y="118" width="30" height="50" rx="12" fill="#2f6b5f" stroke="var(--text)" strokeWidth="2" />
        <rect x="-11" y="166" width="9" height="46" rx="4" fill="#4a4036" />
        <rect x="2" y="166" width="9" height="46" rx="4" fill="#4a4036" />
      </g>
      {!beat.personIn ? (
        <text x="417" y="140" textAnchor="middle" fontSize="12" fontWeight="700" fill="var(--text-muted)">
          Watching TV
        </text>
      ) : null}
    </svg>
  );
}

function PhoneCard({ beat }: { beat: Beat }) {
  const common = 'rounded-[1.1rem] border-2 bg-surface p-3 shadow-2';
  const body =
    beat.phone === 'alert' ? (
      <div className={cn(common, 'border-heat-3/45')}>
        <p className="flex items-center gap-1.5 text-[0.78rem] font-bold text-muted">
          <Icon name="bell" size={14} /> StillHot <span className="ml-auto tabular">now</span>
        </p>
        <p className="font-bold leading-snug">Dad&rsquo;s stove is still hot</p>
        <p className="text-[0.9rem] leading-snug">Hot for 15 minutes, no one in the kitchen for 8. Can you check in?</p>
        <div className="mt-2 grid grid-cols-2 gap-1.5" aria-hidden>
          <span className="rounded-md bg-primary px-2 py-1.5 text-center text-[0.82rem] font-bold text-on-primary">Acknowledge</span>
          <span className="rounded-md border-2 border-border-strong px-2 py-1 text-center text-[0.82rem] font-bold">I&rsquo;m calling</span>
        </div>
      </div>
    ) : beat.phone === 'resolved' ? (
      <div className={cn(common, 'border-ok/50')}>
        <p className="flex items-center gap-1.5 text-[0.78rem] font-bold text-muted">
          <Icon name="checkCircle" size={14} /> StillHot <span className="ml-auto tabular">now</span>
        </p>
        <p className="font-bold leading-snug">All good</p>
        <p className="text-[0.9rem] leading-snug">Someone is back in Dad&rsquo;s kitchen. No action needed.</p>
      </div>
    ) : (
      <div className="rounded-[1.1rem] border-2 border-dashed border-border-strong bg-surface/60 p-3 text-[0.9rem] text-muted">
        <p className="flex items-center gap-1.5 font-bold">
          <Icon name="phone" size={16} /> Amina&rsquo;s phone stays quiet
        </p>
        <p className="mt-0.5 leading-snug">{beat.phone === 'kitchen-first' ? 'StillHot tries the kitchen first.' : 'No messages while someone is cooking.'}</p>
      </div>
    );
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={beat.phone} initial={{ opacity: 0, y: 14, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25, ease: [0.2, 0.7, 0.2, 1] }}>
        {body}
      </motion.div>
    </AnimatePresence>
  );
}

export function HeroDemo() {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(!reduce);
  const [round, setRound] = useState(0);
  const beat = BEATS[i];
  const info = STATE_INFO[beat.state];

  useEffect(() => {
    if (!playing) return;
    const id = setTimeout(() => setI((v) => (v + 1) % BEATS.length), BEAT_MS);
    return () => clearTimeout(id);
  }, [playing, i, round]);

  const pick = (k: number) => {
    setI(k);
    setRound((r) => r + 1);
  };

  return (
    <figure className="relative" aria-labelledby="hero-demo-cap">
      <div className="absolute -inset-4 -z-10 rounded-[2rem] bg-[radial-gradient(closest-side,var(--wash-warm),transparent)] blur-2xl" aria-hidden />
      <div className="overflow-hidden rounded-[1.6rem] border border-border bg-surface shadow-3">
        <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
          <span className="inline-flex items-center gap-2 text-[0.85rem] font-bold text-muted">
            <span className={cn('h-2.5 w-2.5 rounded-full bg-ok text-ok', playing && !reduce && 'ping-dot')} aria-hidden />
            Live preview · fictional
          </span>
          <span className="ml-auto text-[0.85rem] font-bold tabular text-muted">{beat.clock}</span>
        </div>
        <div className="relative">
          <Scene beat={beat} />
          <div className="absolute left-3 top-3">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={beat.state} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} transition={{ duration: 0.2 }}>
                <Badge tone={info.tone} icon={info.icon} className="shadow-1">
                  {info.label}
                </Badge>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-[1fr_15rem] sm:items-start">
          <div className="min-h-[7.6rem]">
            <p className="text-[0.85rem] font-bold text-primary sm:hidden">
              Step {i + 1} of {BEATS.length}: {beat.short}
            </p>
            <p id="hero-demo-cap" className="text-[0.98rem]">
              {beat.caption}
            </p>
          </div>
          <div className="relative z-10 min-h-[9.4rem] sm:-mt-12" data-phone-slot>
            <PhoneCard beat={beat} />
          </div>
        </div>
        <div className="flex items-stretch gap-2 border-t border-border bg-surface-2/60 p-2">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-md bg-surface text-text shadow-1 transition-colors hover:bg-surface-3"
            aria-label={playing ? 'Pause the preview' : 'Play the preview'}
            aria-pressed={playing}
          >
            <Icon name={playing ? 'pause' : 'play'} />
          </button>
          <ol className="grid flex-1 grid-cols-5 gap-1" aria-label="Preview steps">
            {BEATS.map((b, k) => {
              const active = k === i;
              return (
                <li key={b.short}>
                  <button
                    type="button"
                    onClick={() => pick(k)}
                    aria-current={active ? 'step' : undefined}
                    className={cn(
                      'relative flex h-full min-h-12 w-full flex-col items-center justify-center gap-0.5 overflow-hidden rounded-md px-1 text-[0.72rem] font-bold leading-tight transition-colors sm:text-[0.8rem]',
                      active ? 'bg-surface text-text shadow-1' : k < i ? 'text-primary hover:bg-surface' : 'text-muted hover:bg-surface',
                    )}
                  >
                    <Icon name={b.icon} size={18} />
                    <span className="sr-only max-w-full truncate sm:not-sr-only">{b.short}</span>
                    {active ? (
                      <span className="absolute inset-x-1 bottom-0.5 h-[3px] overflow-hidden rounded-full bg-surface-3" aria-hidden>
                        <span
                          key={`${i}-${round}-${playing}`}
                          className={cn('block h-full rounded-full bg-primary', playing && 'progress-fill')}
                          style={playing ? { animationDuration: `${BEAT_MS}ms` } : { transform: 'scaleX(1)' }}
                        />
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </figure>
  );
}
