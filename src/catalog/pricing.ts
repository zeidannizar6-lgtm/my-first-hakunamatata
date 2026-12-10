import type { Locale } from "../types";

export type Priced = { price: number; oldPrice: number | null; saleEndsAt: string | null };

export function isOnSale(p: Priced, now: Date = new Date()): boolean {
  if (p.oldPrice == null || p.oldPrice <= p.price) return false;
  if (p.saleEndsAt && new Date(p.saleEndsAt).getTime() <= now.getTime()) return false;
  return true;
}

/** Price the shopper pays right now. An expired sale falls back to the old price. */
export function effectivePrice(p: Priced, now: Date = new Date()): number {
  if (p.oldPrice != null && p.oldPrice > p.price && !isOnSale(p, now)) return p.oldPrice;
  return p.price;
}

export function discountPercent(p: Priced, now: Date = new Date()): number {
  if (!isOnSale(p, now)) return 0;
  return Math.round(((p.oldPrice! - p.price) / p.oldPrice!) * 100);
}

export function formatMoney(agorot: number, _locale: Locale = "ar"): string {
  const whole = agorot % 100 === 0;
  const n = whole ? String(agorot / 100) : (agorot / 100).toFixed(2);
  return `₪${n}`;
}

/** Parse "149.9" / "149,90" (shekels) into agorot, or null. */
export function parseShekels(input: string | number): number | null {
  const s = String(input).trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(parseFloat(s) * 100);
}
