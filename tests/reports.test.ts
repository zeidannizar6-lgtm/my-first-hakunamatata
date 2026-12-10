// Reports: every figure is checked against hand-worked sample orders.
// "Sales" = what customers paid: products − discounts + delivery, cancelled orders left out.
import { test, expect } from "bun:test";
import type { Database } from "bun:sqlite";
import { makeTestDb, makeStore } from "./helpers";
import { createCategory, createProduct } from "../src/catalog/products";
import { createZone } from "../src/orders/zones";
import { createCode } from "../src/orders/codes";
import { placeOrder } from "../src/orders/checkout";
import { resolvePeriod, localToday, change } from "../src/reports/range";
import { salesTotals, salesSeries, busyHours, byProduct, byCategory, bySize, byColor, byZone, byCode, byStatus, customerList, restockWaiting } from "../src/reports/sales";
import { toCsv } from "../src/reports/csv";

const NOW = new Date("2026-12-08T10:00:00Z"); // 12:00 in the shop

// ---------- periods ----------
test("preset periods, in the shop's own calendar, each with the period to compare against", () => {
  const p = (preset: string) => { const r = resolvePeriod({ preset }, NOW); return [r.range.from, r.range.to, r.prev.from, r.prev.to, r.days]; };
  expect(p("today")).toEqual(["2026-12-08", "2026-12-08", "2026-12-07", "2026-12-07", 1]);
  expect(p("7d")).toEqual(["2026-12-02", "2026-12-08", "2026-11-25", "2026-12-01", 7]);
  expect(p("30d")).toEqual(["2026-11-09", "2026-12-08", "2026-10-10", "2026-11-08", 30]);
  expect(p("this_month")).toEqual(["2026-12-01", "2026-12-08", "2026-11-01", "2026-11-08", 8]);
  expect(p("last_month")).toEqual(["2026-11-01", "2026-11-30", "2026-10-01", "2026-10-31", 30]);
  expect(p("this_year")).toEqual(["2026-01-01", "2026-12-08", "2025-01-01", "2025-12-08", 342]);
});

test("custom dates are put in order, kept up to today, and nonsense falls back to the last 30 days", () => {
  const r = resolvePeriod({ preset: "custom", from: "2026-11-10", to: "2026-11-01" }, NOW);
  expect([r.preset, r.range.from, r.range.to, r.prev.from, r.prev.to]).toEqual(["custom", "2026-11-01", "2026-11-10", "2026-10-22", "2026-10-31"]);
  expect(resolvePeriod({ preset: "custom", from: "2026-12-01", to: "2027-05-01" }, NOW).range.to).toBe("2026-12-08");
  const bad = resolvePeriod({ preset: "custom", from: "1' OR 1=1", to: "soon" }, NOW);
  expect([bad.preset, bad.range.from, bad.range.to]).toEqual(["30d", "2026-11-09", "2026-12-08"]);
  expect(resolvePeriod({}, NOW).preset).toBe("30d");
  expect(resolvePeriod({ preset: "custom", from: "2020-01-01", to: "2026-12-08" }, NOW).days).toBeLessThanOrEqual(731);
});

test("the shop's day starts at its own midnight, not London's", () => {
  expect(localToday(new Date("2026-12-08T21:59:00Z"))).toBe("2026-12-08");
  expect(localToday(new Date("2026-12-08T22:00:00Z"))).toBe("2026-12-09");
});

test("change against the previous period: none, new, or a whole percentage", () => {
  expect(change(0, 0)).toBeNull();
  expect(change(500, 0)).toBe("new");
  expect(change(150, 100)).toBe(50);
  expect(change(50, 100)).toBe(-50);
  expect(change(1, 3)).toBe(-67);
});

