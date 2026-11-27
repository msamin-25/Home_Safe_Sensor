/**
 * Illustrative kitchen physics for the Kitchen Simulator — NOT a lab model.
 *
 * Turns what the user does (knobs, pots, oven, stove type, walking in and out)
 * into what a single-pixel IR sensor and a PIR would report every 10 s.
 * The IR reading is a radiance-weighted (T⁴) average over the sensor's field
 * of view, which is why a small pan on "low" can read surprisingly cool: an
 * honest limitation of a one-pixel sensor (see shared/detection/README.md).
 */

export type Stove = 'gas' | 'coil' | 'glass' | 'induction';
export type Place = 'in' | 'out' | 'still' | 'table' | 'neighbour' | 'sleeping';
export type Oven = 'off' | 'on' | 'open';

export interface World {
  stove: Stove;
  person: Place;
  burners: number[]; // 4 burners, level 0..10
  pots: boolean[]; // 4 burners
  oven: Oven;
  wifi: boolean;
  sensorBlocked: boolean; // fault injection: the IR stops answering
  pet: boolean; // illustration only
}

export interface Thermal {
  pan: number[];
  element: number[];
  ovenHeat: number; // 0..1
  plume: number; // 0..1, warm air from an open oven door
}

export const ROOM_C = 22;

export const DEFAULT_WORLD: World = {
  stove: 'glass',
  person: 'in',
  burners: [0, 0, 0, 0],
  pots: [true, false, false, false],
  oven: 'off',
  wifi: true,
  sensorBlocked: false,
  pet: false,
};

export const BURNER_NAMES = ['Front left', 'Front right', 'Back left', 'Back right'] as const;

/** Fraction of the sensor's view occupied by a pan / bare element on each burner. */
const PAN_VIEW = [0.3, 0.3, 0.25, 0.25];
const ELEMENT_VIEW = [0.12, 0.12, 0.1, 0.1];

const TAU_PAN_HEAT: Record<Stove, number> = { gas: 80, induction: 60, coil: 140, glass: 180 };
const TAU_PAN_COOL = 300;
const TAU_ELEM_HEAT: Record<Stove, number> = { gas: 50, coil: 90, glass: 150, induction: 200 };
const TAU_ELEM_COOL: Record<Stove, number> = { gas: 150, coil: 200, glass: 600, induction: 240 };

export function panTarget(level: number, room = ROOM_C): number {
  return level <= 0 ? room : room + 10 + 25 * level;
}

function elementTarget(stove: Stove, level: number, pan: number, hasPot: boolean, room: number): number {
  if (stove === 'induction') return hasPot && level > 0 ? room + 0.35 * (pan - room) : room;
  if (level <= 0) return room;
  const k = stove === 'gas' ? 18 : stove === 'coil' ? 35 : 28;
  return room + k * level;
}

export function initialThermal(room = ROOM_C): Thermal {
  return { pan: [room, room, room, room], element: [room, room, room, room], ovenHeat: 0, plume: 0 };
}

const approach = (value: number, target: number, tau: number, dt: number) => target + (value - target) * Math.exp(-dt / tau);

/** Integrate the kitchen forward by `dt` seconds (1-second substeps). */
export function stepThermal(world: World, th: Thermal, dt: number, room = ROOM_C): Thermal {
  const next: Thermal = { pan: [...th.pan], element: [...th.element], ovenHeat: th.ovenHeat, plume: th.plume };
  let remaining = dt;
  while (remaining > 1e-9) {
    const h = Math.min(1, remaining);
    for (let i = 0; i < 4; i++) {
      const level = world.burners[i];
      const hasPot = world.pots[i];
      const heating = level > 0 && (world.stove !== 'induction' || hasPot);
      if (hasPot) {
        next.pan[i] = heating
          ? approach(next.pan[i], panTarget(level, room), TAU_PAN_HEAT[world.stove], h)
          : approach(next.pan[i], room, TAU_PAN_COOL, h);
      } else {
        next.pan[i] = room; // a pan placed later starts cold
      }
      const eTarget = elementTarget(world.stove, heating ? level : 0, next.pan[i], hasPot, room);
      const tau = eTarget > next.element[i] ? TAU_ELEM_HEAT[world.stove] : TAU_ELEM_COOL[world.stove];
      next.element[i] = approach(next.element[i], eTarget, tau, h);
    }
    next.ovenHeat = approach(next.ovenHeat, world.oven === 'off' ? 0 : 1, world.oven === 'off' ? 600 : 300, h);
    next.plume = approach(next.plume, world.oven === 'open' ? 1 : 0, world.oven === 'open' ? 10 : 60, h);
    remaining -= h;
  }
  return next;
}

const K = 273.15;

export interface SensorView {
  /** Effective IR reading (°C) or null when the sensor isn't answering. */
  surface: number | null;
  ambient: number;
  /** What each burner contributes, for the "what the sensor sees" overlay. */
  spots: Array<{ temp: number; weight: number; source: 'pan' | 'element' }>;
  background: number;
}

/** What a single-pixel IR sensor would report right now. */
export function sensorReading(world: World, th: Thermal, rnd: () => number, room = ROOM_C): SensorView {
  const spots = [0, 1, 2, 3].map((i) =>
    world.pots[i]
      ? { temp: th.pan[i], weight: PAN_VIEW[i], source: 'pan' as const }
      : { temp: th.element[i], weight: ELEMENT_VIEW[i], source: 'element' as const },
  );
  let elemSum = 0;
  for (let i = 0; i < 4; i++) elemSum += th.element[i] - room;
  const background = room + 0.08 * elemSum + 8 * th.ovenHeat + 14 * th.plume;
  const wSpots = spots.reduce((a, s) => a + s.weight, 0);
  let radiance = (1 - wSpots) * (background + K) ** 4;
  for (const s of spots) radiance += s.weight * (s.temp + K) ** 4;
  const effective = radiance ** 0.25 - K;
  const noise = (rnd() * 2 - 1) * 0.15;
  const ambient = room + 0.06 * (effective - room) + 6 * th.plume + 2 * th.ovenHeat;
  return {
    surface: world.sensorBlocked ? null : Math.round((effective + noise) * 10) / 10,
    ambient: Math.round(ambient * 10) / 10,
    spots,
    background,
  };
}

/** Probability the PIR sees motion during one 10-second sample. */
export const PIR_HIT: Record<Place, number> = { in: 0.92, neighbour: 0.92, still: 0.12, table: 0, out: 0, sleeping: 0 };

/** Small deterministic PRNG (mulberry32) so free play is reproducible. */
export function makeRng(seed = 42): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Apply all world keyframes with t ≤ `t` (story mode illustration). */
export function worldAt(keyframes: Array<Partial<World> & { t: number }>, t: number, base: World): World {
  let w: World = { ...base, burners: [...base.burners], pots: [...base.pots] };
  for (const kf of keyframes) {
    if (kf.t > t) break;
    const { t: _t, ...rest } = kf;
    w = { ...w, ...rest, burners: rest.burners ? [...rest.burners] : w.burners, pots: rest.pots ? [...rest.pots] : w.pots };
  }
  return w;
}
