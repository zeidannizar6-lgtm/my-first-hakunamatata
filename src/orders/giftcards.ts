// Gift cards: a code with a balance in shekels. The owner makes and edits them; shoppers can buy one
// (active once paid). Spending is a ledger row linked to the order, so cancelling gives it back.
import type { Database } from "bun:sqlite";
import { randomBytes } from "node:crypto";

export const GIFT_DESIGNS = ["brand", "foil", "noir", "blush", "pattern", "festive"] as const;
export type GiftDesign = (typeof GIFT_DESIGNS)[number];
export type GiftStatus = "pending" | "active" | "disabled";

export function migrateGiftCards(db: Database): void {
  db.exec(`CREATE TABLE IF NOT EXISTS gift_cards (id INTEGER PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    code TEXT NOT NULL, initial INTEGER NOT NULL, balance INTEGER NOT NULL CHECK (balance >= 0),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending','active','disabled')), design TEXT NOT NULL DEFAULT 'brand',
    to_name TEXT NOT NULL DEFAULT '', from_name TEXT NOT NULL DEFAULT '', message TEXT NOT NULL DEFAULT '',
    buyer_name TEXT NOT NULL DEFAULT '', buyer_phone TEXT NOT NULL DEFAULT '', paid_via TEXT NOT NULL DEFAULT 'owner',
    view_token TEXT NOT NULL DEFAULT '', expires_at TEXT, created_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE (store_id, code))`);
  db.exec(`CREATE TABLE IF NOT EXISTS gift_card_ledger (id INTEGER PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    card_id INTEGER NOT NULL REFERENCES gift_cards(id) ON DELETE CASCADE, order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
    delta INTEGER NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('issue','spend','refund','adjust')), note TEXT NOT NULL DEFAULT '', actor TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`);
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS gift_ledger_once ON gift_card_ledger (order_id, kind) WHERE order_id IS NOT NULL");
}

export type GiftCard = {
  id: number; code: string; initial: number; balance: number; status: GiftStatus; design: GiftDesign;
  toName: string; fromName: string; message: string; buyerName: string; buyerPhone: string; paidVia: string;
  viewToken: string; expiresAt: string | null; createdBy: string; createdAt: string;
};
const rowTo = (r: any): GiftCard => ({
  id: r.id, code: r.code, initial: r.initial, balance: r.balance, status: r.status, design: (GIFT_DESIGNS as readonly string[]).includes(r.design) ? r.design : "brand",
  toName: r.to_name, fromName: r.from_name, message: r.message, buyerName: r.buyer_name, buyerPhone: r.buyer_phone, paidVia: r.paid_via,
  viewToken: r.view_token, expiresAt: r.expires_at, createdBy: r.created_by, createdAt: r.created_at,
});

// no 0/O, 1/I: easy to read out over the phone
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newCode(): string {
  const b = randomBytes(12);
  const s = Array.from(b, (x) => ALPHA[x % ALPHA.length]).join("");
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}
/** "abcd efgh-jklm" → "ABCD-EFGH-JKLM"; null if it can't be a code. */
export function cleanCode(raw: string): string | null {
  const s = String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return s.length === 12 ? `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}` : null;
}

export const getGiftCard = (db: Database, storeId: number, id: number): GiftCard | null => { const r = db.query("SELECT * FROM gift_cards WHERE id = ? AND store_id = ?").get(id, storeId); return r ? rowTo(r) : null; };
export const giftByCode = (db: Database, storeId: number, code: string): GiftCard | null => { const r = db.query("SELECT * FROM gift_cards WHERE store_id = ? AND code = ?").get(storeId, code); return r ? rowTo(r) : null; };
export const giftByToken = (db: Database, storeId: number, token: string): GiftCard | null => { const r = token.length >= 16 ? db.query("SELECT * FROM gift_cards WHERE store_id = ? AND view_token = ?").get(storeId, token) : null; return r ? rowTo(r) : null; };
export function listGiftCards(db: Database, storeId: number): GiftCard[] {
  return (db.query("SELECT * FROM gift_cards WHERE store_id = ? ORDER BY (status = 'pending') DESC, id DESC LIMIT 1000").all(storeId) as any[]).map(rowTo);
}

export const isExpired = (c: Pick<GiftCard, "expiresAt">, now = Date.now()) => !!c.expiresAt && Date.parse(c.expiresAt) < now;
/** Can it pay for something right now? */
export const usable = (c: GiftCard | null): c is GiftCard => !!c && c.status === "active" && c.balance > 0 && !isExpired(c);

export type NewGift = { amount: number; design: GiftDesign; toName: string; fromName: string; message: string; buyerName?: string; buyerPhone?: string;
  status: GiftStatus; paidVia: string; expiresAt: string | null; actor: string };
