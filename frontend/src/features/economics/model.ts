/**
 * Unit economics model. EVERY output is a directional estimate built on
 * untested assumptions; nothing here is a forecast or a quote.
 */
import { bomTotal, BOM, type Tier, TIERS } from '../hardware/bom';

export type ChannelId = 'paid' | 'referral' | 'partner' | 'insurer';

export interface Channel {
  id: ChannelId;
  label: string;
  share: number; // % of units (normalised to 100)
  cac: number; // CAD per acquired customer
  discountPct: number; // wholesale / partner discount off list price
  shippingFactor: number; // bulk shipping to partners costs less per unit
}

export interface EconInputs {
  price: number;
  tier: Tier;
  includeTooling: boolean;
  toolingCost: number;
  toolingUnits: number;
  packaging: number;
  shipping: number;
  paymentPct: number;
  paymentFixed: number;
  returnRate: number; // %
  returnScrapPct: number; // % of COGS lost per returned unit
  cloudPerMonth: number;
  lifetimeMonths: number;
  supportPerUnit: number;
  channels: Channel[];
  plan: { enabled: boolean; pricePerMonth: number; costPerMonth: number; attachPct: number; months: number };
  scalingThreshold: number;
}

const packagingAt = (tier: Tier) => BOM.find((r) => r.category === 'packaging')?.cad[tier] ?? 0;

export const DEFAULT_INPUTS: EconInputs = {
  price: 50,
  tier: 1000,
  includeTooling: true,
  toolingCost: 15000,
  toolingUnits: 10000,
  packaging: packagingAt(1000),
  shipping: 9.5,
  paymentPct: 2.9,
  paymentFixed: 0.3,
  returnRate: 5,
  returnScrapPct: 50,
  cloudPerMonth: 0.04,
  lifetimeMonths: 36,
  supportPerUnit: 2,
  channels: [
    { id: 'paid', label: 'Paid ads', share: 40, cac: 38, discountPct: 0, shippingFactor: 1 },
    { id: 'referral', label: 'Referral', share: 25, cac: 12, discountPct: 0, shippingFactor: 1 },
    { id: 'partner', label: 'Partner (pharmacy, home care)', share: 25, cac: 6, discountPct: 25, shippingFactor: 0.3 },
    { id: 'insurer', label: 'Insurer wholesale', share: 10, cac: 2, discountPct: 35, shippingFactor: 0.3 },
  ],
  plan: { enabled: false, pricePerMonth: 4.99, costPerMonth: 1.2, attachPct: 25, months: 18 },
  scalingThreshold: 1.5,
};

export interface Breakdown {
  revenue: number; // after refunds
  paymentFees: number;
  bom: number;
  packaging: number;
  tooling: number;
  shipping: number;
  returns: number;
  cloud: number;
  support: number;
  planMargin: number;
  cm: number;
}

export function unitCogs(i: EconInputs, tier: Tier = i.tier): { bom: number; tooling: number } {
  const bom = bomTotal(tier, ['packaging']);
  const tooling = i.includeTooling && tier >= 1000 ? i.toolingCost / Math.max(1, i.toolingUnits) : 0;
  return { bom, tooling };
}

/** Contribution margin for one unit sold through `ch`. */
export function channelBreakdown(i: EconInputs, ch: Channel, tier: Tier = i.tier): Breakdown {
  const price = i.price * (1 - ch.discountPct / 100);
  const r = i.returnRate / 100;
  const { bom, tooling } = unitCogs(i, tier);
  const packaging = tier === i.tier ? i.packaging : packagingAt(tier);
  const cogs = bom + tooling + packaging;
  const shipping = i.shipping * ch.shippingFactor;
  const revenue = price * (1 - r);
  const paymentFees = ch.id === 'insurer' ? 0 : (price * i.paymentPct) / 100 + i.paymentFixed; // wholesale is invoiced
  const returns = r * (shipping + (cogs * i.returnScrapPct) / 100);
  const cloud = i.cloudPerMonth * i.lifetimeMonths;
  const planMargin = i.plan.enabled
    ? (i.plan.attachPct / 100) * i.plan.months * (i.plan.pricePerMonth * (1 - i.paymentPct / 100) - i.plan.costPerMonth)
    : 0;
  const cm = revenue - paymentFees - cogs - shipping - returns - cloud - i.supportPerUnit + planMargin;
  return { revenue, paymentFees, bom, packaging, tooling, shipping, returns, cloud, support: i.supportPerUnit, planMargin, cm };
}

export interface Result {
  shares: Record<ChannelId, number>; // normalised 0..1
  perChannel: Array<{ channel: Channel; b: Breakdown; ratio: number }>;
  blended: Breakdown;
  blendedCac: number;
  ratio: number; // CM : CAC
  scalingReady: boolean;
  shareSum: number;
}

export function compute(i: EconInputs, tier: Tier = i.tier): Result {
  const shareSum = i.channels.reduce((s, c) => s + Math.max(0, c.share), 0);
  const norm = shareSum > 0 ? shareSum : 1;
  const perChannel = i.channels.map((channel) => {
    const b = channelBreakdown(i, channel, tier);
    return { channel, b, ratio: channel.cac > 0 ? b.cm / channel.cac : Number.POSITIVE_INFINITY };
  });
  const keys: Array<keyof Breakdown> = ['revenue', 'paymentFees', 'bom', 'packaging', 'tooling', 'shipping', 'returns', 'cloud', 'support', 'planMargin', 'cm'];
  const blended = Object.fromEntries(keys.map((k) => [k, perChannel.reduce((s, p) => s + (Math.max(0, p.channel.share) / norm) * p.b[k], 0)])) as unknown as Breakdown;
  const blendedCac = i.channels.reduce((s, c) => s + (Math.max(0, c.share) / norm) * c.cac, 0);
  const ratio = blendedCac > 0 ? blended.cm / blendedCac : Number.POSITIVE_INFINITY;
  const shares = Object.fromEntries(i.channels.map((c) => [c.id, Math.max(0, c.share) / norm])) as Record<ChannelId, number>;
  return { shares, perChannel, blended, blendedCac, ratio, scalingReady: blended.cm > 0 && ratio >= i.scalingThreshold, shareSum };
}

/** Margin and CM:CAC at every volume tier: does scale improve the economics? */
export function byVolume(i: EconInputs) {
  return TIERS.map((tier) => {
    const r = compute(i, tier);
    return { tier, label: tier === 1 ? '1' : tier.toLocaleString('en-CA'), cm: r.blended.cm, ratio: Number.isFinite(r.ratio) ? r.ratio : null, cogs: unitCogs(i, tier).bom };
  });
}
