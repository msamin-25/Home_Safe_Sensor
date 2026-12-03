/**
 * The detection state machine, with the current state highlighted and the
 * last transition animating (< 250 ms; static for reduced-motion users).
 * Current state = colour + thick ring + icon + "Now" label (not colour alone).
 */
import { motion, useReducedMotion } from 'framer-motion';
import type { State } from '@/detection/detector';
import { STATE_INFO } from '@/lib/states';

interface Node {
  id: State;
  x: number;
  y: number;
  short: string;
}

const W = 156;
const H = 48;
const L = 10; // left column x
const R = 226; // right column x

/** A clockwise loop: the calm path down the right, the way back up the left. */
const NODES: Node[] = [
  { id: 'IDLE', x: L, y: 10, short: 'Idle' },
  { id: 'HEATING', x: R, y: 10, short: 'Heating up' },
  { id: 'COOLING', x: L, y: 92, short: 'Cooling' },
  { id: 'COOKING_ATTENDED', x: R, y: 92, short: 'Cooking, attended' },
  { id: 'ACKNOWLEDGED', x: L, y: 174, short: 'Acknowledged' },
  { id: 'UNATTENDED_HOT', x: R, y: 174, short: 'Hot, no one seen' },
  { id: 'FAMILY_ALERT', x: L, y: 256, short: 'Family told' },
  { id: 'LOCAL_ALERT', x: R, y: 256, short: 'Chiming' },
  { id: 'SENSOR_FAULT', x: L, y: 356, short: 'Sensor check' },
  { id: 'OFFLINE', x: R, y: 356, short: 'Offline' },
];

const EDGES: Array<[State, State]> = [
  ['IDLE', 'HEATING'],
  ['HEATING', 'IDLE'],
  ['HEATING', 'COOKING_ATTENDED'],
  ['COOKING_ATTENDED', 'UNATTENDED_HOT'],
  ['UNATTENDED_HOT', 'COOKING_ATTENDED'],
  ['UNATTENDED_HOT', 'LOCAL_ALERT'],
  ['LOCAL_ALERT', 'FAMILY_ALERT'],
  ['FAMILY_ALERT', 'ACKNOWLEDGED'],
  ['LOCAL_ALERT', 'ACKNOWLEDGED'],
  ['ACKNOWLEDGED', 'LOCAL_ALERT'],
  ['ACKNOWLEDGED', 'COOLING'],
  ['COOLING', 'IDLE'],
  ['COOKING_ATTENDED', 'COOLING'],
  ['FAMILY_ALERT', 'COOKING_ATTENDED'],
];

const byId = Object.fromEntries(NODES.map((n) => [n.id, n])) as Record<State, Node>;
const center = (n: Node) => ({ x: n.x + W / 2, y: n.y + H / 2 });

const toneVar: Record<string, [string, string]> = {
  ok: ['var(--ok)', 'var(--ok-soft)'],
  'heat-1': ['var(--heat-1)', 'var(--heat-1-soft)'],
  'heat-2': ['var(--heat-2)', 'var(--heat-2-soft)'],
  'heat-3': ['var(--heat-3)', 'var(--heat-3-soft)'],
  'heat-4': ['var(--heat-4)', 'var(--heat-4-soft)'],
  primary: ['var(--primary)', 'var(--primary-soft)'],
  info: ['var(--info)', 'var(--info-soft)'],
  slate: ['var(--muted)', 'var(--muted-soft)'],
};

/** Point where a ray from the node centre in direction (ux, uy) leaves the node's rectangle. */
function clip(cx: number, cy: number, ux: number, uy: number): { x: number; y: number } {
  const tx = ux !== 0 ? W / 2 / Math.abs(ux) : Number.POSITIVE_INFINITY;
  const ty = uy !== 0 ? H / 2 / Math.abs(uy) : Number.POSITIVE_INFINITY;
  const t = Math.min(tx, ty) + 2;
  return { x: cx + ux * t, y: cy + uy * t };
}

function edgePath(a: Node, b: Node): string {
  const p = center(a);
  const q = center(b);
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  // Two-way pairs are drawn side by side.
  const off = EDGES.some(([f, t]) => f === b.id && t === a.id) ? 8 : 0;
  const ox = -uy * off;
  const oy = ux * off;
  const s = clip(p.x + ox, p.y + oy, ux, uy);
  const e = clip(q.x + ox, q.y + oy, -ux, -uy);
  return `M${s.x.toFixed(1)},${s.y.toFixed(1)} L${e.x.toFixed(1)},${e.y.toFixed(1)}`;
}

export function StateDiagram({ current, from, transitionAt }: { current: State; from: State | null; transitionAt: number | null }) {
  const reduce = useReducedMotion();
  const info = STATE_INFO[current];
  return (
    <figure>
      <figcaption className="sr-only">
        Detection state machine. Current state: {info.label}. {info.description}
      </figcaption>
      <svg viewBox="0 0 392 414" className="mx-auto h-auto w-full max-w-[30rem]" aria-hidden>
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="var(--border-strong)" />
          </marker>
          <marker id="arrow-hot" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="var(--primary)" />
          </marker>
        </defs>
        {EDGES.map(([a, b]) => {
          const active = from === a && current === b;
          return (
            <path
              key={`${a}-${b}-${active ? transitionAt : 'x'}`}
              d={edgePath(byId[a], byId[b])}
              pathLength={1}
              stroke={active ? 'var(--primary)' : 'var(--border-strong)'}
              strokeWidth={active ? 3.5 : 1.6}
              fill="none"
              markerEnd={active ? 'url(#arrow-hot)' : 'url(#arrow)'}
              className={active && !reduce ? 'edge-draw' : undefined}
              opacity={active ? 1 : 0.5}
            />
          );
        })}
        <line x1="0" y1="326" x2="392" y2="326" stroke="var(--border)" strokeDasharray="4 6" />
        <text x="196" y="346" textAnchor="middle" fontSize="12" fontWeight="700" fill="var(--text-muted)">
          Overlay states (can happen any time)
        </text>
        {NODES.map((n) => {
          const s = STATE_INFO[n.id];
          const [fg, bg] = toneVar[s.tone] ?? toneVar.slate;
          const isNow = n.id === current;
          return (
            <g key={n.id}>
              {isNow && (
                <motion.rect
                  layoutId={reduce ? undefined : 'now-ring'}
                  x={n.x - 5}
                  y={n.y - 5}
                  width={W + 10}
                  height={H + 10}
                  rx="16"
                  fill="none"
                  stroke={fg}
                  strokeWidth="4"
                  transition={{ duration: 0.22 }}
                />
              )}
              <rect x={n.x} y={n.y} width={W} height={H} rx="12" fill={isNow ? bg : 'var(--surface)'} stroke={isNow ? fg : 'var(--border-strong)'} strokeWidth={isNow ? 2.5 : 1.5} style={{ transition: 'fill 200ms, stroke 200ms' }} />
              <text x={n.x + W / 2} y={n.y + (isNow ? 21 : 29)} textAnchor="middle" fontSize="15" fontWeight="700" fill={isNow ? fg : 'var(--text)'}>
                {n.short}
              </text>
              {isNow && (
                <text x={n.x + W / 2} y={n.y + 39} textAnchor="middle" fontSize="12" fontWeight="700" fill={fg}>
                  ● Now
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
