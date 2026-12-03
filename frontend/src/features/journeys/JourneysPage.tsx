/**
 * /journeys — scroll-driven storyboards per persona: trigger → purchase →
 * setup → first week → first real alert → resolution → trust, plus failure
 * paths and how the design recovers. The active step drives a sticky panel
 * (screen + system state + live simulator clip); on small screens the panel
 * content is shown inline.
 */
import { useEffect, useRef, useState } from 'react';
import { NavLink, useParams } from 'react-router';
import { Badge, Card, Icon, Tabs, cn } from '@/components/ui';
import { STATE_INFO } from '@/lib/states';
import { FAILURE_PATHS, JOURNEYS, PERSONAS, type Persona, type Step } from './data';
import { JourneySim } from './JourneySim';
import { ScreenMock } from './ScreenMock';

function SystemState({ step }: { step: Pick<Step, 'system' | 'systemNote'> }) {
  if (!step.system) {
    return (
      <p className="text-[0.95rem] text-muted">
        <span className="font-bold text-text">System: </span>
        {step.systemNote}
      </p>
    );
  }
  const info = STATE_INFO[step.system];
  return (
    <div className="grid grid-cols-1 gap-1.5">
      <Badge tone={info.tone} icon={info.icon} className="justify-self-start">
        System: {info.label}
      </Badge>
      <p className="text-[0.95rem] text-muted">{step.systemNote}</p>
    </div>
  );
}

function StepVisual({ step, persona }: { step: Step; persona: Persona }) {
  return (
    <div className="grid grid-cols-1 gap-4">
      <ScreenMock id={step.screen} parent={persona.parentLabel} />
      <SystemState step={step} />
      {step.sim ? <JourneySim key={`${step.id}-${step.sim.scenario}`} clip={step.sim} parent={persona.parentLabel} /> : null}
    </div>
  );
}

