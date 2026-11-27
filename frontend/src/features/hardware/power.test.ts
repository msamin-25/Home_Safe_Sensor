import { describe, expect, it } from 'vitest';
import { DEFAULT_POWER, powerBudget } from './power';

describe('power budget (estimates)', () => {
  it('defaults: ~2.5 weeks of backup with daily cooking, ~4 months idle, ~1 kWh/year on USB', () => {
    const r = powerBudget(DEFAULT_POWER);
    expect(r.idleAvgMa).toBeGreaterThan(0.2);
    expect(r.idleAvgMa).toBeLessThan(0.3);
    // daily avg = (25.015 mA × 1.5 h + 0.257 mA × 22.5 h) / 24 ≈ 1.80 mA; 773 mAh / (1.80 × 24) ≈ 17.8 days
    expect(r.batteryDays).toBeCloseTo(17.8, 0);
    expect(powerBudget({ ...DEFAULT_POWER, cookingHoursPerDay: 0 }).batteryDays).toBeGreaterThan(110);
    expect(r.hotHoursOnBattery).toBeGreaterThan(25);
    expect(r.usbKwhPerYear).toBeCloseTo(0.96, 1);
  });
  it('less cooking and rarer check-ins last longer', () => {
    const a = powerBudget({ ...DEFAULT_POWER, cookingHoursPerDay: 0 });
    const b = powerBudget({ ...DEFAULT_POWER, cookingHoursPerDay: 0, heartbeatMin: 60 });
    expect(b.batteryDays).toBeGreaterThan(a.batteryDays);
    expect(a.batteryDays).toBeGreaterThan(powerBudget(DEFAULT_POWER).batteryDays);
  });
});
