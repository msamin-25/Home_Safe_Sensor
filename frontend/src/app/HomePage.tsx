import { Link } from 'react-router';
import { Badge, Card, Icon, type IconName } from '@/components/ui';

const STEPS: Array<{ icon: IconName; title: string; body: string }> = [
  { icon: 'sensor', title: 'Sticks on above the stove', body: 'A small sensor reads how warm the cooktop is and notices movement. No wiring, no gas line, no app for the parent.' },
  { icon: 'personAway', title: 'Notices "hot, and no one around"', body: 'If the stove is still hot after several minutes with no one in the kitchen, it chimes gently in the kitchen first.' },
  { icon: 'phone', title: "Tells family, one step at a time", body: "Still no one? The first person on the list gets a message, then everyone. Anyone can tap “I'm calling”." },
];

const EXPLORE: Array<{ to: string; icon: IconName; title: string; body: string }> = [
  { to: '/simulator', icon: 'sparkle', title: 'Kitchen Simulator', body: 'Turn knobs, walk Dad out, see the family phone react. No hardware needed.' },
  { to: '/journeys', icon: 'map', title: 'Use-case journeys', body: "Follow Amina, Yusuf, Grace and Daniel, including when things go wrong." },
  { to: '/app', icon: 'users', title: 'Family app', body: 'The caregiver dashboard: calm status, plain-language timeline, one-tap replies.' },
  { to: '/setup', icon: 'qr', title: 'Setup in 5 minutes', body: 'Scan, name, mount, invite, test. Try it with a simulated device.' },
  { to: '/hardware', icon: 'cube', title: 'Hardware explorer', body: 'Rotate the enclosure, see every part, cost and the power budget.' },
  { to: '/economics', icon: 'chart', title: 'Economics', body: 'Directional unit economics: margin, channels, CAC and scale.' },
];

export default function HomePage() {
  return (
    <div className="container-page py-10 sm:py-14">
      <section className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[1.2fr_1fr]">
        <div>
          <Badge tone="heat-1" icon="waves">
            For families who worry about a stove left on
          </Badge>
          <h1 className="mt-4 text-[clamp(2rem,4.5vw,3.1rem)]">If the stove is still hot and no one&rsquo;s in the kitchen, the family finds out.</h1>
          <p className="mt-4 max-w-2xl text-[1.15rem] text-muted">
            StillHot is a small stick-on sensor for a parent who lives alone. They don&rsquo;t need an app, a new routine or any setup. You get a calm message
            on your phone only when it matters.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/simulator?scenario=04-walked-away-and-left" className="inline-flex min-h-14 items-center gap-2 rounded-md bg-primary px-6 text-[1.1rem] font-bold text-on-primary no-underline shadow-1 hover:bg-primary-hover">
              <Icon name="play" /> Try the simulator
            </Link>
            <Link to="/journeys" className="inline-flex min-h-14 items-center gap-2 rounded-md border-2 border-border-strong bg-surface px-6 text-[1.1rem] font-bold text-text no-underline hover:bg-surface-2">
              <Icon name="map" /> See it through Amina&rsquo;s eyes
            </Link>
          </div>
        </div>
        <Card className="bg-surface">
          <h2 className="text-[1.2rem]">What StillHot is not</h2>
          <ul className="mt-3 grid grid-cols-1 gap-2.5">
            {[
              ['It does not turn off the stove.', 'x'],
              ['It has no camera and no microphone.', 'eyeOff'],
              ["It's a reminder, not a certified safety device, and it can't promise to catch everything.", 'info'],
              ["It shows cooking events, never minute-by-minute tracking of your parent.", 'heart'],
            ].map(([t, i]) => (
              <li key={t} className="flex gap-3">
                <Icon name={i as IconName} className="mt-0.5 shrink-0 text-primary" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </Card>
      </section>

      <section aria-labelledby="how-h" className="mt-14">
        <h2 id="how-h">How it works</h2>
        <ol className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <Card className="h-full">
                <div className="mb-3 flex items-center gap-3">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary">
                    <Icon name={s.icon} size={26} />
                  </span>
                  <span className="text-[0.9rem] font-bold text-muted">Step {i + 1}</span>
                </div>
                <h3>{s.title}</h3>
                <p className="mt-1.5 text-muted">{s.body}</p>
              </Card>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="explore-h" className="mt-14">
        <h2 id="explore-h">Explore</h2>
        <ul className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {EXPLORE.map((e) => (
            <li key={e.to}>
              <Link to={e.to} className="group flex h-full flex-col gap-2 rounded-lg border border-border bg-surface p-5 text-text no-underline shadow-1 transition-colors hover:border-primary">
                <span className="flex items-center gap-2 text-[1.1rem] font-bold">
                  <Icon name={e.icon} className="text-primary" /> {e.title}
                  <Icon name="chevronRight" className="ml-auto text-muted transition-transform group-hover:translate-x-0.5" />
                </span>
                <span className="text-muted">{e.body}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
