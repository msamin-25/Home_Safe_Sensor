import { Button, SelectField, Slider, Switch, cn } from '@/components/ui';
import { BURNER_NAMES, type Place, type Stove } from '../engine/kitchen';
import { useSim } from '../engine/store';

const PLACES: Array<{ value: Place; label: string }> = [
  { value: 'in', label: 'In the kitchen, moving around' },
  { value: 'still', label: 'In the kitchen, standing still' },
  { value: 'table', label: "At the table (out of the motion sensor's view)" },
  { value: 'out', label: 'Out of the house' },
  { value: 'sleeping', label: 'Asleep in the bedroom' },
  { value: 'neighbour', label: 'A neighbour is in the kitchen' },
];

/** Standard form controls mirroring every interaction in the illustration. */
export function KitchenControls() {
  const world = useSim((s) => s.world);
  const locked = useSim((s) => s.mode === 'story');
  const setWorld = useSim((s) => s.setWorld);
  const setBurner = useSim((s) => s.setBurner);
  const togglePot = useSim((s) => s.togglePot);
  const pressButton = useSim((s) => s.pressButton);
  const sendPet = useSim((s) => s.sendPet);

  return (
    <fieldset disabled={locked} className="grid grid-cols-1 gap-4 disabled:opacity-60" aria-describedby={locked ? 'kc-locked' : undefined}>
      <legend className="mb-1 text-[1.1rem] font-bold">Kitchen controls</legend>
      {locked ? (
        <p id="kc-locked" className="text-muted">
          A story is playing. Switch to <strong>Free play</strong> to change the kitchen yourself.
        </p>
      ) : null}
      <SelectField label="Where is Dad?" value={world.person} onChange={(e) => setWorld({ person: e.target.value as Place })}>
        {PLACES.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
      </SelectField>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {BURNER_NAMES.map((name, i) => (
          <fieldset key={name} className={cn('rounded-md border p-3 transition-colors duration-[var(--motion)]', world.burners[i] > 0 ? 'border-heat-1/40 bg-heat-1-soft/40' : 'border-border')}>
            <legend className="px-1 font-bold">{name} burner</legend>
            <Slider label="Heat" min={0} max={10} value={world.burners[i]} onChange={(v) => setBurner(i, v)} format={(v) => (v === 0 ? 'Off' : `${v} of 10`)} />
            <Switch label="Pot on it" checked={world.pots[i]} onCheckedChange={() => togglePot(i)} />
          </fieldset>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
        <SelectField label="Oven" value={world.oven} onChange={(e) => setWorld({ oven: e.target.value as 'off' | 'on' | 'open' })}>
          <option value="off">Off</option>
          <option value="on">On, door closed</option>
          <option value="open">On, door open</option>
        </SelectField>
        <SelectField label="Stove type" value={world.stove} onChange={(e) => setWorld({ stove: e.target.value as Stove })} hint="On induction the sensor reads the pan, not the glass.">
          <option value="glass">Glass-top (radiant)</option>
          <option value="coil">Electric coil</option>
          <option value="gas">Gas</option>
          <option value="induction">Induction</option>
        </SelectField>
      </div>
      <Switch label="Home Wi-Fi is working" checked={world.wifi} onCheckedChange={(v) => setWorld({ wifi: v })} />
      <Switch label="Simulate a sensor fault" description="The IR sensor stops answering (e.g. a loose connector)." checked={world.sensorBlocked} onCheckedChange={(v) => setWorld({ sensorBlocked: v })} />
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" icon="hand" onClick={pressButton} disabled={false}>
          Press &ldquo;I&rsquo;m here&rdquo; on the device
        </Button>
        <Button variant="secondary" icon="paw" onClick={sendPet}>
          Send the cat past
        </Button>
      </div>
    </fieldset>
  );
}