// ---------- sample shop ----------
type Shop = { db: Database; id: number; jacket: number; sweater: number; scarf: number; gone: number };
function shop(): Shop {
  const db = makeTestDb();
  const s = makeStore(db, { slug: "alpha", name: "Alpha" });
  const jackets = createCategory(db, s.id, { nameAr: "جاكيتات", nameEn: "Jackets" });
  const knit = createCategory(db, s.id, { nameAr: "تريكو", nameEn: "Knitwear" });
  const mk = (nameEn: string, nameAr: string, cat: number | null, price: number, variants: { size: string; color: string; stock: number }[]) =>
    createProduct(db, s.id, { categoryId: cat, nameAr, nameEn, descAr: "", descEn: "", price, oldPrice: null, saleEndsAt: null, visible: true, variants });
  const jacket = mk("Jacket", "جاكيت", jackets, 10000, [{ size: "M", color: "Black", stock: 9 }, { size: "L", color: "Black", stock: 9 }]);
  const sweater = mk("Sweater", "كنزة", knit, 5000, [{ size: "S", color: "Navy", stock: 9 }, { size: "M", color: "Navy", stock: 9 }]);
  const scarf = mk("Scarf", "شال", null, 2000, [{ size: "", color: "", stock: 9 }]);
  const gone = mk("Old belt", "حزام قديم", jackets, 3000, [{ size: "L", color: "Red", stock: 9 }]);
  return { db, id: s.id, jacket, sweater, scarf, gone };
}
const variant = (sh: Shop, product: number, size: string) =>
  (sh.db.query("SELECT id FROM variants WHERE product_id = ? AND size = ?").get(product, size) as any).id as number;
function order(sh: Shop, o: { at: string; phone: string; zone: number; items: [number, string, number][]; code?: string; status?: string; name?: string }) {
  const r = placeOrder(sh.db, sh.id, { items: o.items.map(([p, size, qty]) => ({ variantId: variant(sh, p, size), qty })), name: o.name ?? "Customer", phone: o.phone, zoneId: o.zone, address: "Street 1", notes: "", payment: "cod", code: o.code });
  if (!r.ok) throw new Error(`order failed: ${r.error}`);
  sh.db.query("UPDATE orders SET created_at = ?, status = ? WHERE id = ?").run(o.at, o.status ?? "new", r.order.id);
  return r.order;
}
const P1 = "0599111111", P2 = "0599222222", P3 = "0599333333", P4 = "0599444444";
function sampleShop() {
  const sh = shop();
  const A = createZone(sh.db, sh.id, { cityAr: "بيت جالا", cityEn: "Beit Jala", fee: 1000 });
  const B = createZone(sh.db, sh.id, { cityAr: "رام الله", cityEn: "Ramallah", fee: 2000 });
  createCode(sh.db, sh.id, { code: "TEN", percent: 10 });
  order(sh, { at: "2026-11-20 08:00:00", phone: P4, zone: A, items: [[sh.scarf, "", 1]], status: "delivered" });                       // older than both periods
  order(sh, { at: "2026-11-28 09:00:00", phone: P2, zone: A, items: [[sh.sweater, "M", 1]], status: "delivered" });                    // previous period: 6,000
  order(sh, { at: "2026-12-02 08:00:00", phone: P1, zone: A, items: [[sh.jacket, "M", 1]], status: "delivered", name: "Rami" });      // Wed 10:00 → 11,000
  order(sh, { at: "2026-12-03 19:30:00", phone: P2, zone: B, items: [[sh.sweater, "S", 2], [sh.scarf, "", 1]], code: "TEN", status: "delivered", name: "Sami" }); // Thu 21:30 → 12,000 − 1,200 + 2,000
  order(sh, { at: "2026-12-05 10:00:00", phone: P3, zone: A, items: [[sh.jacket, "L", 1]], status: "cancelled" });                     // left out: 11,000
  order(sh, { at: "2026-12-08 07:00:00", phone: P4, zone: B, items: [[sh.gone, "L", 1]], name: "Tony" });                             // Tue 09:00 → 5,000
  sh.db.query("DELETE FROM products WHERE id = ?").run(sh.gone);
  return { ...sh, A, B };
}
const WEEK = { from: "2026-12-02", to: "2026-12-08" };
const PREV = { from: "2026-11-25", to: "2026-12-01" };

