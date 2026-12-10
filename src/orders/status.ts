// Order status changes, and the tidying that happens on its own: card payments nobody finished, and
// reservations whose hold ran out, are cancelled and their pieces go back to stock (exactly once).
import type { Database } from "bun:sqlite";
import { withActor } from "../catalog/stock-log";
import { earnForOrder, undoForOrder } from "./credits";
import { refundGiftForOrder } from "./giftcards";
import { cleanRules } from "../stores/rules";
import { getOrderItems, rowToOrder, type Order, type OrderStatus } from "./checkout";

export function getStoreOrder(db: Database, storeId: number, id: number): Order | null {
  const r = db.query("SELECT * FROM orders WHERE id = ? AND store_id = ?").get(id, storeId);
  return r ? rowToOrder(r) : null;
}

/** Moves an order to a new status. Cancelling returns its items to stock exactly once; a cancelled order is final. */
export function setOrderStatus(db: Database, storeId: number, id: number, status: OrderStatus, reason?: string): "ok" | "not_found" | "final" | "not_allowed" {
  return db.transaction(() => {
    const o = getStoreOrder(db, storeId, id);
    if (!o) return "not_found";
    if (o.status === "cancelled") return o.status === status ? "ok" : "final";
    // a card payment still waiting can only be called off; it moves on once the bank says yes
    if (o.payState === "pending" && status !== "cancelled") return "not_allowed";
    // a reservation ends through "what did they buy" (finishReservation), which keeps or returns each piece
    if (o.kind === "reserve" && (status === "out_for_delivery" || status === "delivered")) return "not_allowed";
    if (status === "cancelled" && o.payState === "pending") db.query("UPDATE orders SET pay_state = 'failed' WHERE id = ?").run(id);
    if (status === "cancelled") {
      withActor(db, { reason: reason ?? `Order #${o.number} cancelled` }, () => {
        for (const it of getOrderItems(db, o.id)) {
          if (it.variantId) db.query("UPDATE variants SET stock = stock + ? WHERE id = ?").run(it.qty, it.variantId);
        }
      });
    }
    db.query("UPDATE orders SET status = ? WHERE id = ? AND store_id = ?").run(status, id, storeId);
    if (status === "cancelled") { undoForOrder(db, storeId, id); refundGiftForOrder(db, storeId, id); }
    if (status === "delivered") earnForOrder(db, storeId, id, rulesOf(db, storeId));
    return "ok";
  })();
}

const rulesOf = (db: Database, storeId: number) => cleanRules(JSON.parse((db.query("SELECT settings_json s FROM stores WHERE id = ?").get(storeId) as any)?.s || "{}"));

export const CARD_WAIT_MINUTES = 30;

/** Cheap; runs on shop and panel pages. Returns how many orders it cancelled. */
export function sweepOrders(db: Database, storeId: number): number {
  const stale = db.query(`SELECT id, number FROM orders WHERE store_id = ? AND pay_state = 'pending' AND status != 'cancelled' AND created_at < datetime('now', '-${CARD_WAIT_MINUTES} minutes')`).all(storeId) as any[];
  for (const o of stale) withActor(db, { label: "System" }, () => {
    db.query("UPDATE orders SET pay_state = 'failed' WHERE id = ?").run(o.id);
    setOrderStatus(db, storeId, o.id, "cancelled", `Order #${o.number}: card payment not finished`);
  });
  const expired = db.query("SELECT id, number FROM orders WHERE store_id = ? AND kind = 'reserve' AND status NOT IN ('delivered', 'cancelled') AND hold_until IS NOT NULL AND hold_until < ?").all(storeId, new Date().toISOString()) as any[];
  for (const o of expired) withActor(db, { label: "System" }, () => setOrderStatus(db, storeId, o.id, "cancelled", `Reservation #${o.number} ran out`));
  return stale.length + expired.length;
}

/**
 * The shopper came in and tried the pieces: the lines in `bought` were bought (paid in the shop), the rest go back to stock.
 * Nothing bought = the reservation is cancelled. `label` is who recorded it (for the stock history).
 */
export function finishReservation(db: Database, storeId: number, id: number, bought: number[], label: string): "ok" | "not_found" | "closed" {
  return db.transaction(() => {
    const o = getStoreOrder(db, storeId, id);
    if (!o || o.kind !== "reserve") return "not_found";
    if (o.status === "delivered" || o.status === "cancelled") return "closed";
    const items = getOrderItems(db, o.id);
    const keep = items.filter((i) => bought.includes(i.id));
    if (!keep.length) {
      withActor(db, { label }, () => setOrderStatus(db, storeId, o.id, "cancelled", `Reservation #${o.number}: tried, not bought`));
      return "ok";
    }
    const back = items.filter((i) => !bought.includes(i.id));
    withActor(db, { label, reason: `Reservation #${o.number}: tried, not bought` }, () => {
      for (const it of back) {
        if (it.variantId) db.query("UPDATE variants SET stock = stock + ? WHERE id = ?").run(it.qty, it.variantId);
        db.query("DELETE FROM order_items WHERE id = ?").run(it.id);
      }
    });
    const subtotal = keep.reduce((s, i) => s + i.unitPrice * i.qty, 0);
    // a percentage code applies to what was bought, not to everything that was tried
    const discount = o.subtotal > 0 ? Math.min(subtotal, Math.round((o.discount * subtotal) / o.subtotal)) : 0;
    const note = back.length ? `${o.notes ? o.notes + "\n" : ""}Tried, not bought / جرّبها ولم يشترِها: ${back.map((i) => `${i.name}${i.size ? ` (${i.size})` : ""} ×${i.qty}`).join("، ")}` : o.notes;
    const creditOff = Math.min(o.creditDiscount, subtotal - discount);
    db.query("UPDATE orders SET status = 'delivered', subtotal = ?, discount = ?, credit_discount = ?, total = ?, notes = ? WHERE id = ?").run(subtotal, discount, creditOff, subtotal - discount - creditOff, note.slice(0, 1500), o.id);
    earnForOrder(db, storeId, o.id, rulesOf(db, storeId));
    return "ok";
  })();
}
