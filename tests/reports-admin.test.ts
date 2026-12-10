// The Reports and Customers screens, the spreadsheet downloads, and agreement with the dashboard and AI connection.
import { test, expect, beforeEach } from "bun:test";
import type { Database } from "bun:sqlite";
import { makeTestDb, makeStore, request, type App } from "./helpers";
import { createApp } from "../src/server";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { resetLoginLimits } from "../src/auth/ratelimit";
import { createCategory, createProduct } from "../src/catalog/products";
import { createZone } from "../src/orders/zones";
import { placeOrder } from "../src/orders/checkout";
import { TOOLS } from "../src/mcp/tools";
import { resolvePeriod } from "../src/reports/range";
import { salesTotals } from "../src/reports/sales";
import { money } from "../src/reports/format";
import { resolveStore } from "../src/stores/resolve";

beforeEach(() => resetLoginLimits());
type Who = { cookie: string };
type Env = { db: Database; app: App; id: number; owner: Who; staff: Who; zone: number; variant: number };
const login = (db: Database, uid: number): Who => ({ cookie: sessionCookie(createSession(db, uid).id).split(";")[0] });

async function setup(): Promise<Env> {
  const db = makeTestDb();
  const s = makeStore(db, { slug: "alpha", name: "Alpha" });
  const cat = createCategory(db, s.id, { nameAr: "جاكيتات", nameEn: "Jackets" });
  const p = createProduct(db, s.id, { categoryId: cat, nameAr: "جاكيت", nameEn: "Jacket", descAr: "", descEn: "", price: 10000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "Black", stock: 50 }] });
  const variant = (db.query("SELECT id FROM variants WHERE product_id = ?").get(p) as any).id;
  const zone = createZone(db, s.id, { cityAr: "بيت جالا", cityEn: "Beit Jala", fee: 1000 });
  const o = await createUser(db, { storeId: s.id, email: "o@alpha.ps", password: "correct-horse", role: "owner" });
  const st = await createUser(db, { storeId: s.id, email: "s@alpha.ps", password: "staff-pass-1", role: "owner", access: "staff" });
  return { db, app: createApp(db), id: s.id, owner: login(db, o), staff: login(db, st), zone, variant };
}
function order(env: Env, at: string | null, phone: string, name: string, status = "new") {
  const r = placeOrder(env.db, env.id, { items: [{ variantId: env.variant, qty: 1 }], name, phone, zoneId: env.zone, address: "Street 1", notes: "", payment: "cod" });
  if (!r.ok) throw new Error(r.error);
  if (at) env.db.query("UPDATE orders SET created_at = ? WHERE id = ?").run(at, r.order.id);
  env.db.query("UPDATE orders SET status = ? WHERE id = ?").run(status, r.order.id);
}
const get = (env: Env, who: Who, path: string) => request(env.app, path, { headers: { cookie: who.cookie } }, "alpha.localhost");

test("the owner sees reports for a chosen period, with figures that add up", async () => {
  const env = await setup();
  order(env, "2026-11-03 09:00:00", "0599111111", "Rami", "delivered");
  order(env, "2026-11-04 18:00:00", "0599222222", "Sami <script>", "delivered");
  order(env, "2026-11-05 10:00:00", "0599333333", "Tony", "cancelled");
  const res = await get(env, env.owner, "/admin/reports?preset=custom&from=2026-11-01&to=2026-11-30&lang=en");
  expect(res.status).toBe(200);
  const html = await res.text();
  expect(html).toContain("1 Nov – 30 Nov 2026");
  expect(html).toContain(money(22000)); // two kept orders of 110 each
  expect(html).toContain(money(20000)); // products
  expect(html).toContain(money(2000)); // delivery
  expect(html).toContain("Jacket");
  expect(html).not.toContain("Sami <script>");
  for (const id of ['id="r-sales"', 'id="r-products"', 'id="r-customers"', 'id="r-visitors"', "data-heat", "data-roving"]) expect(html).toContain(id);
});

test("reports work for an empty shop and in Arabic", async () => {
  const env = await setup();
  const res = await get(env, env.owner, "/admin/reports?lang=ar");
  expect(res.status).toBe(200);
  const html = await res.text();
  expect(html).toContain('dir="rtl"');
  expect(html).toContain("لا توجد طلبات في هذه الفترة بعد");
  expect((await get(env, env.owner, "/admin/customers?lang=ar")).status).toBe(200);
});

test("staff can't open reports, customers or the downloads", async () => {
  const env = await setup();
  for (const path of ["/admin/reports", "/admin/customers", "/admin/reports/orders.csv", "/admin/reports/products.csv", "/admin/reports/customers.csv"]) {
    const res = await get(env, env.staff, path);
    expect([302, 303]).toContain(res.status);
    expect(res.headers.get("location")).toBe("/admin/products");
  }
});

test("orders download: Excel-ready, every order in the period including cancelled ones", async () => {
  const env = await setup();
  order(env, "2026-11-03 09:00:00", "0599111111", "Rami", "delivered");
  order(env, "2026-11-05 10:00:00", "0599333333", "=cmd|' /C calc'!A0", "cancelled");
  order(env, "2026-12-01 10:00:00", "0599444444", "Later");
  const res = await get(env, env.owner, "/admin/reports/orders.csv?preset=custom&from=2026-11-01&to=2026-11-30&lang=en");
  expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
  expect(res.headers.get("content-disposition")).toBe('attachment; filename="orders-2026-11-01-to-2026-11-30.csv"');
  const csv = await res.text();
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  const lines = csv.slice(1).trim().split("\r\n");
  expect(lines).toHaveLength(3);
  expect(lines[0]).toStartWith("Order,Date,Time,Status,Name,Phone");
  expect(lines[1]).toContain("2026-11-03,11:00,Delivered,Rami,059 911 1111");
  expect(lines[1]).toEndWith(",100,0,,0,10,110,Cash on delivery");
  expect(lines[2]).toContain("Cancelled,'=cmd|");
  expect(csv).not.toContain("Later");
});

