/**
 * /hardware — interactive device explorer: rotatable exploded 3D view from
 * the generated STLs, part → role + BOM line + cost per volume tier, wiring
 * diagram, power budget, and the full BOM. All costs are estimates.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge, Button, Callout, Card, CardHeader, EstimateBadge, Icon, ScrollRegion, Slider, Tabs, cn } from '@/components/ui';
import { money } from '@/lib/format';
import { BOM, TIERS, bomTotal, lineCost, type Tier } from './bom';
import { DEFAULT_POWER, powerBudget, type PowerInputs } from './power';
import { Viewer3D, type Manifest, type ViewerHandle } from './Viewer3D';

function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

const TIER_LABEL: Record<Tier, string> = { 1: '×1', 100: '×100', 1000: '×1k', 10000: '×10k' };

function TierTable({ ids }: { ids: string[] }) {
  const rows = BOM.filter((r) => ids.includes(r.id));
  return (
    <ScrollRegion label="Cost per volume tier">
      <table className="w-full min-w-[30rem] text-left text-[0.95rem]">
        <caption className="sr-only">Cost per unit at each volume, in CAD (estimates)</caption>
        <thead>
          <tr className="border-b border-border text-muted">
            <th scope="col" className="py-2 pr-2">BOM line</th>
            {TIERS.map((t) => (
              <th key={t} scope="col" className="py-2 pr-2 text-right tabular">{TIER_LABEL[t]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-border/60 align-top">
              <th scope="row" className="py-2 pr-2 font-normal">
                <span className="font-bold">{r.part}</span>
                {r.qty > 1 ? <span className="text-muted"> ×{r.qty}</span> : null}
                <span className="block text-[0.85rem] text-muted">{r.function}</span>
              </th>
              {TIERS.map((t) => (
                <td key={t} className="py-2 pr-2 text-right tabular">{money(lineCost(r, t))}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

function DeviceTab() {
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [error, setError] = useState(false);
  const [explode, setExplode] = useState(0.6);
  const [selected, setSelected] = useState<string | null>('sensor');
  const viewer = useRef<ViewerHandle>(null);
  const gl = useMemo(() => webglAvailable(), []);

  useEffect(() => {
    fetch('/models/manifest.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('missing'))))
      .then((m: Manifest) => setManifest(m))
      .catch(() => setError(true));
  }, []);

  const part = manifest?.parts.find((p) => p.id === selected) ?? null;

  if (error) {
    return (
      <Callout tone="info" title="The 3D model hasn't been built yet">
        Run <code className="font-mono">make enclosure</code> to generate the STL files from the CadQuery model.
      </Callout>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="grid grid-cols-1 content-start gap-3">
        <div className="stage relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-border shadow-1">
          {manifest && gl ? (
            <>
              <Viewer3D ref={viewer} manifest={manifest} explode={explode} selected={selected} onSelect={setSelected} />
              <span className="pointer-events-none absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full border border-border bg-surface/90 px-3 py-1 text-[0.8rem] font-bold text-muted shadow-1 backdrop-blur" aria-hidden>
                <Icon name="hand" size={15} /> Drag to rotate · scroll to zoom
              </span>
            </>
          ) : manifest && !gl ? (
            <div className="flex h-full items-center justify-center p-6 text-center text-muted">3D needs WebGL, which isn&rsquo;t available here. The parts list and costs still work.</div>
          ) : (
            <div className="h-full animate-pulse" role="status" aria-label="Loading 3D model" />
          )}
        </div>
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_auto]">
          <Slider label="Exploded view" min={0} max={1} step={0.05} value={explode} onChange={setExplode} format={(v) => (v === 0 ? 'Assembled' : `${Math.round(v * 100)}%`)} />
          <div className="flex gap-1" role="group" aria-label="Rotate the model">
            <Button variant="secondary" size="sm" onClick={() => viewer.current?.rotate(-30)} aria-label="Rotate left">
              <Icon name="chevronLeft" />
            </Button>
            <Button variant="secondary" size="sm" onClick={() => viewer.current?.rotate(30)} aria-label="Rotate right">
              <Icon name="chevronRight" />
            </Button>
            <Button variant="ghost" size="sm" icon="reset" onClick={() => viewer.current?.reset()}>
              Reset view
            </Button>
          </div>
        </div>
        <p className="text-[0.9rem] text-muted">Drag to rotate, scroll or pinch to zoom, click a part. Generated from <code className="font-mono">hardware/enclosure/enclosure.py</code>.</p>
      </div>
      <div className="grid grid-cols-1 content-start gap-4">
        <nav aria-label="Parts">
          <ul className="flex flex-wrap gap-2">
            {manifest?.parts.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  aria-pressed={selected === p.id}
                  onClick={() => setSelected(p.id)}
                  className={cn(
                    'inline-flex min-h-12 items-center gap-2 rounded-full border-2 px-3 font-bold transition-[background-color,border-color,transform] duration-[var(--motion-fast)] active:scale-[0.97]',
                    selected === p.id ? 'border-primary bg-primary-soft text-primary' : 'border-border bg-surface hover:border-primary/50',
                  )}
                >
                  <span className="h-3.5 w-3.5 rounded-full border border-border-strong" style={{ background: p.color }} aria-hidden />
                  {p.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        {part ? (
          <Card key={part.id} aria-live="polite" className="page-enter">
            <h3 className="flex items-center gap-2.5 text-[1.25rem]">
              <span className="h-4 w-4 rounded-full border border-border-strong" style={{ background: part.color }} aria-hidden />
              {part.label}
            </h3>
            <p className="mt-1">{part.role}</p>
            <p className="mt-2 text-[0.9rem] text-muted">Size ≈ {part.bbox_mm.join(' × ')} mm</p>
            <div className="mt-4">
              <TierTable ids={part.bom} />
            </div>
            <EstimateBadge label="Estimated prices, CAD, Nov 2026, not quotes" className="mt-3" />
          </Card>
        ) : (
          <Card>
            <p className="text-muted">Select a part to see what it does and what it costs at each volume.</p>
          </Card>
        )}
      </div>
    </div>
  );
}

function PowerTab() {
  const [p, setP] = useState<PowerInputs>(DEFAULT_POWER);
  const r = powerBudget(p);
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader title="Backup battery estimate" subtitle="USB is the normal power. Two AAA cells keep it running in a power cut or when unplugged." />
        <div className="grid grid-cols-1 gap-4">
          <Slider label="Cooking per day" min={0} max={6} step={0.5} value={p.cookingHoursPerDay} onChange={(v) => setP({ ...p, cookingHoursPerDay: v })} format={(v) => `${v} h`} />
          <Slider label="Wi-Fi check-in while idle" min={5} max={60} step={5} value={p.heartbeatMin} onChange={(v) => setP({ ...p, heartbeatMin: v })} format={(v) => `every ${v} min`} />
          <Slider label="Stove check while cold" min={15} max={120} step={15} value={p.idleCheckS} onChange={(v) => setP({ ...p, idleCheckS: v })} format={(v) => `every ${v} s`} />
        </div>
      </Card>
      <Card>
        <CardHeader title="Results" action={<EstimateBadge />} />
        <dl className="grid grid-cols-2 gap-3">
          {[
            ['Backup life (on battery only)', `${Math.round(r.batteryDays)} days`],
            ['Cooking time on battery', `${Math.round(r.hotHoursOnBattery)} h`],
            ['Average while idle', `${(r.idleAvgMa * 1000).toFixed(0)} µA`],
            ['Average while hot', `${r.hotAvgMa.toFixed(0)} mA`],
            ['USB power draw', `${r.usbWatts.toFixed(2)} W`],
            ['USB energy per year', `${r.usbKwhPerYear.toFixed(1)} kWh`],
          ].map(([k, v]) => (
            <div key={k} className="rounded-md bg-surface-2 p-3">
              <dt className="text-[0.9rem] text-muted">{k}</dt>
              <dd className="text-[1.35rem] font-bold tabular">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-[0.9rem] text-muted">
          On battery, StillHot sleeps while the stove is cold (waking on motion or a timer) and stays awake while it&rsquo;s hot. A &ldquo;battery low&rdquo; message goes to the
          first person on the list, at most once a day and never in their quiet hours. Currents are datasheet-based estimates, to be measured.
        </p>
      </Card>
    </div>
  );
}

function BomTab() {
  const [tier, setTier] = useState<Tier>(1000);
  const cats = Array.from(new Set(BOM.map((r) => r.category)));
  return (
    <Card>
      <CardHeader
        title="Bill of materials"
        subtitle="From hardware/bom.csv. Every price is an estimate (CAD, November 2026), not a supplier quote."
        action={
          <div className="flex flex-wrap gap-1" role="group" aria-label="Volume tier">
            {TIERS.map((t) => (
              <Button key={t} size="sm" variant={tier === t ? 'primary' : 'quiet'} aria-pressed={tier === t} onClick={() => setTier(t)}>
                {TIER_LABEL[t]}
              </Button>
            ))}
          </div>
        }
      />
      <ScrollRegion label="Bill of materials table">
        <table className="w-full min-w-[40rem] text-left text-[0.95rem]">
          <caption className="sr-only">Bill of materials at {TIER_LABEL[tier]} units</caption>
          <thead>
            <tr className="border-b-2 border-border text-muted">
              <th scope="col" className="py-2 pr-3">Part</th>
              <th scope="col" className="py-2 pr-3">Category</th>
              <th scope="col" className="py-2 pr-3 text-right">Qty</th>
              <th scope="col" className="py-2 text-right">Per unit</th>
            </tr>
          </thead>
          <tbody>
            {BOM.map((r) => (
              <tr key={r.id} className="border-b border-border/60 align-top">
                <th scope="row" className="py-2 pr-3 font-normal">
                  <span className="font-bold">{r.part}</span>
                  {r.notes ? <span className="block text-[0.85rem] text-muted">{r.notes}</span> : null}
                </th>
                <td className="py-2 pr-3">{r.category}</td>
                <td className="py-2 pr-3 text-right tabular">{r.qty}</td>
                <td className="py-2 text-right tabular">{money(lineCost(r, tier))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-bold">
              <th scope="row" colSpan={3} className="py-2 pr-3">Device + in-box accessories (excl. packaging)</th>
              <td className="py-2 text-right tabular">{money(bomTotal(tier, ['packaging']))}</td>
            </tr>
            <tr className="font-bold">
              <th scope="row" colSpan={3} className="py-2 pr-3">Including packaging</th>
              <td className="py-2 text-right tabular" data-testid="bom-total">{money(bomTotal(tier))}</td>
            </tr>
          </tfoot>
        </table>
      </ScrollRegion>
      <p className="mt-3 flex flex-wrap gap-2">
        {cats.map((c) => (
          <Badge key={c} tone="neutral">{c}: {money(BOM.filter((r) => r.category === c).reduce((s, r) => s + lineCost(r, tier), 0))}</Badge>
        ))}
      </p>
    </Card>
  );
}

export default function HardwarePage() {
  return (
    <div className="container-page py-8">
      <h1>Hardware explorer</h1>
      <p className="mt-2 max-w-3xl text-[1.05rem] text-muted">
        A small puck that sticks under the range hood: one infrared temperature sensor, one motion sensor, one button, a chime and a light. No camera, no
        microphone, no wiring to the stove.
      </p>
      <Callout tone="info" className="mt-4" title="Prototype design">
        Not certified. CSA/UL safety, ISED radio and other approvals are listed as a roadmap in <code className="font-mono">docs/certification-roadmap.md</code>, not claimed.
      </Callout>
      <Tabs
        className="mt-6"
        label="Hardware views"
        items={[
          { value: 'device', label: '3D device', content: <DeviceTab /> },
          {
            value: 'wiring',
            label: 'Wiring',
            content: (
              <Card>
                <img src="/wiring.svg" alt="Wiring diagram: the ESP32-C3 connects to the IR sensor over I2C (GPIO6/7), the PIR on GPIO3, the I'm-here button on GPIO4, the buzzer on GPIO21, the LED on GPIO5 and GPIO10, and battery and USB sense dividers on GPIO0 and GPIO1. USB-C power goes through a 3.3 V regulator; two AAA cells and a boost converter take over through an ideal-diode switch." className="w-full rounded-md" />
                <p className="mt-3 text-[0.9rem] text-muted">Full net list and power budget: <code className="font-mono">hardware/schematic.md</code>.</p>
              </Card>
            ),
          },
          { value: 'power', label: 'Power budget', content: <PowerTab /> },
          { value: 'bom', label: 'Bill of materials', content: <BomTab /> },
        ]}
      />
    </div>
  );
}
