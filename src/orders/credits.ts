// Credits (loyalty): the owner's rule, e.g. every 100 ₪ spent earns 1 credit and 5 credits take 50 ₪ off.
// Every change is a ledger row linked to its order, so the owner sees which orders earned what.
// The shopper is known only by phone number (no login), so earning waits for delivery and spending is
// checked by the owner when they confirm the order.
import type { Database } from "bun:sqlite";
import type { ShopRules } from "../stores/rules";
import { COUNTS } from "./sale";

export function migrateCredits(db: Database): void {
  db.exec(`CREATE TABLE IF NOT EXISTS credit_ledger (id INTEGER PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    phone TEXT NOT NULL, order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL, delta INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('earn','spend','refund','reverse','adjust')), note TEXT NOT NULL DEFAULT '', actor TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`);
  db.exec("CREATE INDEX IF NOT EXISTS credit_ledger_phone ON credit_ledger (store_id, phone)");
  // an order earns once, spends once, and is reversed/refunded once
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS credit_ledger_once ON credit_ledger (order_id, kind) WHERE order_id IS NOT NULL AND kind != 'adjust'");
}

export const creditsActive = (r: ShopRules) => !!(r.creditsOn && r.creditEvery && r.creditRedeemN && r.creditRedeemValue);

export function creditBalance(db: Database, storeId: number, phone: string): number {
  return (db.query("SELECT COALESCE(SUM(delta), 0) n FROM credit_ledger WHERE store_id = ? AND phone = ?").get(storeId, phone) as any).n;
}

/** What credits can take off `goods` (agorot): whole steps only, never more than the goods. */
export function creditOffer(r: ShopRules, balance: number, goods: number): { credits: number; value: number } {
  if (!creditsActive(r) || goods <= 0) return { credits: 0, value: 0 };
  const steps = Math.min(Math.floor(balance / r.creditRedeemN!), Math.floor(goods / r.creditRedeemValue!));
  return steps > 0 ? { credits: steps * r.creditRedeemN!, value: steps * r.creditRedeemValue! } : { credits: 0, value: 0 };
}

const add = (db: Database, storeId: number, phone: string, orderId: number | null, delta: number, kind: string, note = "", actor = "") =>
  db.query("INSERT OR IGNORE INTO credit_ledger (store_id, phone, order_id, delta, kind, note, actor) VALUES (?, ?, ?, ?, ?, ?, ?)").run(storeId, phone, orderId, delta, kind, note, actor);

/** Called inside the order transaction. */
export function spendCredits(db: Database, storeId: number, phone: string, orderId: number, credits: number): void {
  if (credits > 0) add(db, storeId, phone, orderId, -credits, "spend");
}

/** An order arrived (or was bought in the shop): earn on the goods paid for, once. */
export function earnForOrder(db: Database, storeId: number, orderId: number, r: ShopRules): void {
  if (!creditsActive(r)) return;
  const o = db.query("SELECT phone, subtotal, discount, credit_discount, status FROM orders WHERE id = ? AND store_id = ?").get(orderId, storeId) as any;
  if (!o || !o.phone || o.status !== "delivered") return;
  const n = Math.floor(Math.max(0, o.subtotal - o.discount - o.credit_discount) / r.creditEvery!);
  if (n > 0) add(db, storeId, o.phone, orderId, n, "earn");
}

/** An order was cancelled: take back what it earned and give back what it spent (each once). */
export function undoForOrder(db: Database, storeId: number, orderId: number): void {
  const rows = db.query("SELECT phone, delta, kind FROM credit_ledger WHERE store_id = ? AND order_id = ? AND kind IN ('earn','spend')").all(storeId, orderId) as any[];
  for (const r of rows) add(db, storeId, r.phone, orderId, -r.delta, r.kind === "earn" ? "reverse" : "refund");
}

/** The owner corrects a balance by hand. It never goes below zero. Returns false if refused. */
export function adjustCredits(db: Database, storeId: number, phone: string, delta: number, note: string, actor: string): boolean {
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 100000) return false;
  if (creditBalance(db, storeId, phone) + delta < 0) return false;
  add(db, storeId, phone, null, delta, "adjust", note.slice(0, 200), actor);
  return true;
}

