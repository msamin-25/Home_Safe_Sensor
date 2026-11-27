import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { Badge, Callout, Icon, SimulatedBadge, Slider } from '@/components/ui';
import { BURNER_ZONE, COOKTOP_DEPTH, SENSOR_X, evaluateMount } from './mounting';

const S = 4; // px per cm in the diagram

/** Interactive side view: height, tilt, field-of-view cone and a live (simulated) signal meter. */
export function MountingGuide({ height, tilt, onChange }: { height: number; tilt: number; onChange: (h: number, t: number) => void }) {
  const r = evaluateMount(height, tilt);
  const reduce = useReducedMotion();
  const [live, setLive] = useState(r.score);

  useEffect(() => {
    setLive(r.score);
    if (reduce) return;
    const id = setInterval(() => setLive(Math.max(0, Math.min(100, r.score + Math.round((Math.random() - 0.5) * 6)))), 700);
    return () => clearInterval(id);
  }, [r.score, reduce]);

  const ox = 40; // wall x in px
  const oy = 410; // cooktop y in px
  const sx = ox + SENSOR_X * S;
  const sy = oy - height * S;
  const clampX = (x: number) => Math.max(-10, Math.min(COOKTOP_DEPTH + 25, x));
  const tone = r.label === 'Great' || r.label === 'Good' ? 'ok' : r.label === 'OK' ? 'heat-1' : 'heat-2';

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.15fr_1fr]">
      <figure>
        <svg viewBox="0 0 420 460" className="h-auto w-full rounded-lg border border-border bg-surface-2" aria-hidden>
          {/* wall + hood */}
          <rect x="0" y="0" width={ox} height="460" fill="var(--surface-3)" />
          <path d={`M${ox} 40 H ${ox + 70 * S * 0.62} L ${ox + 62 * S * 0.62} ${sy - 18} H ${ox} Z`} fill="var(--surface)" stroke="var(--text)" strokeWidth="2.5" />
          {/* cone */}
          <polygon
            points={`${sx},${sy} ${ox + clampX(r.x1) * S},${oy} ${ox + clampX(r.x2) * S},${oy}`}
            fill={r.aimed ? 'var(--ok)' : 'var(--heat-1)'}
            opacity="0.18"
            stroke={r.aimed ? 'var(--ok)' : 'var(--heat-1)'}
            strokeDasharray="6 5"
            strokeWidth="2"
          />
          {/* sensor puck */}
          <g transform={`rotate(${-tilt} ${sx} ${sy})`}>
            <rect x={sx - 18} y={sy - 12} width="36" height="14" rx="7" fill="var(--surface)" stroke="var(--text)" strokeWidth="2.5" />
          </g>
          {/* cooktop + burner zone */}
          <rect x={ox} y={oy} width={COOKTOP_DEPTH * S} height="14" fill="var(--surface)" stroke="var(--text)" strokeWidth="2.5" />
          <rect x={ox + BURNER_ZONE[0] * S} y={oy - 4} width={(BURNER_ZONE[1] - BURNER_ZONE[0]) * S} height="6" rx="3" fill="var(--heat-1)" opacity="0.7" />
          <rect x={ox + 34 * S} y={oy - 34} width="64" height="30" rx="6" fill="var(--surface-3)" stroke="var(--text)" strokeWidth="2.5" />
          <rect x={ox} y={oy + 14} width={COOKTOP_DEPTH * S} height="40" fill="var(--surface-3)" />
          {/* height dimension */}
          <line x1={sx + 46} y1={sy} x2={sx + 46} y2={oy} stroke="var(--primary)" strokeWidth="2" markerEnd="url(#dim)" markerStart="url(#dim)" />
          <defs>
            <marker id="dim" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="var(--primary)" />
            </marker>
          </defs>
          <text x={sx + 54} y={(sy + oy) / 2} fontSize="16" fontWeight="700" fill="var(--primary)">
            {height} cm
          </text>
          <text x={ox + 6} y={oy + 40} fontSize="13" fontWeight="700" fill="var(--text-muted)">
            Burners
          </text>
          <text x={ox + 4} y={30} fontSize="13" fontWeight="700" fill="var(--text-muted)">
            Wall
          </text>
        </svg>
        <figcaption className="sr-only">
          Side view. The sensor is {height} centimetres above the cooktop, tilted {tilt} degrees. It sees {Math.round(r.coverage * 100)} percent of the burners.
        </figcaption>
      </figure>
      <div className="grid grid-cols-1 content-start gap-4">
        <Slider label="Height above the cooktop" min={40} max={90} value={height} onChange={(v) => onChange(v, tilt)} format={(v) => `${v} cm`} hint="Most range hoods put it between 60 and 75 cm." />
        <Slider label="Tilt toward the front" min={0} max={30} value={tilt} onChange={(v) => onChange(height, v)} format={(v) => `${v}°`} hint="The adhesive mount has click stops every 5°." />
        <div className="rounded-lg border-2 border-border p-4" data-testid="signal">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-bold">
              <Icon name="signal" /> Signal quality
            </span>
            <SimulatedBadge label="Simulated signal" />
          </div>
          <div className="h-4 overflow-hidden rounded-full bg-surface-3" role="meter" aria-label="Signal quality" aria-valuemin={0} aria-valuemax={100} aria-valuenow={r.score} aria-valuetext={`${r.label}, ${r.score} out of 100`}>
            <div className={`h-full rounded-full transition-[width] duration-[var(--motion)] ${tone === 'ok' ? 'bg-ok' : tone === 'heat-1' ? 'bg-heat-1' : 'bg-heat-2'}`} style={{ width: `${live}%` }} />
          </div>
          <p className="mt-2 flex items-center gap-2">
            <Badge tone={tone}>{r.label}</Badge>
            <span className="text-muted">Sees {Math.round(r.coverage * 100)}% of the burners</span>
          </p>
        </div>
        <Callout tone={r.aimed ? 'ok' : 'warm'} title={r.aimed ? 'Aimed at the burners ✓' : 'Not quite aimed yet'} role="status">
          {r.advice}
        </Callout>
        <p className="text-[0.9rem] text-muted">
          With a real device, turn one burner on for 30 seconds: the meter shows how strongly the sensor sees it. No tools needed: the mount is a peel-off adhesive pad.
        </p>
      </div>
    </div>
  );
}
