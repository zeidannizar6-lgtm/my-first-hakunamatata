import { COUNTS } from "../orders/sale";
// Sales reports. One definition everywhere (dashboard, reports, AI connection):
//   sales = what customers paid = products − discounts + delivery, cancelled orders left out.
// Product, section, size and colour figures come from order lines, so they add up to "products"
// (before discounts, without delivery).
import type { Database } from "bun:sqlite";
import type { Locale } from "../types";
import type { OrderStatus } from "../orders/checkout";
import { colorLabel } from "../catalog/colors";
import { sortSizes } from "../catalog/products";
import { LOCAL_OFFSET, daysBetween, eachDay, type Range } from "./range";

const IN_RANGE = `o.store_id = ? AND date(o.created_at, '${LOCAL_OFFSET}') BETWEEN ? AND ?`;
const KEPT = `${IN_RANGE} AND ${COUNTS('o')}`;
const args = (storeId: number, r: Range) => [storeId, r.from, r.to];
const localName = (l: Locale, en: string | null, ar: string | null, fallback = "") => (l === "en" ? en || ar : ar || en) || fallback;

export type Totals = {
  orders: number; sales: number; products: number; discounts: number; delivery: number; items: number; avgOrder: number;
  cancelled: number; cancelledSales: number; customers: number; newCustomers: number; returningCustomers: number; codeOrders: number;
};

export function salesTotals(db: Database, storeId: number, r: Range): Totals {
  const t = db.query(`SELECT COUNT(*) orders, COALESCE(SUM(total),0) sales, COALESCE(SUM(subtotal),0) products, COALESCE(SUM(discount),0) discounts,
      COALESCE(SUM(delivery_fee),0) delivery, COALESCE(SUM(code != ''),0) codeOrders, COUNT(DISTINCT NULLIF(phone, '')) customers FROM orders o WHERE ${KEPT}`).get(...args(storeId, r)) as any;
  const items = (db.query(`SELECT COALESCE(SUM(i.qty),0) n FROM order_items i JOIN orders o ON o.id = i.order_id WHERE ${KEPT}`).get(...args(storeId, r)) as any).n;
  const c = db.query(`SELECT COUNT(*) n, COALESCE(SUM(total),0) s FROM orders o WHERE ${IN_RANGE} AND o.status = 'cancelled' AND o.pay_state != 'failed' AND o.kind != 'reserve'`).get(...args(storeId, r)) as any;
  // a new customer's first (kept) order ever falls inside the period
  const fresh = (db.query(`SELECT COUNT(*) n FROM (SELECT MIN(date(created_at, '${LOCAL_OFFSET}')) first FROM orders WHERE store_id = ? AND ${COUNTS('orders')} AND phone != '' GROUP BY phone) WHERE first BETWEEN ? AND ?`)
    .get(...args(storeId, r)) as any).n;
  return {
    orders: t.orders, sales: t.sales, products: t.products, discounts: t.discounts, delivery: t.delivery, items,
    avgOrder: t.orders ? Math.round(t.sales / t.orders) : 0,
    cancelled: c.n, cancelledSales: c.s, customers: t.customers, newCustomers: fresh, returningCustomers: t.customers - fresh, codeOrders: t.codeOrders,
  };
}

/** Sales per day, or per month for periods longer than three months. Every bucket is present. */
export function salesSeries(db: Database, storeId: number, r: Range): { key: string; sales: number; orders: number }[] {
  const monthly = daysBetween(r) > 92;
  const fmt = monthly ? "%Y-%m" : "%Y-%m-%d";
  const rows = db.query(`SELECT strftime('${fmt}', o.created_at, '${LOCAL_OFFSET}') k, SUM(total) sales, COUNT(*) orders FROM orders o WHERE ${KEPT} GROUP BY k`).all(...args(storeId, r)) as any[];
  const got = new Map(rows.map((x) => [x.k as string, x]));
  const keys = monthly ? [...new Set(eachDay(r).map((d) => d.slice(0, 7)))] : eachDay(r);
  return keys.map((k) => ({ key: k, sales: got.get(k)?.sales ?? 0, orders: got.get(k)?.orders ?? 0 }));
}

