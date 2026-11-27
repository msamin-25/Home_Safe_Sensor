import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULTS, Detector, makeConfig, regressionSlopePerMin, runTrace } from './detector';
import type { Vector } from './vectors';

const dir = join(__dirname, '../../../shared/vectors');
const vectors: Vector[] = readdirSync(dir)
  .filter((f) => /^\d\d-.*\.json$/.test(f))
  .sort()
  .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Vector);

describe('TS port: golden vector parity with the Python reference', () => {
  it('has at least 15 vectors', () => expect(vectors.length).toBeGreaterThanOrEqual(15));

  it.each(vectors.map((v) => [v.id, v] as const))('%s', (_id, v) => {
    const { states, actions, events } = runTrace(v.samples, v.config);
    expect(states).toEqual(v.expect.states);
    expect(actions).toEqual(v.expect.actions);
    expect(events).toEqual(v.expect.events);
  });
});

describe('detector unit behaviour', () => {
  const s = (t: number, surface: number | null = 22, extra: Record<string, unknown> = {}) => ({
    t,
    surface_c: surface,
    ambient_c: 22,
    presence: false,
    ...extra,
  });

  it('rejects unknown config keys', () => {
    expect(() => makeConfig({ NOPE: 1 })).toThrow();
    expect(makeConfig().HOT_DELTA_C).toBe(DEFAULTS.HOT_DELTA_C);
  });

  it('regression slope degenerate cases', () => {
    expect(regressionSlopePerMin([])).toBeNull();
    expect(regressionSlopePerMin([[5, 1]])).toBeNull();
    expect(regressionSlopePerMin([[5, 1], [5, 2]])).toBeNull();
    expect(regressionSlopePerMin([[0, 0], [60, -1]])).toBe(-1);
  });

  it('countdown to local alert and to family', () => {
    const d = new Detector();
    let out = d.step(s(0, 120));
    for (let t = 10; t < 200; t += 10) out = d.step(s(t, 120));
    expect(out.state).toBe('UNATTENDED_HOT');
    expect(out.next_step).toEqual({ type: 'local_alert_start', in_s: 110 });
    for (let t = 200; t <= 300; t += 10) out = d.step(s(t, 120));
    expect(out.next_step).toEqual({ type: 'notify_primary', in_s: 180 });
  });

  it('commands outside an alert are ignored or rejected', () => {
    const d = new Detector();
    expect(d.step(s(0, 22, { command: 'acknowledge' })).events).toContainEqual({ t: 0, type: 'command_ignored', kind: 'acknowledge' });
    expect(d.step(s(10, 22, { command: 'bogus' })).events).toContainEqual({ t: 10, type: 'command_rejected', kind: 'bogus' });
  });

  it('NaN and booleans are invalid readings; OFFLINE only when calm', () => {
    const d = new Detector();
    d.step(s(0));
    let out = d.step(s(10, Number.NaN));
    out = d.step(s(20, Number.NaN));
    out = d.step(s(40, Number.NaN));
    expect(out.state).toBe('SENSOR_FAULT');
    const d2 = new Detector();
    for (let t = 0; t <= 60; t += 10) out = d2.step(s(t, 22, { link_up: false }));
    expect(out.state).toBe('OFFLINE');
    expect(d2.step(s(70, 22, { link_up: null })).state).toBe('IDLE');
  });

  it('alert resolves by cooling when the reading drops straight to cold', () => {
    const d = new Detector();
    let out = d.step(s(0, 120));
    for (let t = 10; t <= 400; t += 10) out = d.step(s(t, 120));
    out = d.step(s(410, 30));
    expect(out.state).toBe('IDLE');
    expect(out.events).toContainEqual({ t: 410, type: 'alert_resolved', by: 'cooling' });
  });
});
