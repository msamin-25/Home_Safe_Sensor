import { Link } from 'react-router';
import { Badge, Icon, cn, type IconName } from '@/components/ui';
import { HeroDemo } from './HeroDemo';

const STEPS: Array<{ icon: IconName; title: string; body: string }> = [
  { icon: 'sensor', title: 'Sticks on above the stove', body: 'A small sensor reads how warm the cooktop is and notices movement. No wiring, no gas line, no app for the parent.' },
  { icon: 'personAway', title: 'Notices "hot, and no one around"', body: 'If the stove is still hot after several minutes with no one in the kitchen, it chimes gently in the kitchen first.' },
  { icon: 'phone', title: 'Tells family, one step at a time', body: 'Still no one? The first person on the list gets a message, then everyone. Anyone can tap “I’m calling”.' },
];

const NOT: Array<{ icon: IconName; text: string }> = [
  { icon: 'x', text: 'It does not turn off the stove.' },
  { icon: 'eyeOff', text: 'It has no camera and no microphone.' },
  { icon: 'info', text: "It's a reminder, not a certified safety device, and it can't promise to catch everything." },
  { icon: 'heart', text: 'It shows cooking events, never minute-by-minute tracking of your parent.' },
];

const EXPLORE: Array<{ to: string; icon: IconName; title: string; body: string }> = [
  { to: '/simulator', icon: 'sparkle', title: 'Kitchen Simulator', body: 'Turn knobs, walk Dad out, see the family phone react. No hardware needed.' },
  { to: '/journeys', icon: 'map', title: 'Use-case journeys', body: 'Follow Amina, Yusuf, Grace and Daniel, including when things go wrong.' },
  { to: '/app', icon: 'users', title: 'Family app', body: 'The caregiver dashboard: calm status, plain-language timeline, one-tap replies.' },
  { to: '/setup', icon: 'qr', title: 'Setup in 5 minutes', body: 'Scan, name, mount, invite, test. Try it with a simulated device.' },
  { to: '/hardware', icon: 'cube', title: 'Hardware explorer', body: 'Rotate the enclosure, see every part, cost and the power budget.' },
  { to: '/economics', icon: 'chart', title: 'Economics', body: 'Directional unit economics: margin, channels, CAC and scale.' },
];

const PROMISES: Array<{ icon: IconName; text: string }> = [
  { icon: 'eyeOff', text: 'No camera or microphone' },
  { icon: 'plug', text: 'No wiring' },
  { icon: 'heart', text: 'No app for your parent' },
];

