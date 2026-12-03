import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { mmss } from '@/lib/format';
import type { HistoryPoint } from '../engine/store';

export interface TempChartProps {
  history: HistoryPoint[];
  height?: number;
  compact?: boolean;
}

/**
 * Live surface/ambient temperatures with the "hot line" (ambient + 25 °C,
 * an estimate) and a presence strip underneath. Animation is off: data
 * updates are the motion, and it respects reduced-motion users.
 */
export function TempChart({ history, height = 220, compact }: TempChartProps) {
  const data = history.map((p) => ({ ...p, minute: p.t / 60 }));
  const last = history[history.length - 1];
  const lastSeen = [...history].reverse().find((p) => p.presence);
  const summary = last
    ? `Latest reading ${last.surface === null ? 'unavailable' : `${last.surface.toFixed(1)} °C`}, hot line ${last.threshold?.toFixed(0) ?? 'unknown'} °C. ${
        lastSeen ? `Movement last seen at ${mmss(lastSeen.t)}.` : 'No movement seen yet.'
      }`
    : 'No readings yet. Press Play.';

  return (
    <figure className="w-full">
      <figcaption className="sr-only">{summary}</figcaption>
      <div aria-hidden style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
            <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
            <XAxis dataKey="minute" type="number" domain={['dataMin', 'dataMax']} allowDecimals={false} tickFormatter={(m: number) => `${Math.round(m)}m`} stroke="var(--text-muted)" fontSize={12} tickLine={false} />
            <YAxis domain={[0, (max: number) => Math.max(80, Math.ceil(max / 20) * 20)]} stroke="var(--text-muted)" fontSize={12} unit="°" tickLine={false} axisLine={false} />
            {!compact && (
              <Tooltip
                formatter={(v: number | string, name: string) => [typeof v === 'number' ? `${v.toFixed(1)} °C` : v, name]}
                labelFormatter={(m: number) => `t = ${mmss(m * 60)}`}
                contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, color: 'var(--text)' }}
              />
            )}
            <Line name="Hot line (estimate)" type="stepAfter" dataKey="threshold" stroke="var(--chart-threshold)" strokeDasharray="6 5" dot={false} isAnimationActive={false} strokeWidth={2} />
            <Line name="Ambient" type="monotone" dataKey="ambient" stroke="var(--chart-ambient)" dot={false} isAnimationActive={false} strokeWidth={2} />
            <Line name="Stove (sensor)" type="monotone" dataKey="surface" stroke="var(--chart-surface)" dot={false} isAnimationActive={false} strokeWidth={3} connectNulls={false} />
            {last ? <ReferenceLine x={last.t / 60} stroke="var(--border-strong)" /> : null}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div aria-hidden className="mt-1" style={{ height: compact ? 28 : 38 }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 2, right: 12, bottom: 0, left: -12 }}>
            <XAxis dataKey="minute" type="number" domain={['dataMin', 'dataMax']} hide />
            <YAxis domain={[0, 1]} hide />
            <Area type="stepAfter" dataKey="presence" stroke="var(--chart-presence)" fill="var(--chart-presence)" fillOpacity={0.28} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {!compact && (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[0.85rem] text-muted" aria-hidden>
          <li className="flex items-center gap-1.5">
            <span className="inline-block h-1 w-5 rounded bg-[var(--chart-surface)]" /> Stove (what the sensor reads)
          </li>
          <li className="flex items-center gap-1.5">
            <span className="inline-block h-1 w-5 rounded bg-[var(--chart-ambient)]" /> Room
          </li>
          <li className="flex items-center gap-1.5">
            <span className="inline-block h-0 w-5 border-t-2 border-dashed border-[var(--chart-threshold)]" /> Hot line (estimate)
          </li>
          <li className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-5 rounded-sm bg-[var(--chart-presence)] opacity-50" /> Movement seen
          </li>
        </ul>
      )}
    </figure>
  );
}