test("totals for the week add up: products − discounts + delivery = sales", () => {
  const sh = sampleShop();
  const t = salesTotals(sh.db, sh.id, WEEK);
  expect(t).toEqual({
    orders: 3, sales: 28800, products: 25000, discounts: 1200, delivery: 5000, items: 5, avgOrder: 9600,
    cancelled: 1, cancelledSales: 11000, customers: 3, newCustomers: 1, returningCustomers: 2, codeOrders: 1,
  });
  expect(t.products - t.discounts + t.delivery).toBe(t.sales);
  expect(salesTotals(sh.db, sh.id, PREV)).toMatchObject({ orders: 1, sales: 6000, newCustomers: 1 });
});

test("an empty shop gives zeros, never errors or broken numbers", () => {
  const sh = shop();
  const t = salesTotals(sh.db, sh.id, WEEK);
  expect(Object.values(t).every((v) => v === 0)).toBe(true);
  expect(salesSeries(sh.db, sh.id, WEEK).map((d) => d.sales)).toEqual([0, 0, 0, 0, 0, 0, 0]);
  expect([byProduct(sh.db, sh.id, WEEK, "en"), byCategory(sh.db, sh.id, WEEK, "en"), byZone(sh.db, sh.id, WEEK, "en"), byCode(sh.db, sh.id, WEEK), customerList(sh.db, sh.id, {})]).toEqual([[], [], [], [], []]);
  expect(busyHours(sh.db, sh.id, WEEK).flat().every((n) => n === 0)).toBe(true);
});

test("sales per day fill every day of the period and match the total", () => {
  const sh = sampleShop();
  const days = salesSeries(sh.db, sh.id, WEEK);
  expect(days.map((d) => [d.key, d.sales, d.orders])).toEqual([
    ["2026-12-02", 11000, 1], ["2026-12-03", 12800, 1], ["2026-12-04", 0, 0], ["2026-12-05", 0, 0], ["2026-12-06", 0, 0], ["2026-12-07", 0, 0], ["2026-12-08", 5000, 1],
  ]);
  expect(days.reduce((s, d) => s + d.sales, 0)).toBe(salesTotals(sh.db, sh.id, WEEK).sales);
});

