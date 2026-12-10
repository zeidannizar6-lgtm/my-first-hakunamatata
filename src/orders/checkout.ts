import { cleanCode, giftByCode, spendGift, usable, type GiftCard } from "./giftcards";
import { creditBalance, creditOffer, spendCredits, earnForOrder } from "./credits";
import { cleanRules } from "../stores/rules";
import { isoToLocalInput, localInputToIso } from "../catalog/time";
import { withActor, lastLogId } from "../catalog/stock-log";
import { findValidCode, discountFor, normalizeCode } from "./codes";
import { colorLabel } from "../catalog/colors";
import type { Database } from "bun:sqlite";
import { createHmac, timingSafeEqual } from "node:crypto";
import { effectivePrice, formatMoney } from "../catalog/pricing";
import { getZone, zoneName } from "./zones";
import { normalizePhone } from "./whatsapp";
import { t } from "../i18n/index";
import type { Locale } from "../types";

export type OrderStatus = "new" | "confirmed" | "out_for_delivery" | "delivered" | "cancelled";
export const ORDER_STATUSES: OrderStatus[] = ["new", "confirmed", "out_for_delivery", "delivered", "cancelled"];

export type Order = {
  id: number; storeId: number; number: number; customerName: string; phone: string;
  zoneId: number | null; zoneName: string; address: string; notes: string; payment: string;
  status: OrderStatus; subtotal: number; deliveryFee: number; total: number; createdAt: string;
  discount: number; code: string;
  /** "delivery", or "reserve" (try in the shop before buying). */
  kind: "delivery" | "reserve";
  /** Card payments: "pending" until the bank answers, then "paid_demo" (demo bank) or "failed". "" = not a card order. */
  payState: string;
  /** Reservations: held until this moment (ISO UTC). */
  holdUntil: string | null;
  creditsUsed: number; creditDiscount: number;
  /** Paid from a gift card. */
  giftAmount: number;
};
export type OrderItem = { id: number; orderId: number; productId: number | null; variantId: number | null; name: string; size: string; color: string; unitPrice: number; qty: number };

export type PlaceOrderInput = {
  items: { variantId: number; qty: number }[];
  name: string; phone: string; zoneId: number | null; address: string; notes: string;
  /** "cod" always works here; "card" and "reserve" only when the shop turned them on. */
  payment: "cod" | "card" | "reserve";
  /** Reservations: how many days to hold the pieces (one of the shop's choices). */
  holdDays?: number;
  /** Optional discount code typed at checkout. */
  code?: string;
  /** Use the phone's credits (whole steps, as far as they go). */
  useCredits?: boolean;
  /** A gift card code: pays as much of the total (delivery included) as its balance allows. */
  giftCode?: string;
};
export type PlaceOrderError = "empty" | "invalid_phone" | "invalid_zone" | "out_of_stock" | "invalid_item" | "missing" | "bad_code"
  | "payment" | "hold_days" | "too_many" | "has_open" | "bad_gift";
export type PlaceOrderResult = { ok: true; order: Order } | { ok: false; error: PlaceOrderError; variantId?: number };

const MAX_QTY = 20;

export function rowToOrder(r: any): Order {
  return {
    id: r.id, storeId: r.store_id, number: r.number, customerName: r.customer_name, phone: r.phone,
    zoneId: r.zone_id, zoneName: r.zone_name, address: r.address, notes: r.notes, payment: r.payment,
    status: r.status, subtotal: r.subtotal, deliveryFee: r.delivery_fee, total: r.total, createdAt: r.created_at,
    discount: r.discount ?? 0, code: r.code ?? "",
    kind: r.kind === "reserve" ? "reserve" : "delivery", payState: r.pay_state ?? "", holdUntil: r.hold_until ?? null,
    creditsUsed: r.credits_used ?? 0, creditDiscount: r.credit_discount ?? 0, giftAmount: r.gift_amount ?? 0,
  };
}

export function rowToItem(r: any): OrderItem {
  return { id: r.id, orderId: r.order_id, productId: r.product_id, variantId: r.variant_id, name: r.name, size: r.size, color: r.color, unitPrice: r.unit_price, qty: r.qty };
}