function PersonaPicker({ current }: { current: Persona['id'] }) {
  return (
    <nav aria-label="Personas">
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {PERSONAS.map((p) => (
          <li key={p.id}>
            <NavLink
              to={`/journeys/${p.id}`}
              aria-current={p.id === current ? 'page' : undefined}
              className={cn(
                'card-hover flex h-full items-start gap-3 rounded-lg border-2 p-4 text-text no-underline',
                p.id === current ? 'border-primary bg-primary-soft shadow-1' : 'border-border bg-surface',
              )}
            >
              <span
                className={cn(
                  'inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-[1.15rem] font-bold',
                  p.id === current ? 'bg-primary text-on-primary' : 'bg-surface-2 text-primary',
                )}
                aria-hidden
              >
                {p.name[0]}
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[1.15rem] font-bold">
                  {p.name}, {p.age}
                </span>
                <span className="text-[0.95rem] text-muted">{p.role}</span>
              </span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default function JourneysPage() {
  const params = useParams();
  const id = ((params['*'] || 'amina').split('/')[0] as Persona['id']) ?? 'amina';
  const persona = PERSONAS.find((p) => p.id === id) ?? PERSONAS[0];
  const steps = JOURNEYS[persona.id];
  const [active, setActive] = useState(steps[0].id);
  const refs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    setActive(steps[0].id);
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive((visible[0].target as HTMLElement).dataset.step ?? steps[0].id);
      },
      { rootMargin: '-35% 0px -50% 0px' },
    );
    for (const s of steps) {
      const el = refs.current[s.id];
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [steps]);

  const activeStep = steps.find((s) => s.id === active) ?? steps[0];
  const activeIdx = Math.max(0, steps.findIndex((s) => s.id === active));

  return (
    <div className="container-page py-8">
      <h1>Use-case journeys</h1>
      <p className="mt-2 max-w-3xl text-[1.05rem] text-muted">
        Four fictional people, from the worry that starts it to the trust that keeps it, including when things go wrong. Scroll through a journey; the panel
        shows what they see and what StillHot is doing.
      </p>
      <div className="mt-6">
        <PersonaPicker current={persona.id} />
      </div>

      <Card className="mt-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <h2 className="text-[1.4rem]">
              {persona.name}, {persona.age} · {persona.role}
            </h2>
            <p className="mt-1">{persona.summary}</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {persona.context.map((c) => (
                <li key={c}>
                  <Badge tone="neutral">{c}</Badge>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-[1rem]">Needs</h3>
            <ul className="mt-1 grid grid-cols-1 gap-1 text-[0.95rem]">
              {persona.needs.map((n) => (
                <li key={n} className="flex gap-2"><Icon name="check" size={18} className="mt-0.5 shrink-0 text-ok" />{n}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-[1rem]">Worries</h3>
            <ul className="mt-1 grid grid-cols-1 gap-1 text-[0.95rem]">
              {persona.worries.map((n) => (
                <li key={n} className="flex gap-2"><Icon name="attention" size={18} className="mt-0.5 shrink-0 text-heat-2" />{n}</li>
              ))}
            </ul>
          </div>
        </div>
      </Card>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
        <ol className="grid grid-cols-1 gap-6" aria-label={`${persona.name}'s journey`}>
          {steps.map((s, i) => (
            <li key={s.id} className="relative pl-12 sm:pl-14">
              {i < steps.length - 1 ? (
                <span className="absolute -bottom-6 left-[19px] top-12 w-0.5 overflow-hidden rounded-full bg-border sm:left-[23px]" aria-hidden>
                  <span className={cn('block w-full bg-primary transition-[height] duration-[var(--motion-slow)]', i < activeIdx ? 'h-full' : 'h-0')} />
                </span>
              ) : null}
              <span
                className={cn(
                  'absolute left-0 top-5 inline-flex h-10 w-10 items-center justify-center rounded-full border-2 font-bold tabular transition-[background-color,border-color,color,box-shadow] duration-[var(--motion)] sm:h-12 sm:w-12',
                  i < activeIdx ? 'border-primary bg-primary text-on-primary' : i === activeIdx ? 'border-primary bg-surface text-primary shadow-[var(--glow-primary)]' : 'border-border-strong bg-surface text-muted',
                )}
                aria-hidden
              >
                {i < activeIdx ? <Icon name="check" size={20} strokeWidth={3} /> : i + 1}
              </span>
              <article
                ref={(el) => {
                  refs.current[s.id] = el;
                }}
                data-step={s.id}
                aria-labelledby={`${s.id}-h`}
                className={cn('rounded-lg border-2 bg-surface p-5 transition-[border-color,box-shadow] duration-[var(--motion)]', s.id === active ? 'border-primary shadow-2' : 'border-border')}
              >
                <p className="text-[0.85rem] font-bold uppercase tracking-wide text-primary">
                  {i + 1}. {s.phase}
                </p>
                <h3 id={`${s.id}-h`} className="mt-1 text-[1.3rem]">
                  {s.title}
                </h3>
                <dl className="mt-3 grid grid-cols-1 gap-2.5">
                  {(
                    [
                      ['Feels', s.feels, 'heart'],
                      ['Does', s.does, 'hand'],
                      ['Sees', s.sees, 'eye'],
                    ] as const
                  ).map(([k, v, icon]) => (
                    <div key={k} className="grid grid-cols-1 gap-0.5 sm:grid-cols-[6.5rem_minmax(0,1fr)] sm:gap-2">
                      <dt className="flex items-center gap-1.5 font-bold text-muted">
                        <Icon name={icon} size={18} />
                        {k}
                      </dt>
                      <dd className="min-w-0 break-words">{v}</dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-4 lg:hidden">
                  <StepVisual step={s} persona={persona} />
                </div>
              </article>
            </li>
          ))}
        </ol>
        <aside className="hidden lg:block" aria-label="What they see and what StillHot is doing">
          <div className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto pb-4">
            <div className="mb-4 rounded-lg border border-border bg-surface p-3 shadow-1">
              <p className="flex items-baseline justify-between gap-3 text-[0.9rem] font-bold" aria-live="polite">
                <span className="min-w-0 truncate">{activeStep.title}</span>
                <span className="shrink-0 tabular text-muted">
                  Step {activeIdx + 1} of {steps.length}
                </span>
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
                <div className="h-full rounded-full bg-primary transition-[width] duration-[var(--motion-slow)]" style={{ width: `${((activeIdx + 1) / steps.length) * 100}%` }} />
              </div>
            </div>
            <div key={activeStep.id} className="page-enter">
              <StepVisual step={activeStep} persona={persona} />
            </div>
          </div>
        </aside>
      </div>

      <section aria-labelledby="fail-h" className="mt-14">
        <h2 id="fail-h">When things go wrong, and how the design recovers</h2>
        <p className="mt-2 max-w-3xl text-muted">No product catches everything. These paths are designed, tested in the simulator where possible, and written down honestly.</p>
        <Tabs
          className="mt-5"
          label="Failure paths"
          items={FAILURE_PATHS.map((f) => ({
            value: f.id,
            label: f.title,
            content: (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_0.9fr]">
                <Card>
                  <h3 className="text-[1.25rem]">{f.title}</h3>
                  <p className="mt-2"><strong>What happens: </strong>{f.whatHappens}</p>
                  <h4 className="mt-4 font-bold">How the design recovers</h4>
                  <ul className="mt-2 grid grid-cols-1 gap-2">
                    {f.recovery.map((r) => (
                      <li key={r} className="flex gap-2.5"><Icon name="check" className="mt-0.5 shrink-0 text-ok" />{r}</li>
                    ))}
                  </ul>
                </Card>
                <div className="grid grid-cols-1 content-start gap-4">
                  <ScreenMock id={f.screen} parent={persona.parentLabel} />
                  {f.system ? <SystemState step={{ system: f.system, systemNote: '' }} /> : null}
                  {f.sim ? <JourneySim clip={f.sim} parent={persona.parentLabel} /> : null}
                </div>
              </div>
            ),
          }))}
        />
      </section>
    </div>
  );
}