test("long periods are grouped by month", () => {
  const sh = sampleShop();
  const months = salesSeries(sh.db, sh.id, { from: "2026-07-01", to: "2026-12-08" });
  expect(months.map((m) => m.key)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
  expect(months.map((m) => m.sales)).toEqual([0, 0, 0, 0, 9000, 28800]);
});

test("busiest days and hours use the shop's clock", () => {
  const sh = sampleShop();
  const g = busyHours(sh.db, sh.id, WEEK); // [day of week, Sunday = 0][hour]
  expect(g[3][10]).toBe(1); // Wednesday 10:00
  expect(g[4][21]).toBe(1); // Thursday 21:30
  expect(g[2][9]).toBe(1); // Tuesday 09:00
  expect(g.flat().reduce((a, b) => a + b, 0)).toBe(3); // the cancelled order isn't counted
});

test("best sellers include deleted products by their saved name, and add up to the products total", () => {
  const sh = sampleShop();
  const rows = byProduct(sh.db, sh.id, WEEK, "en");
  expect(rows.map((r) => [r.name, r.qty, r.sales])).toEqual([["Sweater", 2, 10000], ["Jacket", 1, 10000], ["حزام قديم", 1, 3000], ["Scarf", 1, 2000]]);
  expect(rows.reduce((s, r) => s + r.sales, 0)).toBe(25000);
});

test("sales by category, sizes in size order, colours by amount", () => {
  const sh = sampleShop();
  expect(byCategory(sh.db, sh.id, WEEK, "en").map((r) => [r.name, r.qty, r.sales])).toEqual([["Knitwear", 2, 10000], ["Jackets", 1, 10000], ["", 2, 5000]]);
  expect(bySize(sh.db, sh.id, WEEK).map((r) => [r.size, r.qty])).toEqual([["S", 2], ["M", 1], ["L", 1], ["", 1]]);
  expect(byColor(sh.db, sh.id, WEEK, "en").map((r) => [r.color, r.qty])).toEqual([["Navy", 2], ["Black", 1], ["Red", 1], ["", 1]]);
  expect(byColor(sh.db, sh.id, WEEK, "ar").map((r) => r.color)).toEqual(["كحلي", "أسود", "أحمر", ""]);
});

test("delivery areas, discount codes and order statuses", () => {
  const sh = sampleShop();
  expect(byZone(sh.db, sh.id, WEEK, "en").map((r) => [r.zone, r.orders, r.sales])).toEqual([["Ramallah", 2, 17800], ["Beit Jala", 1, 11000]]);
  expect(byCode(sh.db, sh.id, WEEK)).toEqual([{ code: "TEN", orders: 1, discount: 1200, sales: 12800 }]);
  expect(byStatus(sh.db, sh.id, WEEK)).toEqual({ new: 1, confirmed: 0, out_for_delivery: 0, delivered: 2, cancelled: 1 });
});

test("customers are grouped by phone with their spending; cancelled-only shoppers aren't listed", () => {
  const sh = sampleShop();
  const rows = customerList(sh.db, sh.id, {});
  expect(rows.map((r) => [r.phone, r.name, r.orders, r.spent])).toEqual([["970599222222", "Sami", 2, 18800], ["970599111111", "Rami", 1, 11000], ["970599444444", "Tony", 2, 8000]]);
  expect(rows[0]).toMatchObject({ first: "2026-11-28", last: "2026-12-03" });
  expect(customerList(sh.db, sh.id, { sort: "recent" })[0].name).toBe("Tony");
  expect(customerList(sh.db, sh.id, { q: "rami" }).map((r) => r.name)).toEqual(["Rami"]);
  expect(customerList(sh.db, sh.id, { q: "4444" }).map((r) => r.name)).toEqual(["Tony"]);
});

test("waiting-for-restock requests are counted per product, size and colour", () => {
  const sh = sampleShop();
  const add = (p: number, size: string, color: string, phone: string) => sh.db.query("INSERT INTO restock_requests (store_id, product_id, size, color, phone) VALUES (?, ?, ?, ?, ?)").run(sh.id, p, size, color, phone);
  add(sh.jacket, "XL", "Black", "970590000001"); add(sh.jacket, "XL", "Black", "970590000002"); add(sh.sweater, "L", "Navy", "970590000003");
  expect(restockWaiting(sh.db, sh.id, "en").map((r) => [r.name, r.size, r.color, r.waiting])).toEqual([["Jacket", "XL", "Black", 2], ["Sweater", "L", "Navy", 1]]);
});

// ---------- spreadsheet export ----------
test("spreadsheet files open in Excel with Arabic intact and can't run formulas", () => {
  const csv = toCsv([["Name", "Phone", "Note", "Total"], ["سامي", "+970599222222", "=HYPERLINK(\"x\")", -5], ["@cmd", "-2+3", "a,b\nc", 12.5]]);
  expect(csv.startsWith("﻿")).toBe(true);
  const lines = csv.slice(1).split("\r\n");
  expect(lines[0]).toBe("Name,Phone,Note,Total");
  expect(lines[1]).toBe(`سامي,'+970599222222,"'=HYPERLINK(""x"")",-5`);
  expect(lines[2]).toBe(`'@cmd,'-2+3,"a,b\nc",12.5`);
});