export function createGiftCard(db: Database, storeId: number, g: NewGift): GiftCard {
  return db.transaction(() => {
    let code = newCode();
    while (db.query("SELECT 1 FROM gift_cards WHERE store_id = ? AND code = ?").get(storeId, code)) code = newCode();
    const row = db.query(`INSERT INTO gift_cards (store_id, code, initial, balance, status, design, to_name, from_name, message, buyer_name, buyer_phone, paid_via, view_token, expires_at, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`).get(storeId, code, g.amount, g.amount, g.status, g.design, g.toName.slice(0, 40), g.fromName.slice(0, 40),
      g.message.slice(0, 200), (g.buyerName ?? "").slice(0, 60), g.buyerPhone ?? "", g.paidVia, randomBytes(18).toString("base64url"), g.expiresAt, g.actor);
    const c = rowTo(row);
    db.query("INSERT INTO gift_card_ledger (store_id, card_id, delta, kind, actor) VALUES (?, ?, ?, 'issue', ?)").run(storeId, c.id, g.amount, g.actor);
    return c;
  })();
}

export function updateGiftCard(db: Database, storeId: number, id: number, f: { toName: string; fromName: string; message: string; design: GiftDesign; expiresAt: string | null }): void {
  db.query("UPDATE gift_cards SET to_name = ?, from_name = ?, message = ?, design = ?, expires_at = ? WHERE id = ? AND store_id = ?")
    .run(f.toName.slice(0, 40), f.fromName.slice(0, 40), f.message.slice(0, 200), f.design, f.expiresAt, id, storeId);
}
export function setGiftStatus(db: Database, storeId: number, id: number, status: GiftStatus): void {
  db.query("UPDATE gift_cards SET status = ? WHERE id = ? AND store_id = ?").run(status, id, storeId);
}
/** The owner adds or takes away money by hand. Never below zero. False if refused. */
export function adjustGift(db: Database, storeId: number, id: number, delta: number, note: string, actor: string): boolean {
  return db.transaction(() => {
    const c = getGiftCard(db, storeId, id);
    if (!c || !Number.isInteger(delta) || delta === 0 || c.balance + delta < 0 || c.balance + delta > 10_000_000) return false;
    db.query("UPDATE gift_cards SET balance = balance + ? WHERE id = ?").run(delta, id);
    db.query("INSERT INTO gift_card_ledger (store_id, card_id, delta, kind, note, actor) VALUES (?, ?, ?, 'adjust', ?, ?)").run(storeId, id, delta, note.slice(0, 200), actor);
    return true;
  })();
}

/** Inside the order transaction: take up to `amount` off the card for this order. Returns what was taken. */
export function spendGift(db: Database, storeId: number, cardId: number, orderId: number, amount: number): number {
  const c = getGiftCard(db, storeId, cardId);
  if (!usable(c) || amount <= 0) return 0;
  const take = Math.min(c.balance, amount);
  db.query("UPDATE gift_cards SET balance = balance - ? WHERE id = ?").run(take, cardId);
  db.query("INSERT INTO gift_card_ledger (store_id, card_id, order_id, delta, kind) VALUES (?, ?, ?, ?, 'spend')").run(storeId, cardId, orderId, -take);
  return take;
}
/** An order was cancelled: give back what it took from a gift card (once). */
export function refundGiftForOrder(db: Database, storeId: number, orderId: number): void {
  const s = db.query("SELECT card_id, delta FROM gift_card_ledger WHERE store_id = ? AND order_id = ? AND kind = 'spend'").get(storeId, orderId) as any;
  if (!s) return;
  const r = db.query("INSERT OR IGNORE INTO gift_card_ledger (store_id, card_id, order_id, delta, kind) VALUES (?, ?, ?, ?, 'refund')").run(storeId, s.card_id, orderId, -s.delta);
  if (r.changes) db.query("UPDATE gift_cards SET balance = balance + ? WHERE id = ?").run(-s.delta, s.card_id);
}

export type GiftLedgerRow = { delta: number; kind: string; note: string; actor: string; orderId: number | null; orderNumber: number | null; createdAt: string };
export function giftHistory(db: Database, storeId: number, cardId: number): GiftLedgerRow[] {
  return (db.query("SELECT l.*, o.number FROM gift_card_ledger l LEFT JOIN orders o ON o.id = l.order_id WHERE l.store_id = ? AND l.card_id = ? ORDER BY l.id DESC").all(storeId, cardId) as any[])
    .map((r) => ({ delta: r.delta, kind: r.kind, note: r.note, actor: r.actor, orderId: r.order_id, orderNumber: r.number ?? null, createdAt: r.created_at }));
}
