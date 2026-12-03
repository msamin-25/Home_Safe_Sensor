/**
 * /economics — unit economics calculator. Every number is a directional
 * estimate on untested assumptions, and is labelled as such.
 */
import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge, Button, Callout, Card, CardHeader, EstimateBadge, Icon, Slider, Switch, TextField, cn } from '@/components/ui';
import { money } from '@/lib/format';
import { TIERS, type Tier } from '../hardware/bom';
import { byVolume, compute, DEFAULT_INPUTS, type EconInputs } from './model';

function Num({ label, value, onChange, step = 0.5, min = 0, prefix, suffix }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; prefix?: string; suffix?: string }) {
  return (
    <TextField
      label={`${label}${prefix || suffix ? ` (${[prefix, suffix].filter(Boolean).join(' ')})` : ''}`}
      type="number"
      inputMode="decimal"
      step={step}
      min={min}
      value={Number.isFinite(value) ? value : 0}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}

const fmtRatio = (r: number) => (Number.isFinite(r) ? `${r.toFixed(2)}×` : '∞');

/** Ratio vs the scaling-ready line. Decorative: the number and badge beside it carry the meaning. */
function RatioMeter({ ratio, threshold }: { ratio: number; threshold: number }) {
  const max = Math.max(4, threshold * 1.6);
  const pct = Number.isFinite(ratio) ? Math.min(100, Math.max(0, (ratio / max) * 100)) : 100;
  const line = (threshold / max) * 100;
  return (
    <div className="relative mb-3 mt-2 h-2.5 rounded-full bg-surface-3" aria-hidden>
      <div className={cn('h-full rounded-full transition-[width,background-color] duration-[var(--motion)]', ratio >= threshold ? 'bg-ok' : 'bg-heat-2')} style={{ width: `${pct}%` }} />
      <span className="absolute -bottom-1.5 -top-1.5 w-0.5 rounded-full bg-text" style={{ left: `${line}%` }} />
    </div>
  );
}

export default function EconomicsPage() {
  const [i, setI] = useState<EconInputs>(DEFAULT_INPUTS);
  const set = (patch: Partial<EconInputs>) => setI((x) => ({ ...x, ...patch }));
  const r = useMemo(() => compute(i), [i]);
  const vol = useMemo(() => byVolume(i), [i]);
  const b = r.blended;

  const rows: Array<[string, number]> = [
    ['Revenue after refunds', b.revenue],
    ['Payment fees', -b.paymentFees],
    ['Bill of materials', -b.bom],
    ['Packaging', -b.packaging],
    ['Tooling (amortised)', -b.tooling],
    ['Shipping', -b.shipping],
    ['Returns handling', -b.returns],
    ['Cloud (device lifetime)', -b.cloud],
    ['Support', -b.support],
    ...(i.plan.enabled ? ([['Alert plan margin', b.planMargin]] as Array<[string, number]>) : []),
  ];

  return (
    <div className="container-page py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-3xl">
          <h1>Economics calculator</h1>
          <p className="mt-2 text-[1.05rem] text-muted">Does a $50 one-time device work as a business? Adjust the assumptions and see the contribution margin, CM:CAC and how scale changes things.</p>
        </div>
        <EstimateBadge label="Directional estimate · untested assumptions" />
      </div>
      <Callout tone="info" className="mt-4" title="Read this first">
        Prices, costs and acquisition costs below are assumptions for exploring the model. They are not forecasts, quotes or results. BOM costs come from{' '}
        <code className="font-mono">hardware/bom.csv</code> (estimates, November 2026).
      </Callout>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="grid grid-cols-1 content-start gap-5">
          <Card>
            <CardHeader title="Price & volume" />
            <div className="grid grid-cols-1 gap-4">
              <Slider label="Device price (CAD)" min={30} max={120} step={1} value={i.price} onChange={(v) => set({ price: v })} format={(v) => money(v, 0)} />
              <div role="group" aria-label="Volume tier for BOM pricing">
                <p className="mb-1 font-bold">Volume tier (sets BOM cost)</p>
                <div className="flex flex-wrap gap-2">
                  {TIERS.map((t: Tier) => (
                    <Button key={t} size="sm" variant={i.tier === t ? 'primary' : 'quiet'} aria-pressed={i.tier === t} onClick={() => set({ tier: t })}>
                      {t === 1 ? '1 unit' : `${t.toLocaleString('en-CA')} units`}
                    </Button>
                  ))}
                </div>
              </div>
              <Switch label="Amortise injection-mould tooling" description={`${money(i.toolingCost, 0)} over ${i.toolingUnits.toLocaleString('en-CA')} units (1,000+ tiers)`} checked={i.includeTooling} onCheckedChange={(v) => set({ includeTooling: v })} />
            </div>
          </Card>
          <Card>
            <CardHeader title="Unit costs" subtitle="Per device, estimates." />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Num label="Packaging" prefix="$" value={i.packaging} onChange={(v) => set({ packaging: v })} step={0.05} />
              <Num label="Shipping to customer" prefix="$" value={i.shipping} onChange={(v) => set({ shipping: v })} />
              <Num label="Support per unit" prefix="$" value={i.supportPerUnit} onChange={(v) => set({ supportPerUnit: v })} />
              <Num label="Cloud per device per month" prefix="$" value={i.cloudPerMonth} onChange={(v) => set({ cloudPerMonth: v })} step={0.01} />
              <Num label="Device lifetime" suffix="months" value={i.lifetimeMonths} onChange={(v) => set({ lifetimeMonths: v })} step={1} />
              <Num label="Return rate" suffix="%" value={i.returnRate} onChange={(v) => set({ returnRate: v })} step={0.5} />
              <Num label="Payment fee" suffix="%" value={i.paymentPct} onChange={(v) => set({ paymentPct: v })} step={0.1} />
              <Num label="Payment fee, fixed" prefix="$" value={i.paymentFixed} onChange={(v) => set({ paymentFixed: v })} step={0.05} />
            </div>
          </Card>
          <Card>
            <CardHeader title="Channel mix & CAC" subtitle={r.shareSum === 100 ? 'Shares add up to 100%.' : `Shares add up to ${r.shareSum}%; they're scaled to 100% for the results.`} />
            <div className="grid grid-cols-1 gap-4">
              {i.channels.map((c, k) => (
                <fieldset key={c.id} className="grid grid-cols-1 gap-3 rounded-lg border border-border p-3 sm:grid-cols-3">
                  <legend className="px-1 font-bold">{c.label}</legend>
                  <Num label="Share" suffix="%" value={c.share} step={5} onChange={(v) => set({ channels: i.channels.map((x, j) => (j === k ? { ...x, share: v } : x)) })} />
                  <Num label="CAC" prefix="$" value={c.cac} step={1} onChange={(v) => set({ channels: i.channels.map((x, j) => (j === k ? { ...x, cac: v } : x)) })} />
                  <Num label="Discount" suffix="%" value={c.discountPct} step={5} onChange={(v) => set({ channels: i.channels.map((x, j) => (j === k ? { ...x, discountPct: v } : x)) })} />
                </fieldset>
              ))}
            </div>
          </Card>
          <Card>
            <CardHeader title="Optional alert plan" subtitle="Multi-recipient alerts, SMS fallback, cellular (LTE-M) for homes without Wi-Fi." />
            <Switch label="Include the alert plan" checked={i.plan.enabled} onCheckedChange={(v) => set({ plan: { ...i.plan, enabled: v } })} />
            {i.plan.enabled ? (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Num label="Plan price per month" prefix="$" value={i.plan.pricePerMonth} onChange={(v) => set({ plan: { ...i.plan, pricePerMonth: v } })} step={0.25} />
                <Num label="Plan cost per month" prefix="$" value={i.plan.costPerMonth} onChange={(v) => set({ plan: { ...i.plan, costPerMonth: v } })} step={0.1} />
                <Num label="Buyers who subscribe" suffix="%" value={i.plan.attachPct} onChange={(v) => set({ plan: { ...i.plan, attachPct: v } })} step={5} />
                <Num label="Months subscribed" value={i.plan.months} onChange={(v) => set({ plan: { ...i.plan, months: v } })} step={1} />
              </div>
            ) : null}
          </Card>
          <Card>
            <Slider label="“Scaling-ready” threshold (CM:CAC)" min={1} max={3} step={0.1} value={i.scalingThreshold} onChange={(v) => set({ scalingThreshold: v })} format={(v) => `${v.toFixed(1)}×`} />
            <Button variant="ghost" icon="reset" className="mt-2" onClick={() => setI(DEFAULT_INPUTS)}>
              Reset assumptions
            </Button>
          </Card>
        </div>

        <div className="grid grid-cols-1 content-start gap-5 xl:sticky xl:top-24">
          <Card>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-border/70 bg-surface-2 p-4">
                <p className="font-bold text-muted">Contribution margin per unit</p>
                <p className={`mt-1 text-[2.2rem] font-bold tabular ${b.cm >= 0 ? 'text-ok' : 'text-heat-3'}`} data-testid="cm">
                  {money(b.cm)}
                </p>
                <p className="text-[0.9rem] text-muted">Blended across channels · est.</p>
              </div>
              <div className="rounded-lg border border-border/70 bg-surface-2 p-4" aria-live="polite">
                <p className="font-bold text-muted">CM : CAC</p>
                <p className="mt-1 text-[2.2rem] font-bold tabular" data-testid="ratio">
                  {fmtRatio(r.ratio)}
                </p>
                <RatioMeter ratio={r.ratio} threshold={i.scalingThreshold} />
                {r.scalingReady ? (
                  <Badge tone="ok" icon="checkCircle">Scaling-ready (≥ {i.scalingThreshold.toFixed(1)}×)</Badge>
                ) : (
                  <Badge tone="heat-2" icon="attention">Not yet scaling-ready (needs ≥ {i.scalingThreshold.toFixed(1)}×)</Badge>
                )}
                <p className="mt-1 text-[0.9rem] text-muted">Blended CAC {money(r.blendedCac)} · est.</p>
              </div>
            </div>
          </Card>
          <Card>
            <CardHeader title="Where the money goes" subtitle={`Per unit at ${i.tier.toLocaleString('en-CA')} units, blended · est.`} />
            <table className="w-full text-[0.98rem]">
              <caption className="sr-only">Contribution margin breakdown per unit</caption>
              <tbody>
                {rows.map(([k, v]) => (
                  <tr key={k} className="border-b border-border/60">
                    <th scope="row" className="py-1.5 text-left font-normal">{k}</th>
                    <td className={`py-1.5 text-right tabular ${v < 0 ? 'text-muted' : ''}`}>{v < 0 ? `−${money(-v)}` : money(v)}</td>
                  </tr>
                ))}
                <tr className="font-bold">
                  <th scope="row" className="py-2 text-left">Contribution margin</th>
                  <td className="py-2 text-right tabular">{money(b.cm)}</td>
                </tr>
              </tbody>
            </table>
          </Card>
          <Card>
            <CardHeader title="Margin vs volume" subtitle="Same assumptions, BOM at each volume tier · est." />
            <div aria-hidden style={{ height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={vol} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                  <XAxis dataKey="label" stroke="var(--text-muted)" fontSize={12} />
                  <YAxis stroke="var(--text-muted)" fontSize={12} tickFormatter={(v: number) => `$${v}`} />
                  <Tooltip formatter={(v: number) => money(v)} contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, color: 'var(--text)' }} />
                  <ReferenceLine y={0} stroke="var(--border-strong)" />
                  <Bar dataKey="cm" name="CM per unit" isAnimationActive={false} radius={[6, 6, 0, 0]}>
                    {vol.map((v) => (
                      <Cell key={v.tier} fill={v.cm >= 0 ? 'var(--ok)' : 'var(--heat-2)'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div aria-hidden className="mt-3" style={{ height: 150 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={vol} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                  <XAxis dataKey="label" stroke="var(--text-muted)" fontSize={12} />
                  <YAxis stroke="var(--text-muted)" fontSize={12} tickFormatter={(v: number) => `${v}×`} />
                  <ReferenceLine y={i.scalingThreshold} stroke="var(--primary)" strokeDasharray="6 4" />
                  <Line dataKey="ratio" name="CM:CAC" stroke="var(--primary)" strokeWidth={3} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <table className="mt-3 w-full text-[0.95rem]">
              <caption className="text-left text-[0.9rem] text-muted">Margin and CM:CAC by volume (est.). The dashed line is the scaling-ready threshold.</caption>
              <thead>
                <tr className="border-b border-border text-muted">
                  <th scope="col" className="py-1 text-left">Units</th>
                  <th scope="col" className="py-1 text-right">BOM</th>
                  <th scope="col" className="py-1 text-right">CM / unit</th>
                  <th scope="col" className="py-1 text-right">CM:CAC</th>
                </tr>
              </thead>
              <tbody>
                {vol.map((v) => (
                  <tr key={v.tier} className="border-b border-border/60">
                    <th scope="row" className="py-1 text-left font-normal tabular">{v.label}</th>
                    <td className="py-1 text-right tabular">{money(v.cogs)}</td>
                    <td className="py-1 text-right tabular">{money(v.cm)}</td>
                    <td className="py-1 text-right tabular">{v.ratio === null ? '∞' : `${v.ratio.toFixed(2)}×`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Card>
            <CardHeader title="By channel" subtitle="est." />
            <ul className="grid grid-cols-1 gap-2">
              {r.perChannel.map((p) => (
                <li key={p.channel.id} className="flex flex-wrap items-center gap-2 rounded-md bg-surface-2 px-3 py-2">
                  <span className="font-bold">{p.channel.label}</span>
                  <span className="text-muted">{Math.round(r.shares[p.channel.id] * 100)}%</span>
                  <span className="ml-auto tabular">CM {money(p.b.cm)}</span>
                  <Badge tone={Number.isFinite(p.ratio) && p.ratio < i.scalingThreshold ? 'heat-2' : 'ok'} icon={Number.isFinite(p.ratio) && p.ratio < i.scalingThreshold ? 'attention' : 'check'}>
                    {fmtRatio(p.ratio)}
                  </Badge>
                </li>
              ))}
            </ul>
            <p className="mt-3 flex gap-2 text-[0.9rem] text-muted">
              <Icon name="info" size={18} className="mt-0.5 shrink-0" />
              Partner and insurer channels trade a lower price for much cheaper acquisition and bulk shipping, which is why the channel mix matters as much as the BOM.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
