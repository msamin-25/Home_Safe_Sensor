import { describe, expect, it } from 'vitest';
import { byVolume, channelBreakdown, compute, DEFAULT_INPUTS, type EconInputs } from './model';

const withInputs = (patch: Partial<EconInputs>): EconInputs => ({ ...DEFAULT_INPUTS, ...patch });

describe('unit economics (directional)', () => {
  it('payment fees are 2.9% + $0.30 on direct sales, none on invoiced wholesale', () => {
    const paid = channelBreakdown(DEFAULT_INPUTS, DEFAULT_INPUTS.channels[0]);
    expect(paid.paymentFees).toBeCloseTo(50 * 0.029 + 0.3, 6);
    const insurer = channelBreakdown(DEFAULT_INPUTS, DEFAULT_INPUTS.channels[3]);
    expect(insurer.paymentFees).toBe(0);
  });

  it('contribution margin is revenue minus every unit cost', () => {
    const b = channelBreakdown(DEFAULT_INPUTS, DEFAULT_INPUTS.channels[0]);
    const sum = b.revenue - b.paymentFees - b.bom - b.packaging - b.tooling - b.shipping - b.returns - b.cloud - b.support + b.planMargin;
    expect(b.cm).toBeCloseTo(sum, 9);
  });

  it('scaling improves margin: CM rises with volume tier', () => {
    const v = byVolume(DEFAULT_INPUTS);
    for (let k = 1; k < v.length; k++) expect(v[k].cm).toBeGreaterThan(v[k - 1].cm);
    expect(v[0].cogs).toBeGreaterThan(v[3].cogs * 3);
  });

  it('the alert plan adds margin per device', () => {
    const off = compute(DEFAULT_INPUTS).blended.cm;
    const on = compute(withInputs({ plan: { ...DEFAULT_INPUTS.plan, enabled: true } })).blended.cm;
    expect(on - off).toBeCloseTo(0.25 * 18 * (4.99 * (1 - 0.029) - 1.2), 6);
  });

  it('shares are normalised and the scaling-ready flag follows the threshold', () => {
    const r = compute(withInputs({ channels: DEFAULT_INPUTS.channels.map((c) => ({ ...c, share: c.share * 2 })) }));
    expect(r.shareSum).toBe(200);
    expect(Object.values(r.shares).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    const cheap = compute(
      withInputs({
        tier: 10000,
        plan: { ...DEFAULT_INPUTS.plan, enabled: true },
        channels: DEFAULT_INPUTS.channels.map((c) => ({ ...c, cac: 3 })),
      }),
    );
    expect(cheap.scalingReady).toBe(true);
    expect(compute(withInputs({ scalingThreshold: 1000 })).scalingReady).toBe(false);
  });

  it('zero CAC everywhere gives an infinite ratio rather than NaN', () => {
    const r = compute(withInputs({ channels: DEFAULT_INPUTS.channels.map((c) => ({ ...c, cac: 0 })) }));
    expect(r.ratio).toBe(Number.POSITIVE_INFINITY);
  });
});
