// Who changed which stock, when, and why. The database triggers do the recording; this sets the "who".
import type { Database } from "bun:sqlite";
import type { SessionInfo } from "../auth/session";

export type Actor = { label?: string; reason?: string };

/** Runs `fn` with this person (and reason) on every stock change it makes. Nests: inner calls may set just a reason. */
export function withActor<T>(db: Database, actor: Actor, fn: () => T): T {
  return db.transaction(() => {
    const prev = db.query("SELECT label, reason FROM stock_actor WHERE id = 1").get() as { label: string | null; reason: string | null };
    db.query("UPDATE stock_actor SET label = ?, reason = ? WHERE id = 1").run(actor.label ?? prev.label, actor.reason ?? prev.reason);
    try {
      return fn();
    } finally {
      db.query("UPDATE stock_actor SET label = ?, reason = ? WHERE id = 1").run(prev.label, prev.reason);
    }
  })();
}

/** How a logged-in person appears in the history. */
export function actorLabel(s: SessionInfo): string {
  return s.user.role === "operator" ? `Platform operator (${s.user.email})` : s.user.email;
}

export function lastLogId(db: Database): number {
  return ((db.query("SELECT MAX(id) id FROM stock_log").get() as any)?.id as number) ?? 0;
}

export type StockEntry = {
  id: number; productId: number | null; productName: string; productNameEn: string; size: string; color: string;
  before: number; after: number; actor: string; reason: string; createdAt: string;
};
export type HistoryFilter = { productId?: number; who?: string; from?: string; to?: string; limit?: number; offset?: number };

/** Newest first. Dates are YYYY-MM-DD in shop time (from/to inclusive). */
export function stockHistory(db: Database, storeId: number, f: HistoryFilter): StockEntry[] {
  const where = ["store_id = ?"]; const args: any[] = [storeId];
  if (f.productId) { where.push("product_id = ?"); args.push(f.productId); }
  if (f.who === "Shoppers") where.push("actor LIKE 'Shopper: %'");
  else if (f.who) { where.push("actor = ?"); args.push(f.who); }
  if (f.from) { where.push("date(created_at, '+2 hours') >= ?"); args.push(f.from); }
  if (f.to) { where.push("date(created_at, '+2 hours') <= ?"); args.push(f.to); }
  const rows = db.query(`SELECT * FROM stock_log WHERE ${where.join(" AND ")} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(...args, Math.min(f.limit ?? 200, 1000), f.offset ?? 0) as any[];
  return rows.map((r) => ({ id: r.id, productId: r.product_id, productName: r.product_name, productNameEn: r.product_name_en, size: r.size, color: r.color,
    before: r.before, after: r.after, actor: r.actor, reason: r.reason, createdAt: r.created_at }));
}

export function historyPeople(db: Database, storeId: number): string[] {
  const all = (db.query("SELECT DISTINCT actor FROM stock_log WHERE store_id = ? ORDER BY actor").all(storeId) as any[]).map((r) => r.actor as string);
  // every shopper is one choice; staff and owners stay easy to find
  return [...new Set(all.map((a) => (a.startsWith("Shopper: ") ? "Shoppers" : a)))];
}