export type CreditRow = { phone: string; name: string; balance: number; earned: number; spent: number; last: string };
export function creditCustomers(db: Database, storeId: number): CreditRow[] {
  return db.query(`SELECT l.phone, SUM(l.delta) balance, SUM(CASE WHEN l.kind IN ('earn','reverse') THEN l.delta ELSE 0 END) earned,
      -SUM(CASE WHEN l.kind IN ('spend','refund') THEN l.delta ELSE 0 END) spent, MAX(l.created_at) last,
      COALESCE((SELECT customer_name FROM orders o WHERE o.store_id = l.store_id AND o.phone = l.phone AND o.payment != 'store' ORDER BY o.id DESC LIMIT 1), '') name
    FROM credit_ledger l WHERE l.store_id = ? GROUP BY l.phone ORDER BY balance DESC, last DESC LIMIT 1000`).all(storeId) as CreditRow[];
}
export type LedgerRow = { id: number; orderId: number | null; orderNumber: number | null; delta: number; kind: string; note: string; actor: string; createdAt: string };
export function creditHistory(db: Database, storeId: number, phone: string): LedgerRow[] {
  return (db.query(`SELECT l.*, o.number FROM credit_ledger l LEFT JOIN orders o ON o.id = l.order_id WHERE l.store_id = ? AND l.phone = ? ORDER BY l.id DESC LIMIT 500`).all(storeId, phone) as any[])
    .map((r) => ({ id: r.id, orderId: r.order_id, orderNumber: r.number ?? null, delta: r.delta, kind: r.kind, note: r.note, actor: r.actor, createdAt: r.created_at }));
}

/** Credits an order will earn when it arrives (what earnForOrder would add). */
export const creditsFor = (r: ShopRules, o: { subtotal: number; discount: number; credit_discount?: number; creditDiscount?: number }) =>
  creditsActive(r) ? Math.floor(Math.max(0, o.subtotal - o.discount - (o.credit_discount ?? o.creditDiscount ?? 0)) / r.creditEvery!) : 0;

const PENDING_SQL = `FROM orders o WHERE o.store_id = ? AND o.status != 'delivered' AND ${COUNTS("o")}
  AND NOT EXISTS (SELECT 1 FROM credit_ledger l WHERE l.order_id = o.id AND l.kind = 'earn')`;

/** Credits on the way: orders that count as sales but haven't arrived yet, so nothing is earned. */
export function pendingCredits(db: Database, storeId: number, phone: string, r: ShopRules): number {
  if (!creditsActive(r)) return 0;
  const rows = db.query(`SELECT subtotal, discount, credit_discount ${PENDING_SQL} AND o.phone = ?`).all(storeId, phone) as any[];
  return rows.reduce((n, o) => n + creditsFor(r, o), 0);
}

/** Every number with credits on the way, for the owner's list. */
export function pendingByPhone(db: Database, storeId: number, r: ShopRules): Map<string, { n: number; name: string }> {
  const out = new Map<string, { n: number; name: string }>();
  if (!creditsActive(r)) return out;
  for (const o of db.query(`SELECT phone, customer_name, subtotal, discount, credit_discount ${PENDING_SQL} AND o.phone != '' ORDER BY o.id`).all(storeId) as any[]) {
    const n = creditsFor(r, o);
    if (n <= 0) continue;
    const cur = out.get(o.phone);
    out.set(o.phone, { n: (cur?.n ?? 0) + n, name: o.customer_name || cur?.name || "" });
  }
  return out;
}

// the "My credits" page answers at most 20 lookups a minute per shop, so nobody can sweep through phone numbers
const lookups = new Map<number, { minute: number; n: number }>();
export function creditLookupAllowed(storeId: number, limit = 20): boolean {
  const minute = Math.floor(Date.now() / 60000);
  const c = lookups.get(storeId);
  if (!c || c.minute !== minute) { lookups.set(storeId, { minute, n: 1 }); return true; }
  return ++c.n <= limit;
}
export const resetCreditLookups = () => lookups.clear();