test("products and customers downloads", async () => {
  const env = await setup();
  order(env, "2026-11-03 09:00:00", "0599111111", "Rami", "delivered");
  order(env, "2026-11-08 09:00:00", "0599111111", "Rami", "delivered");
  const p = (await (await get(env, env.owner, "/admin/reports/products.csv?preset=custom&from=2026-11-01&to=2026-11-30&lang=en")).text()).slice(1).trim().split("\r\n");
  expect(p).toEqual(["Product,Pieces,Sales before discounts (₪)", "Jacket,2,200"]);
  const c = (await (await get(env, env.owner, "/admin/reports/customers.csv?lang=en")).text()).slice(1).trim().split("\r\n");
  expect(c[1]).toBe("Rami,059 911 1111,2,220,2026-11-03,2026-11-08,بيت جالا");
});

test("the customers screen lists, searches and sorts", async () => {
  const env = await setup();
  order(env, "2026-11-03 09:00:00", "0599111111", "Rami");
  order(env, "2026-11-04 09:00:00", "0599222222", "Sami");
  order(env, "2026-11-09 09:00:00", "0599222222", "Sami");
  const html = await (await get(env, env.owner, "/admin/customers?lang=en")).text();
  expect(html.indexOf("Sami")).toBeLessThan(html.indexOf("Rami"));
  expect(html).toContain('href="https://wa.me/970599111111"');
  const found = await (await get(env, env.owner, "/admin/customers?q=0599111111&lang=en")).text();
  expect(found).toContain("Rami");
  expect(found).not.toContain(">Sami<");
});

test("the AI connection's sales summary matches the reports for the last 7 days", async () => {
  const env = await setup();
  order(env, null, "0599111111", "Today");
  order(env, null, "0599222222", "Also today", "cancelled");
  env.db.query("UPDATE orders SET created_at = datetime('now', '-3 days') WHERE customer_name = 'Today'").run();
  order(env, null, "0599333333", "Old");
  env.db.query("UPDATE orders SET created_at = datetime('now', '-40 days') WHERE customer_name = 'Old'").run();
  const store = resolveStore(env.db, "alpha.localhost")!;
  const tool = TOOLS.find((x) => x.name === "sales_summary")!;
  const out = await tool.run(env.db, store, { days: 7 }) as any;
  const t = salesTotals(env.db, env.id, resolvePeriod({ preset: "7d" }).range);
  expect(out.orders).toBe(t.orders);
  expect(out.revenue_ils).toBe(t.sales / 100);
  expect(out.orders).toBe(1);
});

test("the dashboard links to the reports", async () => {
  const env = await setup();
  expect(await (await get(env, env.owner, "/admin?lang=en")).text()).toContain('href="/admin/reports"');
});

test("the dashboard's month and today figures use the shop's clock and match the reports", async () => {
  const env = await setup();
  order(env, null, "0599111111", "Now", "delivered");
  order(env, null, "0599222222", "Now too", "confirmed");
  const html = await (await get(env, env.owner, "/admin?lang=en")).text();
  const month = salesTotals(env.db, env.id, resolvePeriod({ preset: "this_month" }).range);
  expect(month.sales).toBe(22000);
  expect(html).toContain('<span class="a-stat-label">Sales this month</span><strong>₪220</strong>');
  const today = salesTotals(env.db, env.id, resolvePeriod({ preset: "today" }).range);
  expect(today.orders).toBe(2);
  expect(html).toContain('<span class="a-stat-label">New orders today</span><strong>2</strong>');
});

test("orders can be searched by phone, name or order number (the Customers screen links here)", async () => {
  const env = await setup();
  order(env, "2026-11-03 09:00:00", "0599111111", "Rami");
  order(env, "2026-11-04 09:00:00", "0599222222", "Sami");
  const list = async (q: string) => (await (await get(env, env.owner, `/admin/orders?q=${encodeURIComponent(q)}&lang=en`)).text());
  const names = (html: string) => ["Rami", "Sami"].filter((n) => html.includes(`<span>${n}</span>`));
  expect(names(await list("970599111111"))).toEqual(["Rami"]);
  expect(names(await list("0599 222 222"))).toEqual(["Sami"]);
  expect(names(await list("sam"))).toEqual(["Sami"]);
  expect(names(await list("#1001"))).toEqual(["Rami"]);
  expect(names(await list(""))).toEqual(["Rami", "Sami"]);
  expect(await list("970599111111")).toContain('name="q" value="970599111111"');
});

test("reports say when visitor numbers include samples, and stop saying it once they're removed", async () => {
  const env = await setup();
  const { seedDemoVisits } = await import("../src/seed/demo-activity");
  seedDemoVisits(env.db, env.id);
  const note = "Includes sample visitor numbers for demonstration.";
  expect(await (await get(env, env.owner, "/admin/reports?preset=30d&lang=en")).text()).toContain(note);
  env.db.query("DELETE FROM visit_stats WHERE demo = 1").run();
  expect(await (await get(env, env.owner, "/admin/reports?preset=30d&lang=en")).text()).not.toContain(note);
});
