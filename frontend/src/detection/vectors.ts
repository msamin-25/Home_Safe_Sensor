/**
 * Golden vectors, imported straight from shared/vectors — the same JSON files
 * the Python reference and firmware tests use. They double as guided stories
 * in the Kitchen Simulator. Illustrative, fictional traces, not field data.
 */
import type { DetectorAction, DetectorEvent, Sample, State } from './detector';

export interface WorldKeyframe {
  t: number;
  person?: string;
  burners?: number[];
  pots?: boolean[];
  oven?: 'off' | 'on' | 'open';
  pet?: boolean;
  button?: boolean;
  wifi?: boolean;
}

export interface StoryBeat {
  t: number;
  text: string;
}

export interface Vector {
  schema: string;
  id: string;
  title: string;
  summary: string;
  stove: 'gas' | 'coil' | 'glass' | 'induction';
  sample_period_s: number;
  config: Record<string, unknown>;
  world: WorldKeyframe[];
  story: StoryBeat[];
  samples: Sample[];
  expect: { states: Array<[number, State]>; actions: DetectorAction[]; events: DetectorEvent[] };
  disclaimer: string;
}

export interface VectorMeta {
  id: string;
  title: string;
  summary: string;
  stove: string;
}

import index from '../../../shared/vectors/index.json';

export const VECTOR_INDEX: VectorMeta[] = index as VectorMeta[];

const loaders = import.meta.glob<Vector>('../../../shared/vectors/[0-9][0-9]-*.json', { import: 'default' });

export async function loadVector(id: string): Promise<Vector> {
  const key = Object.keys(loaders).find((k) => k.endsWith(`/${id}.json`));
  if (!key) throw new Error(`unknown scenario ${id}`);
  return loaders[key]();
}

/** Clock time each story starts at (minutes after midnight), for the phone's clock. Default 5:00 pm. */
const STORY_START: Record<string, number> = { '12-overnight-warmer': 21 * 60 + 30 };

export function storyStartMinutes(id: string | null | undefined): number {
  return (id && STORY_START[id]) || 17 * 60;
}
