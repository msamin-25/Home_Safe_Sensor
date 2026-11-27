import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD, initialThermal, makeRng, panTarget, sensorReading, stepThermal, worldAt, type World } from './kitchen';

const w = (patch: Partial<World>): World => ({ ...DEFAULT_WORLD, burners: [0, 0, 0, 0], pots: [true, false, false, false], ...patch });

describe('kitchen model (illustrative physics)', () => {
  it('a pan heats toward its target and cools when the burner is off', () => {
    let th = stepThermal(w({ burners: [6, 0, 0, 0] }), initialThermal(), 900);
    expect(th.pan[0]).toBeGreaterThan(panTarget(6) - 10);
    th = stepThermal(w({ burners: [0, 0, 0, 0] }), th, 600);
    expect(th.pan[0]).toBeLessThan(80);
  });

  it('induction heats nothing without a pan', () => {
    const th = stepThermal(w({ stove: 'induction', burners: [8, 0, 0, 0], pots: [false, false, false, false] }), initialThermal(), 600);
    expect(th.element[0]).toBeCloseTo(22, 0);
  });

  it('the sensor reads warmer when cooking, and nothing when blocked', () => {
    const rnd = makeRng(1);
    const cold = sensorReading(w({}), initialThermal(), rnd);
    const hotTh = stepThermal(w({ burners: [6, 0, 0, 0] }), initialThermal(), 900);
    const hot = sensorReading(w({ burners: [6, 0, 0, 0] }), hotTh, rnd);
    expect(hot.surface! - hot.ambient).toBeGreaterThan(25); // crosses the hot line
    expect(cold.surface! - cold.ambient).toBeLessThan(5);
    expect(sensorReading(w({ sensorBlocked: true }), hotTh, rnd).surface).toBeNull();
  });

  it('an open oven door warms the room reading but not to "hot"', () => {
    const th = stepThermal(w({ oven: 'open', pots: [false, false, false, false] }), initialThermal(), 300);
    const r = sensorReading(w({ oven: 'open', pots: [false, false, false, false] }), th, makeRng(2));
    expect(r.ambient).toBeGreaterThan(24);
    expect(r.surface! - r.ambient).toBeLessThan(25);
  });

  it('applies story keyframes in order', () => {
    const kf = [{ t: 0, person: 'in' as const, burners: [0, 0, 0, 0] }, { t: 60, burners: [5, 0, 0, 0] }, { t: 400, person: 'out' as const }];
    expect(worldAt(kf, 30, DEFAULT_WORLD).burners[0]).toBe(0);
    expect(worldAt(kf, 100, DEFAULT_WORLD).burners[0]).toBe(5);
    expect(worldAt(kf, 500, DEFAULT_WORLD).person).toBe('out');
  });

  it('the PRNG is deterministic', () => {
    const a = makeRng(7);
    const b = makeRng(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});
