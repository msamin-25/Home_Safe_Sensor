import { Button, Icon, SelectField, Slider, Switch } from '@/components/ui';
import { VECTOR_INDEX } from '@/detection/vectors';
import { mmss } from '@/lib/format';
import { useSim } from '../engine/store';

export function SimControls() {
  const running = useSim((s) => s.running);
  const speed = useSim((s) => s.speed);
  const simT = useSim((s) => s.nextSampleT);
  const storyId = useSim((s) => s.storyId);
  const sensorView = useSim((s) => s.sensorView);
  const storyDone = useSim((s) => s.storyDone);
  const { setRunning, setSpeed, step, reset, loadScenario, setSensorView } = useSim.getState();

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[auto_minmax(12rem,1fr)_minmax(14rem,1.2fr)_auto] lg:items-end">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Playback">
        <Button icon={running ? 'pause' : 'play'} onClick={() => setRunning(!running)} size="lg" aria-pressed={running} data-testid="play">
          {running ? 'Pause' : storyDone ? 'Replay' : 'Play'}
        </Button>
        <Button variant="secondary" icon="step" onClick={step} disabled={running} aria-label="Step 10 seconds forward">
          Step
        </Button>
        <Button variant="ghost" icon="reset" onClick={reset}>
          Reset
        </Button>
        <span className="ml-1 inline-flex min-h-12 items-center gap-1.5 rounded-md border border-border bg-surface-2 px-3 font-bold tabular">
          <Icon name="clock" size={18} className="text-muted" />
          <span className="sr-only">Simulated time </span>
          {mmss(simT)}
        </span>
      </div>
      <Slider label="Speed" min={1} max={60} value={speed} onChange={setSpeed} format={(v) => `${v}× real time`} />
      <SelectField label="Scenario" value={storyId ?? ''} onChange={(e) => void loadScenario(e.target.value || null)} data-testid="scenario">
        <option value="">Free play</option>
        <optgroup label="Guided stories (golden test scenarios)">
          {VECTOR_INDEX.map((v) => (
            <option key={v.id} value={v.id}>
              {v.title}
            </option>
          ))}
        </optgroup>
      </SelectField>
      <Switch label="What the sensor sees" checked={sensorView} onCheckedChange={setSensorView} className="lg:min-w-[15rem]" />
      <p className="hidden text-[0.85rem] text-muted lg:col-span-4 lg:block">
        Shortcuts: <kbd>Space</kbd> play or pause · <kbd>→</kbd> step 10 seconds (while paused)
      </p>
    </div>
  );
}