/** Merges duplicate lines and rejects anything that isn't a positive whole quantity. */
export function cleanItems(items: unknown): { variantId: number; qty: number }[] | null {
  if (!Array.isArray(items)) return null;
  const map = new Map<number, number>();
  for (const it of items) {
    const v = Number((it as any)?.variantId), q = Number((it as any)?.qty);
    if (!Number.isInteger(v) || v <= 0 || !Number.isInteger(q) || q <= 0 || q > MAX_QTY) return null;
    map.set(v, (map.get(v) ?? 0) + q);
  }
  return [...map].map(([variantId, qty]) => ({ variantId, qty }));
}

type VariantRow = { vid: number; pid: number; stock: number; size: string; color: string; name_ar: string; name_en: string; price: number; old_price: number | null; sale_ends_at: string | null };

export function loadStoreVariant(db: Database, storeId: number, variantId: number): VariantRow | null {
  return db.query(
    `SELECT v.id vid, p.id pid, v.stock, v.size, v.color, p.name_ar, p.name_en, p.price, p.old_price, p.sale_ends_at
     FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id = ? AND p.store_id = ? AND p.visible = 1`,
  ).get(variantId, storeId) as VariantRow | null;
}

export function placeOrder(db: Database, storeId: number, input: PlaceOrderInput): PlaceOrderResult {
  if (!input.items?.length) return { ok: false, error: "empty" };
  const items = cleanItems(input.items);
  if (!items) return { ok: false, error: "invalid_item" };
  const rules = cleanRules(JSON.parse((db.query("SELECT settings_json s FROM stores WHERE id = ?").get(storeId) as any)?.s || "{}"));
  const payment = input.payment ?? "cod";
  if (payment === "card" && !rules.cardDemo) return { ok: false, error: "payment" };
  const reserve = payment === "reserve";
  if (reserve && !(rules.reserveOn && rules.reserveDays?.length)) return { ok: false, error: "payment" };
  if (!["cod", "card", "reserve"].includes(payment)) return { ok: false, error: "payment" };
  const name = String(input.name ?? "").trim().slice(0, 80);
  const address = reserve ? "" : String(input.address ?? "").trim().slice(0, 300);
  if (!name || (!reserve && !address)) return { ok: false, error: "missing" };
  const phone = normalizePhone(input.phone);
  if (!phone) return { ok: false, error: "invalid_phone" };
  const zone = reserve ? null : getZone(db, storeId, Number(input.zoneId));
  if (!reserve && !zone) return { ok: false, error: "invalid_zone" };
  // gift card: checked now, spent inside the transaction (reservations are paid in the shop, so no card there)
  let gift: GiftCard | null = null;
  if (input.giftCode && String(input.giftCode).trim() && !reserve) {
    const code = cleanCode(input.giftCode);
    gift = rules.giftCardsOn && code ? giftByCode(db, storeId, code) : null;
    if (!usable(gift)) return { ok: false, error: "bad_gift" };
  }
  let holdUntil: string | null = null;
  if (reserve) {
    const days = Number(input.holdDays);
    if (!rules.reserveDays!.includes(days)) return { ok: false, error: "hold_days" };
    if (items.reduce((n, it) => n + it.qty, 0) > (rules.reserveMaxPieces ?? 3)) return { ok: false, error: "too_many" };
    if (db.query("SELECT 1 FROM orders WHERE store_id = ? AND phone = ? AND kind = 'reserve' AND status NOT IN ('delivered', 'cancelled')").get(storeId, phone)) return { ok: false, error: "has_open" };
    holdUntil = holdEnd(days);
  }
  const typed = normalizeCode(input.code ?? "");

  const tx = db.transaction((): PlaceOrderResult => {
    const lines: { row: VariantRow; qty: number; unit: number }[] = [];
    for (const it of items) {
      const row = loadStoreVariant(db, storeId, it.variantId);
      if (!row) return { ok: false, error: "invalid_item", variantId: it.variantId };
      if (row.stock < it.qty) return { ok: false, error: "out_of_stock", variantId: it.variantId };
      lines.push({ row, qty: it.qty, unit: effectivePrice({ price: row.price, oldPrice: row.old_price, saleEndsAt: row.sale_ends_at }) });
    }
    const mark = lastLogId(db);
    withActor(db, { label: `Shopper: ${name}`, reason: reserve ? "Reserved to try" : "Online order" }, () => {
      for (const ln of lines) {
        const res = db.query("UPDATE variants SET stock = stock - ? WHERE id = ? AND stock >= ?").run(ln.qty, ln.row.vid, ln.qty);
        if (res.changes !== 1) throw new OutOfStock(ln.row.vid);
      }
    });
    const subtotal = lines.reduce((s, l) => s + l.unit * l.qty, 0);
    const code = typed ? findValidCode(db, storeId, typed) : null;
    if (typed && !code) throw new BadCode();
    const discount = discountFor(subtotal, code);
    if (code) db.query("UPDATE discount_codes SET uses = uses + 1 WHERE id = ?").run(code.id);
    const number = ((db.query("SELECT MAX(number) n FROM orders WHERE store_id = ?").get(storeId) as any).n ?? 1000) + 1;
    const fee = zone?.fee ?? 0;
    const offer = input.useCredits && !reserve ? creditOffer(rules, creditBalance(db, storeId, phone), subtotal - discount) : { credits: 0, value: 0 };
    const row = db.query(
      `INSERT INTO orders (store_id, number, customer_name, phone, zone_id, zone_name, address, notes, payment, status, subtotal, delivery_fee, total, discount, code, kind, pay_state, hold_until, credits_used, credit_discount)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
    ).get(storeId, number, name, phone, zone?.id ?? null, zone ? zoneName(zone, "ar") : "", address, String(input.notes ?? "").trim().slice(0, 500), payment,
      subtotal, fee, subtotal - discount - offer.value + fee, discount, code?.code ?? "", reserve ? "reserve" : "delivery", payment === "card" ? "pending" : "", holdUntil, offer.credits, offer.value);
    let order = rowToOrder(row);
    spendCredits(db, storeId, phone, order.id, offer.credits);
    if (gift) {
      const took = spendGift(db, storeId, gift.id, order.id, order.total);
      // fully paid by the gift card: nothing left for the bank
      const free = order.total - took === 0;
      order = rowToOrder(db.query(`UPDATE orders SET gift_amount = ?, total = total - ?${free && payment === "card" ? ", pay_state = ''" : ""} WHERE id = ? RETURNING *`).get(took, took, order.id));
    }
    db.query("UPDATE stock_log SET reason = ? WHERE id > ? AND store_id = ?").run(`Order #${number}`, mark, storeId);
    const ins = db.query("INSERT INTO order_items (order_id, product_id, variant_id, name, size, color, unit_price, qty) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    for (const ln of lines) ins.run(order.id, ln.row.pid, ln.row.vid, ln.row.name_ar || ln.row.name_en, ln.row.size, ln.row.color, ln.unit, ln.qty);
    return { ok: true, order };
  });

  try {
    return tx();
  } catch (e) {
    if (e instanceof OutOfStock) return { ok: false, error: "out_of_stock", variantId: e.variantId };
    if (e instanceof BadCode) return { ok: false, error: "bad_code" };
    throw e;
  }
}

/** A reservation holds until closing time (23:59 shop time) on the last day. */
export function holdEnd(days: number, now = Date.now()): string {
  const d = new Date(now + days * 86400000);
  const local = isoToLocalInput(d.toISOString()).slice(0, 10);
  return localInputToIso(`${local}T23:59`)!;
}

class BadCode extends Error { constructor() { super("bad_code"); } }

class OutOfStock extends Error {
  constructor(public variantId: number) { super("out_of_stock"); }
}

export function getOrderItems(db: Database, orderId: number): OrderItem[] {
  return (db.query("SELECT * FROM order_items WHERE order_id = ? ORDER BY id").all(orderId) as any[]).map(rowToItem);
}

export function getOrderByNumber(db: Database, storeId: number, number: number): Order | null {
  const r = db.query("SELECT * FROM orders WHERE store_id = ? AND number = ?").get(storeId, number);
  return r ? rowToOrder(r) : null;
}

function secret(): string {
  return process.env.APP_SECRET ?? "dev-secret-change-me";
}

export function orderToken(orderId: number): string {
  return createHmac("sha256", secret()).update(`order:${orderId}`).digest("base64url").slice(0, 22);
}

export function checkOrderToken(orderId: number, token: string): boolean {
  const want = orderToken(orderId);
  return token.length === want.length && timingSafeEqual(Buffer.from(token), Buffer.from(want));
}

export function orderWhatsAppText(order: Order, items: OrderItem[], l: Locale): string {
  const lines = items.map((i) => `• ${i.name}${i.size || i.color ? ` (${[i.size, colorLabel(i.color, l)].filter(Boolean).join(" / ")})` : ""} ×${i.qty} — ${formatMoney(i.unitPrice * i.qty, l)}`);
  return [
    t(l, order.kind === "reserve" ? "reserve.wa_header" : "order.wa_header", { number: order.number }),
    ...lines,
    ...(order.kind === "reserve" ? [] : [`${t(l, "checkout.delivery")}: ${order.zoneName} — ${formatMoney(order.deliveryFee, l)}`]),
    `${t(l, "checkout.total")}: ${formatMoney(order.total, l)}`,
    `${order.customerName} — +${order.phone}`,
    ...(order.address ? [order.address] : []),
  ].join("\n");
}

export type StoreSaleResult = { ok: true; order: Order } | { ok: false; error: "empty" | "invalid_item" | "out_of_stock"; variantId?: number; left?: number };

/**
 * A sale at the shop counter: the stock comes off now, and it's recorded as a delivered order paid in the store.
 * Hidden pieces can be sold too (they may be in the shop but not online). `discount` is in agorot.
 */
export function recordStoreSale(db: Database, storeId: number, input: { items: { variantId: number; qty: number }[]; discount?: number; note?: string; seller: string; phone?: string }): StoreSaleResult {
  const phone = input.phone ? normalizePhone(input.phone) ?? "" : "";
  const items = cleanItems(input.items);
  if (!items?.length) return { ok: false, error: input.items.length ? "invalid_item" : "empty" };
  try {
    return db.transaction((): StoreSaleResult => {
      const lines = items.map((it) => {
        const row = db.query(`SELECT v.id vid, p.id pid, v.stock, v.size, v.color, p.name_ar, p.name_en, p.price, p.old_price, p.sale_ends_at
          FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id = ? AND p.store_id = ?`).get(it.variantId, storeId) as VariantRow | null;
        if (!row) throw new SaleError({ ok: false, error: "invalid_item", variantId: it.variantId });
        if (row.stock < it.qty) throw new SaleError({ ok: false, error: "out_of_stock", variantId: it.variantId, left: row.stock });
        return { row, qty: it.qty, unit: effectivePrice({ price: row.price, oldPrice: row.old_price, saleEndsAt: row.sale_ends_at }) };
      });
      const subtotal = lines.reduce((s, l) => s + l.unit * l.qty, 0);
      const discount = Math.min(subtotal, Math.max(0, Math.round(input.discount ?? 0)));
      const number = ((db.query("SELECT MAX(number) n FROM orders WHERE store_id = ?").get(storeId) as any).n ?? 1000) + 1;
      withActor(db, { label: input.seller, reason: `In-store sale #${number}` }, () => {
        for (const ln of lines) db.query("UPDATE variants SET stock = stock - ? WHERE id = ?").run(ln.qty, ln.row.vid);
      });
      const row = db.query(
        `INSERT INTO orders (store_id, number, customer_name, phone, zone_id, zone_name, address, notes, payment, status, subtotal, delivery_fee, total, discount, code)
         VALUES (?, ?, ?, ?, NULL, 'In store', '', ?, 'store', 'delivered', ?, 0, ?, ?, '') RETURNING *`,
      ).get(storeId, number, `In-store sale (${input.seller})`, phone, String(input.note ?? "").trim().slice(0, 500), subtotal, subtotal - discount, discount);
      const order = rowToOrder(row);
      const ins = db.query("INSERT INTO order_items (order_id, product_id, variant_id, name, size, color, unit_price, qty) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
      for (const ln of lines) ins.run(order.id, ln.row.pid, ln.row.vid, ln.row.name_ar || ln.row.name_en, ln.row.size, ln.row.color, ln.unit, ln.qty);
      if (phone) earnForOrder(db, storeId, order.id, cleanRules(JSON.parse((db.query("SELECT settings_json s FROM stores WHERE id = ?").get(storeId) as any)?.s || "{}")));
      return { ok: true, order };
    })();
  } catch (e) {
    if (e instanceof SaleError) return e.result;
    throw e;
  }
}
class SaleError extends Error { constructor(public result: StoreSaleResult) { super("sale"); } }