/** Orders per weekday (Sunday = 0) and hour of the shop's clock. */
export function busyHours(db: Database, storeId: number, r: Range): number[][] {
  const g = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
  const rows = db.query(`SELECT CAST(strftime('%w', o.created_at, '${LOCAL_OFFSET}') AS INTEGER) d, CAST(strftime('%H', o.created_at, '${LOCAL_OFFSET}') AS INTEGER) h, COUNT(*) n
    FROM orders o WHERE ${KEPT} GROUP BY d, h`).all(...args(storeId, r)) as any[];
  for (const x of rows) g[x.d][x.h] = x.n;
  return g;
}

const bySales = <T extends { sales: number; qty: number; name: string }>(a: T, b: T) => b.sales - a.sales || b.qty - a.qty || a.name.localeCompare(b.name);

export function byProduct(db: Database, storeId: number, r: Range, l: Locale, limit = 50): { id: number | null; name: string; qty: number; sales: number; image: string | null }[] {
  const rows = db.query(`SELECT i.product_id id, MAX(i.name) saved, p.name_en, p.name_ar, SUM(i.qty) qty, SUM(i.qty * i.unit_price) sales,
      (SELECT path_base FROM images WHERE product_id = p.id ORDER BY sort, id LIMIT 1) image
    FROM order_items i JOIN orders o ON o.id = i.order_id LEFT JOIN products p ON p.id = i.product_id AND p.store_id = o.store_id
    WHERE ${KEPT} GROUP BY i.product_id, CASE WHEN p.id IS NULL THEN i.name END`).all(...args(storeId, r)) as any[];
  return rows.map((x) => ({ id: x.name_en == null && x.name_ar == null ? null : x.id, name: x.name_en == null && x.name_ar == null ? x.saved : localName(l, x.name_en, x.name_ar, x.saved), qty: x.qty, sales: x.sales, image: x.image ?? null }))
    .sort(bySales).slice(0, limit);
}

/** Sales per section. Products with no section, or deleted since, are grouped under "" (shown as "No section"). */
export function byCategory(db: Database, storeId: number, r: Range, l: Locale): { name: string; qty: number; sales: number }[] {
  const rows = db.query(`SELECT c.id cid, c.name_en, c.name_ar, SUM(i.qty) qty, SUM(i.qty * i.unit_price) sales
    FROM order_items i JOIN orders o ON o.id = i.order_id LEFT JOIN products p ON p.id = i.product_id AND p.store_id = o.store_id LEFT JOIN categories c ON c.id = p.category_id
    WHERE ${KEPT} GROUP BY c.id`).all(...args(storeId, r)) as any[];
  const named = rows.filter((x) => x.cid != null).map((x) => ({ name: localName(l, x.name_en, x.name_ar), qty: x.qty, sales: x.sales })).sort(bySales);
  const none = rows.find((x) => x.cid == null);
  return none ? [...named, { name: "", qty: none.qty, sales: none.sales }] : named;
}

/** Pieces sold per size, in size order; "" (no size) last. */
export function bySize(db: Database, storeId: number, r: Range): { size: string; qty: number }[] {
  const rows = db.query(`SELECT i.size, SUM(i.qty) qty FROM order_items i JOIN orders o ON o.id = i.order_id WHERE ${KEPT} GROUP BY i.size`).all(...args(storeId, r)) as any[];
  const qty = new Map(rows.map((x) => [x.size as string, x.qty as number]));
  return [...sortSizes(rows.map((x) => x.size).filter(Boolean)), ...(qty.has("") ? [""] : [])].map((size) => ({ size, qty: qty.get(size)! }));
}

/** Pieces sold per colour, most first; "" (no colour) last. */
export function byColor(db: Database, storeId: number, r: Range, l: Locale): { color: string; qty: number }[] {
  const rows = db.query(`SELECT i.color, SUM(i.qty) qty FROM order_items i JOIN orders o ON o.id = i.order_id WHERE ${KEPT} GROUP BY i.color`).all(...args(storeId, r)) as any[];
  const named = rows.filter((x) => x.color).sort((a, b) => b.qty - a.qty || String(a.color).localeCompare(b.color));
  const none = rows.find((x) => !x.color);
  return [...named.map((x) => ({ color: colorLabel(x.color, l), qty: x.qty })), ...(none ? [{ color: "", qty: none.qty }] : [])];
}

