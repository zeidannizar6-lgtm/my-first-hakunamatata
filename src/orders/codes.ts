import type { Database } from "bun:sqlite";

export type DiscountCode = { id: number; storeId: number; code: string; percent: number; active: boolean; uses: number; maxUses: number | null; endsAt: string | null };

const toCode = (r: any): DiscountCode => ({ id: r.id, storeId: r.store_id, code: r.code, percent: r.percent, active: !!r.active, uses: r.uses, maxUses: r.max_uses, endsAt: r.ends_at });

export function normalizeCode(raw: string): string {
  return String(raw ?? "").trim().toUpperCase();
}

export function createCode(db: Database, storeId: number, c: { code: string; percent: number; active?: boolean; maxUses?: number | null; endsAt?: string | null }): number {
  const code = normalizeCode(c.code);
  if (!/^[A-Z0-9_-]{2,30}$/.test(code)) throw new Error("bad code");
  const pct = Math.floor(Number(c.percent));
  if (!(pct >= 1 && pct <= 90)) throw new Error("bad percent");
  const ends = c.endsAt && /^\d{4}-\d{2}-\d{2}$/.test(c.endsAt) ? c.endsAt : null;
  const max = c.maxUses && c.maxUses > 0 ? Math.floor(c.maxUses) : null;
  return (db.query("INSERT INTO discount_codes (store_id, code, percent, active, max_uses, ends_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id")
    .get(storeId, code, pct, c.active === false ? 0 : 1, max, ends) as any).id;
}

export function listCodes(db: Database, storeId: number): DiscountCode[] {
  return (db.query("SELECT * FROM discount_codes WHERE store_id = ? ORDER BY id DESC").all(storeId) as any[]).map(toCode);
}

export function deleteCode(db: Database, storeId: number, id: number): boolean {
  return db.query("DELETE FROM discount_codes WHERE id = ? AND store_id = ?").run(id, storeId).changes > 0;
}

/** A code that can be used right now in this store, or null. */
export function findValidCode(db: Database, storeId: number, raw: string): DiscountCode | null {
  const code = normalizeCode(raw);
  if (!code) return null;
  const r = db.query("SELECT * FROM discount_codes WHERE store_id = ? AND code = ?").get(storeId, code) as any;
  if (!r) return null;
  const c = toCode(r);
  if (!c.active) return null;
  if (c.maxUses != null && c.uses >= c.maxUses) return null;
  if (c.endsAt && c.endsAt < new Date().toISOString().slice(0, 10)) return null;
  return c;
}

export function discountFor(subtotal: number, c: DiscountCode | null): number {
  return c ? Math.round((subtotal * c.percent) / 100) : 0;
}
