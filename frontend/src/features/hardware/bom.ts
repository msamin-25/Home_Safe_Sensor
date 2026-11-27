import bomJson from './bom.json';

export type Tier = 1 | 100 | 1000 | 10000;
export const TIERS: Tier[] = [1, 100, 1000, 10000];

export interface BomRow {
  id: string;
  part: string;
  category: string;
  function: string;
  qty: number;
  supplier: string;
  cad: Record<Tier, number>;
  explorerPart: string;
  priceStatus: string;
  notes: string;
}

export const BOM: BomRow[] = (bomJson as { rows: BomRow[] }).rows;

export const lineCost = (r: BomRow, tier: Tier) => r.cad[tier] * r.qty;

/** Per-unit cost at a tier, optionally excluding categories (e.g. packaging). */
export function bomTotal(tier: Tier, exclude: string[] = []): number {
  return BOM.filter((r) => !exclude.includes(r.category)).reduce((s, r) => s + lineCost(r, tier), 0);
}