export function byZone(db: Database, storeId: number, r: Range, l: Locale): { zone: string; orders: number; sales: number }[] {
  const rows = db.query(`SELECT o.zone_id, MAX(o.zone_name) saved, z.city_en, z.city_ar, COUNT(*) orders, SUM(o.total) sales
    FROM orders o LEFT JOIN delivery_zones z ON z.id = o.zone_id AND z.store_id = o.store_id WHERE ${KEPT} GROUP BY o.zone_id ORDER BY sales DESC, orders DESC`).all(...args(storeId, r)) as any[];
  return rows.map((x) => ({ zone: localName(l, x.city_en, x.city_ar, x.saved), orders: x.orders, sales: x.sales }));
}

export function byCode(db: Database, storeId: number, r: Range): { code: string; orders: number; discount: number; sales: number }[] {
  return db.query(`SELECT o.code, COUNT(*) orders, SUM(o.discount) discount, SUM(o.total) sales FROM orders o WHERE ${KEPT} AND o.code != '' GROUP BY o.code ORDER BY orders DESC, sales DESC`)
    .all(...args(storeId, r)) as any[];
}

/** Where the orders placed in the period stand now. */
export function byStatus(db: Database, storeId: number, r: Range): Record<OrderStatus, number> {
  const out: Record<OrderStatus, number> = { new: 0, confirmed: 0, out_for_delivery: 0, delivered: 0, cancelled: 0 };
  for (const x of db.query(`SELECT status, COUNT(*) n FROM orders o WHERE ${IN_RANGE} GROUP BY status`).all(...args(storeId, r)) as any[]) out[x.status as OrderStatus] = x.n;
  return out;
}

export type Customer = { phone: string; name: string; orders: number; spent: number; first: string; last: string; zone: string };

/** Everyone who placed a (not cancelled) order, grouped by phone number. */
export function customerList(db: Database, storeId: number, opts: { q?: string; sort?: "spent" | "recent" | "orders"; limit?: number }): Customer[] {
  const rows = db.query(`SELECT phone, COUNT(*) orders, SUM(total) spent, MIN(date(created_at, '${LOCAL_OFFSET}')) first, MAX(date(created_at, '${LOCAL_OFFSET}')) last,
      (SELECT customer_name FROM orders x WHERE x.store_id = o.store_id AND x.phone = o.phone AND ${COUNTS('x')} AND x.payment != 'store' ORDER BY x.created_at DESC, x.id DESC LIMIT 1) name,
      (SELECT zone_name FROM orders x WHERE x.store_id = o.store_id AND x.phone = o.phone AND ${COUNTS('x')} ORDER BY x.created_at DESC, x.id DESC LIMIT 1) zone
    FROM orders o WHERE store_id = ? AND ${COUNTS('o')} AND phone != '' GROUP BY phone`).all(storeId) as Customer[];
  const q = (opts.q ?? "").trim().toLowerCase();
  const digits = q.replace(/\D/g, "").replace(/^0+/, "");
  const hits = q ? rows.filter((c) => c.name.toLowerCase().includes(q) || (digits.length >= 3 && c.phone.includes(digits))) : rows;
  const sort = opts.sort === "recent" ? (a: Customer, b: Customer) => b.last.localeCompare(a.last) || b.spent - a.spent
    : opts.sort === "orders" ? (a: Customer, b: Customer) => b.orders - a.orders || b.spent - a.spent
    : (a: Customer, b: Customer) => b.spent - a.spent || b.orders - a.orders;
  return hits.sort(sort).slice(0, opts.limit ?? 1000);
}

/** Shoppers waiting for something to come back in stock. */
export function restockWaiting(db: Database, storeId: number, l: Locale): { productId: number; name: string; size: string; color: string; waiting: number }[] {
  const rows = db.query(`SELECT r.product_id, p.name_en, p.name_ar, r.size, r.color, COUNT(*) waiting FROM restock_requests r JOIN products p ON p.id = r.product_id
    WHERE r.store_id = ? GROUP BY r.product_id, r.size, r.color ORDER BY waiting DESC, p.id`).all(storeId) as any[];
  return rows.map((x) => ({ productId: x.product_id, name: localName(l, x.name_en, x.name_ar), size: x.size, color: x.color ? colorLabel(x.color, l) : "", waiting: x.waiting }));
}