export default function HomePage() {
  return (
    <>
      <div className="hero-wash">
        <div className="container-page grid grid-cols-1 items-center gap-10 py-10 sm:py-14 lg:grid-cols-[1.05fr_1fr] lg:gap-12 lg:pb-16 lg:pt-20">
          <div>
            <Badge tone="heat-1" icon="waves" className="text-balance">
              For families who worry about a stove left on
            </Badge>
            <h1 className="mt-5 text-[clamp(2.1rem,4.6vw,3.3rem)] leading-[1.08] tracking-[-0.02em]">
              If the stove is still hot and no one&rsquo;s in the kitchen, <span className="text-primary">the family finds out.</span>
            </h1>
            <p className="mt-5 max-w-2xl text-[1.15rem] text-muted">
              StillHot is a small stick-on sensor for a parent who lives alone. They don&rsquo;t need an app, a new routine or any setup. You get a calm
              message on your phone only when it matters.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                to="/simulator?scenario=04-walked-away-and-left"
                className="group inline-flex min-h-14 items-center gap-2 rounded-md bg-primary px-6 text-[1.1rem] font-bold text-on-primary no-underline shadow-2 transition-[background-color,transform,box-shadow] duration-[var(--motion-fast)] hover:-translate-y-px hover:bg-primary-hover hover:shadow-3 active:translate-y-0"
              >
                <Icon name="play" /> Try the simulator
                <Icon name="chevronRight" size={18} className="transition-transform duration-[var(--motion)] group-hover:translate-x-0.5" />
              </Link>
              <Link
                to="/journeys"
                className="inline-flex min-h-14 items-center gap-2 rounded-md border-2 border-border-strong bg-surface px-6 text-[1.1rem] font-bold text-text no-underline transition-colors hover:border-primary/60 hover:bg-surface-2"
              >
                <Icon name="map" /> See it through Amina&rsquo;s eyes
              </Link>
            </div>
            <ul className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-[0.95rem] font-bold text-muted" aria-label="Promises">
              {PROMISES.map((p) => (
                <li key={p.text} className="inline-flex items-center gap-2">
                  <Icon name={p.icon} size={18} className="text-primary" />
                  {p.text}
                </li>
              ))}
            </ul>
          </div>
          <HeroDemo />
        </div>
      </div>

      <div className="container-page">
        <section aria-labelledby="how-h" className="mt-10 sm:mt-12">
          <p className="text-[0.85rem] font-bold uppercase tracking-[0.12em] text-primary">How it works</p>
          <h2 id="how-h" className="mt-1 text-[clamp(1.5rem,2.6vw,2rem)]">
            Three quiet steps, and most days only the first
          </h2>
          <ol className="relative mt-8 grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-6">
            <span className="absolute left-[16.6%] right-[16.6%] top-7 hidden h-0.5 bg-[linear-gradient(90deg,var(--primary),var(--heat-1),var(--heat-3))] opacity-30 md:block" aria-hidden />
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative flex flex-col items-start md:items-center md:text-center">
                <span
                  className={cn(
                    'relative z-10 inline-flex h-14 w-14 items-center justify-center rounded-full border-4 border-bg shadow-1',
                    i === 0 ? 'bg-primary-soft text-primary' : i === 1 ? 'bg-heat-1-soft text-heat-1' : 'bg-heat-3-soft text-heat-3',
                  )}
                >
                  <Icon name={s.icon} size={26} />
                </span>
                <span className="mt-3 text-[0.85rem] font-bold text-muted">Step {i + 1}</span>
                <h3 className="mt-0.5">{s.title}</h3>
                <p className="mt-1.5 max-w-sm text-muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="not-h" className="mt-14 rounded-lg border border-border bg-surface-2 p-5 sm:mt-16 sm:p-7">
          <h2 id="not-h" className="text-[1.2rem]">
            What StillHot is not
          </h2>
          <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {NOT.map((n) => (
              <li key={n.text} className="flex gap-3">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface text-primary shadow-1">
                  <Icon name={n.icon} size={18} />
                </span>
                <span className="pt-1">{n.text}</span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="explore-h" className="mt-14 sm:mt-16">
          <p className="text-[0.85rem] font-bold uppercase tracking-[0.12em] text-primary">Explore</p>
          <h2 id="explore-h" className="mt-1 text-[clamp(1.5rem,2.6vw,2rem)]">
            Try it, follow it, take it apart
          </h2>
          <ul className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {EXPLORE.map((e, k) => (
              <li key={e.to}>
                <Link
                  to={e.to}
                  className={cn(
                    'card-hover group flex h-full flex-col gap-3 rounded-lg border p-5 text-text no-underline shadow-1',
                    k === 0 ? 'border-primary/40 bg-primary-soft' : 'border-border bg-surface',
                  )}
                >
                  <span className="flex items-center gap-3">
                    <span className={cn('inline-flex h-11 w-11 items-center justify-center rounded-md', k === 0 ? 'bg-surface text-primary' : 'bg-primary-soft text-primary')}>
                      <Icon name={e.icon} />
                    </span>
                    <span className="text-[1.1rem] font-bold">{e.title}</span>
                    {k === 0 ? (
                      <Badge tone="primary" className="ml-auto shrink-0 whitespace-nowrap">
                        Start here
                      </Badge>
                    ) : null}
                  </span>
                  <span className="text-muted">{e.body}</span>
                  <span className="mt-auto inline-flex items-center gap-1 font-bold text-primary">
                    Open
                    <Icon name="chevronRight" size={18} className="transition-transform duration-[var(--motion)] group-hover:translate-x-1" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
