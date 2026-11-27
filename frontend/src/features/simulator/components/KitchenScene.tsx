/**
 * Original illustrated kitchen (SVG). Direct manipulation: drag the parent in
 * and out, turn knobs (drag or arrow keys), click a burner to place/remove a
 * pot, click the oven door, press the device's "I'm here" button.
 * Every interaction is duplicated in <KitchenControls> as standard form
 * controls for keyboard and screen-reader users.
 */
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useReducedMotion } from 'framer-motion';
import type { State } from '@/detection/detector';
import { STATE_INFO } from '@/lib/states';
import { BURNER_NAMES, type Place, type World } from '../engine/kitchen';

const BURNERS = [
  { cx: 165, cy: 213, rx: 31, ry: 9, knob: 140 }, // front left
  { cx: 277, cy: 213, rx: 31, ry: 9, knob: 300 }, // front right
  { cx: 182, cy: 191, rx: 23, ry: 6.5, knob: 190 }, // back left
  { cx: 260, cy: 191, rx: 23, ry: 6.5, knob: 250 }, // back right
];

const PERSON_X: Record<Place, number> = { in: 382, still: 382, neighbour: 382, table: 52, out: 498, sleeping: 498 };

function heatColor(temp: number): string {
  const stops: Array<[number, [number, number, number]]> = [
    [22, [138, 127, 114]],
    [70, [214, 160, 80]],
    [140, [232, 116, 42]],
    [260, [194, 65, 12]],
  ];
  const t = Math.max(22, Math.min(260, temp));
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const [t0, c0] = stops[i - 1];
      const [t1, c1] = stops[i];
      const k = (t - t0) / (t1 - t0);
      const c = c0.map((v, j) => Math.round(v + (c1[j] - v) * k));
      return `rgb(${c[0]} ${c[1]} ${c[2]})`;
    }
  }
  return 'rgb(194 65 12)';
}

const LED: Record<number, string> = { 0: '#3aa38f', 1: '#e0a33a', 2: '#e07a3a', 3: '#d9412e', 4: '#b3261e' };

export interface KitchenSceneProps {
  world: World;
  pan: number[];
  element: number[];
  state: State;
  chime: boolean;
  sensorView: boolean;
  reading: number | null;
  locked: boolean;
  onPerson: (p: Place) => void;
  onBurner: (i: number, level: number) => void;
  onPot: (i: number) => void;
  onOven: () => void;
  onButton: () => void;
}

