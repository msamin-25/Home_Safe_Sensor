/**
 * /simulator — the Kitchen Simulator. Anyone can play with StillHot without
 * owning hardware. Left: kitchen. Centre: charts + state machine. Right: a
 * fictional family phone. Works fully offline (TS detector); with the backend
 * running it switches to the real backend simulator over WebSocket.
 */
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { Badge, Button, Callout, Card, Icon, LiveRegion, SimulatedBadge, cn } from '@/components/ui';
import { storyStartMinutes } from '@/detection/vectors';
import { backendAvailable, DEMO_MODE } from '@/lib/api';
import { mmss } from '@/lib/format';
import { NEXT_STEP_LABEL, STATE_INFO } from '@/lib/states';
import { FamilyPhone } from './components/FamilyPhone';
import { KitchenControls } from './components/KitchenControls';
import { KitchenScene } from './components/KitchenScene';
import { SimControls } from './components/SimControls';
import { StateDiagram } from './components/StateDiagram';
import { TempChart } from './components/TempChart';
import { useSim } from './engine/store';

function useAnimationLoop() {
  const running = useSim((s) => s.running);
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      useSim.getState().tick(now - last);
      last = now;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running]);
}

/** Space plays/pauses, → steps while paused. Only when focus isn't in a control, so forms and sliders keep their keys. */
function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const el = e.target as HTMLElement | null;
      if (el && el !== document.body && el.id !== 'main' && el.closest('input, select, textarea, button, a, [role="slider"], [role="button"], [role="tab"], [role="switch"], [contenteditable="true"]')) return;
      const sim = useSim.getState();
      if (e.key === ' ') {
        e.preventDefault();
        sim.setRunning(!sim.running);
      } else if (e.key === 'ArrowRight' && !sim.running) {
        e.preventDefault();
        sim.step();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

const LADDER: Array<{ label: string; color: string }> = [
  { label: 'Calm', color: 'bg-ok' },
  { label: 'Warm', color: 'bg-heat-1' },
  { label: 'No one seen', color: 'bg-heat-2' },
  { label: 'Chime', color: 'bg-heat-3' },
  { label: 'Family', color: 'bg-heat-4' },
];

/** How far along the escalation StillHot is: shape (filled segments) + label + colour. */
function EscalationMeter({ heat }: { heat: number }) {
  return (
    <div className="w-full">
      <p className="sr-only">
        Escalation: step {heat + 1} of {LADDER.length}, {LADDER[heat].label}.
      </p>
      <ol className="grid grid-cols-5 gap-1.5" aria-hidden>
        {LADDER.map((l, k) => (
          <li key={l.label} className="min-w-0">
            <span className="block h-2 overflow-hidden rounded-full bg-surface-3">
              <span
                className={cn('block h-full rounded-full transition-transform duration-[var(--motion-slow)] ease-[var(--ease)]', l.color)}
                style={{ transform: `scaleX(${k <= heat ? 1 : 0})`, transformOrigin: 'left' }}
              />
            </span>
            <span className={cn('mt-1 block truncate text-[0.75rem] leading-tight', k === heat ? 'font-bold text-text' : 'text-muted')}>{l.label}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function StoryProgress() {
  const story = useSim((s) => s.story);
  const idx = useSim((s) => s.storyIndex);
  if (!story) return null;
  const total = story.samples.length;
  const pct = Math.min(100, Math.round((idx / Math.max(1, total)) * 100));
  return (
    <div className="mt-3 flex items-center gap-3">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface/70" role="progressbar" aria-label="Story progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <div className="h-full rounded-full bg-primary transition-[width] duration-[var(--motion)]" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-[0.85rem] font-bold tabular text-muted">{pct}%</span>
    </div>
  );
}

function EngineBadge() {
  const engine = useSim((s) => s.engine);
  const status = useSim((s) => s.remoteStatus);
  const note = useSim((s) => s.remoteNote);
  const { connectRemote, disconnectRemote } = useSim.getState();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <SimulatedBadge />
      {engine === 'remote' ? (
        <Badge tone="primary" icon="wifi">
          Running on the StillHot backend
        </Badge>
      ) : (
        <Badge tone="neutral" icon="sparkle">
          Offline demo, running in your browser
        </Badge>
      )}
      {engine === 'remote' ? (
        <Button size="sm" variant="ghost" onClick={() => disconnectRemote()}>
          Use offline demo
        </Button>
      ) : DEMO_MODE ? null : (
        <Button size="sm" variant="ghost" loading={status === 'connecting'} onClick={() => void connectRemote()}>
          Connect to backend
        </Button>
      )}
      {note ? <span className="w-full text-[0.9rem] text-muted">{note}</span> : null}
    </div>
  );
}

function StatusCard() {
  const last = useSim((s) => s.last);
  const chime = useSim((s) => s.chime);
  const state = last?.state ?? 'IDLE';
  const info = STATE_INFO[state];
  const next = last?.next_step;
  return (
    <div className="flex flex-wrap items-center gap-3" data-testid="sim-state" data-state={state}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={state} initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ duration: 0.18 }} className="inline-flex">
          <Badge tone={info.tone} icon={info.icon} className="px-4 py-1.5 text-[1rem]">
            {info.label}
          </Badge>
        </motion.span>
      </AnimatePresence>
      {chime ? (
        <Badge tone="heat-3" icon="chime">
          Chiming in the kitchen
        </Badge>
      ) : null}
      <p className="w-full text-muted">{info.description}</p>
      <EscalationMeter heat={info.heat} />
      {next ? (
        <p className="flex w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md bg-surface-2 px-3 py-2 font-bold">
          <Icon name="clock" size={18} />
          {NEXT_STEP_LABEL[next.type] ?? next.type} in <span className="tabular">{mmss(next.in_s)}</span>
          <span className="font-normal text-muted">(if nothing changes)</span>
        </p>
      ) : null}
    </div>
  );
}

export default function SimulatorPage() {
  useAnimationLoop();
  useShortcuts();
  const [params] = useSearchParams();
  const tried = useRef(false);
  const s = useSim();
  const state = s.last?.state ?? 'IDLE';
  const reading = s.history.length ? s.history[s.history.length - 1].surface : null;

  // Load a story from the URL (?scenario=04-walked-away-and-left) and pick the engine.
  useEffect(() => {
    const scenario = params.get('scenario');
    if (scenario && scenario !== useSim.getState().storyId) void useSim.getState().loadScenario(scenario);
    if (tried.current) return;
    tried.current = true;
    if (params.get('engine') === 'local' || useSim.getState().engine === 'remote') return;
    void backendAvailable().then((ok) => {
      if (ok) void useSim.getState().connectRemote();
    });
  }, [params]);

  return (
    <div className="container-page py-6 sm:py-8">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl">
          <h1>Kitchen Simulator</h1>
          <p className="mt-2 text-[1.05rem] text-muted">
            Turn a burner on, walk Dad out of the kitchen, and watch what StillHot does, step by step. Or pick a guided story. Nothing here is a real home.
          </p>
        </div>
        <EngineBadge />
      </header>

      <Card className="mb-5">
        <SimControls />
      </Card>

      {s.mode === 'story' && s.story ? (
        <Callout tone="simulated" className="mb-5" title={`Story: ${s.story.title}`}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.p key={s.beat?.text ?? 'summary'} data-testid="story-beat" initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8 }} transition={{ duration: 0.2 }}>
              {s.beat?.text ?? s.story.summary}
            </motion.p>
          </AnimatePresence>
          {s.storyDone ? <p className="mt-1 font-bold">Story finished. Press Replay, or choose Free play to try it yourself.</p> : null}
          <StoryProgress />
        </Callout>
      ) : null}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1.1fr)_minmax(18rem,0.75fr)]">
        <section aria-labelledby="kitchen-h" className="flex flex-col gap-4">
          <Card padded={false} className="overflow-hidden">
            <h2 id="kitchen-h" className="sr-only">
              Kitchen
            </h2>
            <KitchenScene
              world={s.world}
              pan={s.thermal.pan}
              element={s.thermal.element}
              state={state}
              chime={s.chime}
              sensorView={s.sensorView}
              reading={reading}
              locked={s.mode === 'story'}
              onPerson={(p) => s.setWorld({ person: p })}
              onBurner={s.setBurner}
              onPot={s.togglePot}
              onOven={() => s.setWorld({ oven: s.world.oven === 'open' ? 'on' : s.world.oven === 'on' ? 'open' : 'on' })}
              onButton={s.pressButton}
            />
          </Card>
          <Card>
            <KitchenControls />
          </Card>
        </section>

        <section aria-labelledby="brain-h" className="flex flex-col gap-4">
          <Card>
            <h2 id="brain-h" className="mb-3 text-[1.2rem]">
              What StillHot thinks
            </h2>
            <StatusCard />
          </Card>
          <Card>
            <h2 className="mb-2 text-[1.2rem]">Temperature and movement</h2>
            <TempChart history={s.history} />
          </Card>
          <Card>
            <h2 className="mb-2 text-[1.2rem]">State machine</h2>
            <StateDiagram current={state} from={s.transition?.from ?? null} transitionAt={s.transition?.at ?? null} />
            <p className="mt-2 text-[0.9rem] text-muted">Thresholds are starting estimates, to be tuned with real-world feedback.</p>
          </Card>
        </section>

        <section aria-labelledby="phone-h" className="flex flex-col gap-3 xl:sticky xl:top-24 xl:self-start">
          <h2 id="phone-h" className="text-[1.2rem]">
            Family phone
          </h2>
          <FamilyPhone notes={s.phone} onRespond={(id, kind) => void s.respond(id, kind)} clockT={s.nextSampleT} startMinutes={storyStartMinutes(s.storyId)} />
          <p className="text-[0.9rem] text-muted">Amina is the first person on the alert list. Her replies change what happens in the kitchen.</p>
        </section>
      </div>
      <LiveRegion message={s.announce} />
    </div>
  );
}