export function KitchenScene(props: KitchenSceneProps) {
  const { world, pan, element, state, chime, sensorView, reading, locked } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  const reduce = useReducedMotion();
  const [dragX, setDragX] = useState<number | null>(null);
  const info = STATE_INFO[state];
  const led = LED[info.heat];
  const personX = dragX ?? PERSON_X[world.person];
  const personVisible = world.person !== 'out' || dragX !== null;

  const toSvgX = (clientX: number) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return clientX;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = 0;
    return pt.matrixTransform(ctm.inverse()).x;
  };

  const onPersonDown = (e: PointerEvent<SVGGElement>) => {
    if (locked) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setDragX(toSvgX(e.clientX));
  };
  const onPersonMove = (e: PointerEvent<SVGGElement>) => {
    if (dragX === null) return;
    setDragX(Math.max(30, Math.min(530, toSvgX(e.clientX))));
  };
  const onPersonUp = () => {
    if (dragX === null) return;
    props.onPerson(dragX > 440 ? 'out' : dragX < 95 ? 'table' : 'in');
    setDragX(null);
  };

  const knobKey = (i: number) => (e: KeyboardEvent<SVGGElement>) => {
    if (locked) return;
    const level = world.burners[i];
    const map: Record<string, number> = { ArrowUp: level + 1, ArrowRight: level + 1, ArrowDown: level - 1, ArrowLeft: level - 1, Home: 0, End: 10, PageUp: level + 3, PageDown: level - 3 };
    if (e.key in map) {
      e.preventDefault();
      props.onBurner(i, map[e.key]);
    }
  };
  const knobDrag = (i: number) => (e: PointerEvent<SVGGElement>) => {
    if (locked) return;
    const startY = e.clientY;
    const start = world.burners[i];
    const el = e.currentTarget as Element;
    el.setPointerCapture(e.pointerId);
    const move = (ev: globalThis.PointerEvent) => props.onBurner(i, start + Math.round((startY - ev.clientY) / 14));
    const up = () => {
      el.removeEventListener('pointermove', move as EventListener);
      el.removeEventListener('pointerup', up);
    };
    el.addEventListener('pointermove', move as EventListener);
    el.addEventListener('pointerup', up);
  };
  const activate = (fn: () => void) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fn();
    }
  };

  const ovenOpen = world.oven === 'open';

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 560 440"
      role="group"
      aria-label="Illustrated kitchen. Use the kitchen controls below for the same actions."
      className="h-auto w-full touch-none select-none"
    >
      <defs>
        <linearGradient id="cone" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--primary)" stopOpacity="0.35" />
          <stop offset="1" stopColor="var(--primary)" stopOpacity="0.06" />
        </linearGradient>
        <radialGradient id="glow">
          <stop offset="0" stopColor="#ffd28a" stopOpacity="0.9" />
          <stop offset="1" stopColor="#ffd28a" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* room */}
      <rect width="560" height="440" fill="var(--surface-2)" />
      <rect y="390" width="560" height="50" fill="var(--surface-3)" />
      <rect x="0" y="150" width="96" height="6" fill="var(--border)" />
      {/* tile backsplash */}
      {Array.from({ length: 6 }).map((_, i) => (
        <rect key={i} x={100 + i * 40} y="100" width="38" height="78" fill="var(--surface)" stroke="var(--border)" />
      ))}

      {/* doorway to living room */}
      <g aria-hidden>
        <rect x="446" y="118" width="96" height="272" rx="6" fill="var(--surface-3)" stroke="var(--border-strong)" strokeWidth="3" />
        <text x="494" y="108" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--text-muted)">
          Living room
        </text>
      </g>

      {/* table (out of the motion sensor's view) */}
      <g aria-hidden>
        <rect x="8" y="300" width="80" height="10" rx="3" fill="var(--border-strong)" />
        <rect x="18" y="310" width="8" height="80" fill="var(--border-strong)" />
        <rect x="70" y="310" width="8" height="80" fill="var(--border-strong)" />
      </g>

      {/* range hood + StillHot sensor */}
      <polygon points="140,24 300,24 336,80 104,80" fill="var(--surface)" stroke="var(--border-strong)" strokeWidth="3" aria-hidden />
      {sensorView && (
        <g aria-hidden>
          <polygon points="220,98 112,206 330,206" fill="url(#cone)" stroke="var(--primary)" strokeDasharray="5 5" />
          <path d="M98 240 Q 260 214 430 250 L 430 392 L 98 392 Z" fill="var(--ok)" opacity="0.07" stroke="var(--ok)" strokeDasharray="6 6" />
          <text x="420" y="268" textAnchor="end" fontSize="12" fontWeight="700" fill="var(--ok)">
            motion sensor zone
          </text>
        </g>
      )}
      <g
        role="button"
        tabIndex={0}
        aria-label="Press the I'm here button on the StillHot device"
        onClick={props.onButton}
        onKeyDown={activate(props.onButton)}
        className="cursor-pointer"
      >
        <rect x="190" y="82" width="60" height="22" rx="11" fill="var(--surface)" stroke="var(--text)" strokeWidth="2.5" />
        <circle cx="207" cy="93" r="5" fill={led}>
          {info.heat >= 3 && !reduce ? <animate attributeName="opacity" values="1;0.35;1" dur="1.6s" repeatCount="indefinite" /> : null}
        </circle>
        <circle cx="232" cy="93" r="6.5" fill="var(--surface-2)" stroke="var(--text)" strokeWidth="1.5" />
        <rect x="182" y="76" width="76" height="34" fill="transparent" />
      </g>
      <text x="270" y="97" fontSize="12" fontWeight="700" fill="var(--text)" aria-hidden>
        StillHot
      </text>
      {chime && (
        <g aria-hidden stroke="var(--heat-3)" strokeWidth="2.5" fill="none" strokeLinecap="round">
          <path d="M182 86 q -8 7 0 14" />
          <path d="M174 80 q -14 13 0 26" opacity="0.7">
            {!reduce ? <animate attributeName="opacity" values="0.7;0.2;0.7" dur="1.4s" repeatCount="indefinite" /> : null}
          </path>
          <path d="M258 86 q 8 7 0 14" />
        </g>
      )}

      {/* cooktop */}
      <polygon points="130,180 312,180 342,226 100,226" fill="var(--surface)" stroke="var(--text)" strokeWidth="2.5" aria-hidden />
      {BURNERS.map((b, i) => {
        const level = world.burners[i];
        const hasPot = world.pots[i];
        const temp = element[i];
        const panT = pan[i];
        const potW = b.rx * 1.7;
        const potH = i < 2 ? 34 : 26;
        return (
          <g
            key={i}
            role="button"
            tabIndex={locked ? -1 : 0}
            aria-disabled={locked || undefined}
            aria-label={`${BURNER_NAMES[i]} burner: ${hasPot ? 'pot on' : 'no pot'}. ${hasPot ? 'Remove' : 'Place'} pot.`}
            onClick={() => !locked && props.onPot(i)}
            onKeyDown={activate(() => !locked && props.onPot(i))}
            className={locked ? undefined : 'cursor-pointer'}
          >
            {level > 0 && world.stove !== 'induction' && <ellipse cx={b.cx} cy={b.cy} rx={b.rx * 1.5} ry={b.ry * 2.4} fill="url(#glow)" opacity={Math.min(1, level / 8)} aria-hidden />}
            <ellipse cx={b.cx} cy={b.cy} rx={b.rx} ry={b.ry} fill={heatColor(temp)} stroke="var(--text)" strokeWidth="1.5" />
            {world.stove === 'coil' && <ellipse cx={b.cx} cy={b.cy} rx={b.rx * 0.6} ry={b.ry * 0.6} fill="none" stroke="var(--text)" strokeWidth="1" opacity="0.5" aria-hidden />}
            {world.stove === 'gas' && <ellipse cx={b.cx} cy={b.cy - 2} rx={b.rx * 1.05} ry={b.ry * 1.1} fill="none" stroke="var(--text)" strokeWidth="2" opacity="0.6" aria-hidden />}
            {hasPot && (
              <g aria-hidden>
                <rect x={b.cx - potW / 2} y={b.cy - potH} width={potW} height={potH} rx="6" fill="var(--surface-3)" stroke="var(--text)" strokeWidth="2.5" />
                <rect x={b.cx - potW / 2 - 4} y={b.cy - potH - 5} width={potW + 8} height="7" rx="3.5" fill={heatColor(panT)} stroke="var(--text)" strokeWidth="2" />
                <rect x={b.cx + potW / 2} y={b.cy - potH + 8} width="14" height="5" rx="2.5" fill="var(--text)" />
                {panT > 85 &&
                  [0, 1].map((k) => (
                    <path key={k} d={`M${b.cx - 8 + k * 14} ${b.cy - potH - 10} c -6 -8 6 -12 0 -22`} stroke="var(--text-muted)" strokeWidth="2" fill="none" opacity="0.55">
                      {!reduce ? <animate attributeName="opacity" values="0.15;0.6;0.15" dur={`${2 + k * 0.6}s`} repeatCount="indefinite" /> : null}
                    </path>
                  ))}
              </g>
            )}
            {sensorView && (
              <text x={b.cx} y={b.cy + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--text)" aria-hidden>
                {Math.round(hasPot ? panT : temp)}°
              </text>
            )}
          </g>
        );
      })}

      {/* stove body + knobs + oven */}
      <rect x="100" y="226" width="242" height="164" rx="4" fill="var(--surface)" stroke="var(--text)" strokeWidth="2.5" aria-hidden />
      <rect x="100" y="226" width="242" height="32" fill="var(--surface-3)" stroke="var(--text)" strokeWidth="2" aria-hidden />
      {BURNERS.map((b, i) => {
        const level = world.burners[i];
        const angle = -135 + level * 27;
        return (
          <g
            key={`k${i}`}
            role="slider"
            tabIndex={locked ? -1 : 0}
            aria-label={`${BURNER_NAMES[i]} knob`}
            aria-valuemin={0}
            aria-valuemax={10}
            aria-valuenow={level}
            aria-valuetext={level === 0 ? 'Off' : `Level ${level} of 10`}
            aria-disabled={locked || undefined}
            onKeyDown={knobKey(i)}
            onPointerDown={knobDrag(i)}
            className={locked ? undefined : 'cursor-ns-resize'}
          >
            <circle cx={b.knob} cy="242" r="12" fill={level > 0 ? 'var(--heat-1-soft)' : 'var(--surface)'} stroke="var(--text)" strokeWidth="2.5" />
            <line x1={b.knob} y1="242" x2={b.knob} y2="232" stroke="var(--text)" strokeWidth="3" strokeLinecap="round" transform={`rotate(${angle} ${b.knob} 242)`} />
            <circle cx={b.knob} cy="242" r="20" fill="transparent" />
          </g>
        );
      })}
      <g
        role="button"
        tabIndex={locked ? -1 : 0}
        aria-label={`Oven door: ${ovenOpen ? 'open' : world.oven === 'on' ? 'closed, oven on' : 'closed, oven off'}. Press to ${ovenOpen ? 'close' : 'open'}.`}
        aria-disabled={locked || undefined}
        onClick={() => !locked && props.onOven()}
        onKeyDown={activate(() => !locked && props.onOven())}
        className={locked ? undefined : 'cursor-pointer'}
      >
        {ovenOpen ? (
          <>
            <rect x="112" y="268" width="218" height="112" rx="4" fill="#3b2a1d" />
            <rect x="112" y="380" width="218" height="20" rx="4" fill="var(--surface)" stroke="var(--text)" strokeWidth="2.5" />
            <rect x="140" y="300" width="160" height="40" rx="6" fill="url(#glow)" opacity="0.9" />
          </>
        ) : (
          <>
            <rect x="112" y="268" width="218" height="112" rx="6" fill="var(--surface)" stroke="var(--text)" strokeWidth="2.5" />
            <rect x="130" y="290" width="182" height="62" rx="6" fill={world.oven === 'on' ? '#5a3a22' : 'var(--surface-3)'} stroke="var(--text)" strokeWidth="2" />
            {world.oven === 'on' && <rect x="150" y="300" width="142" height="40" rx="6" fill="url(#glow)" opacity="0.6" />}
            <rect x="140" y="274" width="162" height="8" rx="4" fill="var(--text)" />
          </>
        )}
      </g>

      {/* the cat */}
      {world.pet && (
        <g aria-hidden transform="translate(230 368)">
          <ellipse cx="0" cy="8" rx="22" ry="11" fill="var(--text)" />
          <circle cx="22" cy="-2" r="9" fill="var(--text)" />
          <path d="M16 -9 l3 -7 l4 6 M24 -9 l4 -6 l2 7" fill="var(--text)" />
          <path d="M-22 6 q -16 -4 -12 -18" stroke="var(--text)" strokeWidth="4" fill="none" strokeLinecap="round" />
        </g>
      )}

      {/* the parent (or neighbour) */}
      {personVisible && (
        <g
          role="button"
          tabIndex={locked ? -1 : 0}
          aria-label={`${world.person === 'neighbour' ? 'Neighbour' : 'Dad'}: ${world.person === 'out' ? 'out' : world.person === 'table' ? 'at the table' : 'in the kitchen'}. Drag left or right, or press Enter to ${world.person === 'in' ? 'walk out' : 'walk in'}.`}
          aria-disabled={locked || undefined}
          onPointerDown={onPersonDown}
          onPointerMove={onPersonMove}
          onPointerUp={onPersonUp}
          onKeyDown={activate(() => !locked && props.onPerson(world.person === 'in' || world.person === 'still' ? 'out' : 'in'))}
          className={locked ? undefined : 'cursor-grab active:cursor-grabbing'}
          style={{ transition: dragX === null && !reduce ? 'transform 220ms cubic-bezier(.2,.7,.2,1)' : undefined }}
          transform={`translate(${personX} 0)`}
          opacity={world.person === 'out' || world.person === 'sleeping' ? 0.55 : 1}
        >
          <rect x="-34" y="230" width="68" height="160" fill="transparent" />
          <circle cx="0" cy="262" r="17" fill="#e9c9a8" stroke="var(--text)" strokeWidth="2.5" />
          <path d="M-15 256 q 15 -18 30 0" fill={world.person === 'neighbour' ? '#5a3b2e' : '#d8d2c8'} stroke="var(--text)" strokeWidth="2" />
          <rect x="-20" y="281" width="40" height="64" rx="16" fill={world.person === 'neighbour' ? '#2b5a8a' : '#2f6b5f'} stroke="var(--text)" strokeWidth="2.5" />
          <rect x="-15" y="342" width="12" height="46" rx="5" fill="#4a4036" />
          <rect x="3" y="342" width="12" height="46" rx="5" fill="#4a4036" />
          {world.person === 'sleeping' && (
            <text x="18" y="244" fontSize="16" fontWeight="700" fill="var(--text-muted)">
              Zz
            </text>
          )}
          {world.person === 'still' && (
            <rect x="12" y="292" width="20" height="14" rx="2" fill="var(--surface)" stroke="var(--text)" strokeWidth="1.5" />
          )}
        </g>
      )}
      {world.person === 'out' && dragX === null && (
        <text x="494" y="250" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--text-muted)" aria-hidden>
          Out
        </text>
      )}

      {/* router */}
      <g aria-hidden transform="translate(470 404)">
        <rect x="-22" y="0" width="44" height="14" rx="4" fill="var(--surface)" stroke="var(--text)" strokeWidth="2" />
        <circle cx="-10" cy="7" r="2.5" fill={world.wifi ? 'var(--ok)' : 'var(--heat-3)'} />
        <text x="30" y="12" fontSize="11" fontWeight="700" fill="var(--text-muted)">
          {world.wifi ? 'Wi-Fi' : 'No Wi-Fi'}
        </text>
      </g>

      {/* sensor readout */}
      {sensorView && (
        <g aria-hidden>
          <rect x="8" y="12" width="128" height="46" rx="10" fill="var(--surface)" stroke="var(--primary)" strokeWidth="2" />
          <text x="18" y="31" fontSize="11" fontWeight="700" fill="var(--text-muted)">
            Sensor reads
          </text>
          <text x="18" y="50" fontSize="17" fontWeight="700" fill="var(--text)">
            {reading === null ? 'no reading' : `${reading.toFixed(1)} °C`}
          </text>
        </g>
      )}
    </svg>
  );
}
