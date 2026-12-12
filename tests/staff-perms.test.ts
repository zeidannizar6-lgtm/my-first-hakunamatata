import { test, expect, beforeEach } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { makeTestDb, makeStore, request } from "./helpers";
import { createApp } from "../src/server";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { resetLoginLimits } from "../src/auth/ratelimit";
import { createProduct, getProduct, type ProductInput } from "../src/catalog/products";
import { createZone } from "../src/orders/zones";
import { placeOrder } from "../src/orders/checkout";
import { stockHistory } from "../src/catalog/stock-log";
import { storeFilesDir } from "../src/stores/folder";

beforeEach(() => resetLoginLimits());
const input = (over: Partial<ProductInput> = {}): ProductInput => ({ categoryId: null, nameAr: "فستان", nameEn: "Dress", descAr: "", descEn: "", price: 10000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "", stock: 3 }], ...over });

async function setup() {
  const db = makeTestDb();
  const store = makeStore(db, { slug: "alpha", name: "Alpha" });
  const ownerId = await createUser(db, { storeId: store.id, email: "owner@alpha.ps", password: "correct-horse", role: "owner" });
  const staffId = await createUser(db, { storeId: store.id, email: "sara@alpha.ps", password: "correct-horse", role: "owner", access: "staff" });
  const so = createSession(db, ownerId), ss = createSession(db, staffId);
  const as = (s: typeof so) => ({ cookie: sessionCookie(s.id).split(";")[0], csrf: s.csrf });
  return { db, store, staffId, app: createApp(db), owner: as(so), staff: as(ss) };
}
type Env = Awaited<ReturnType<typeof setup>>;
type Who = { cookie: string; csrf: string };
const get = (env: Env, who: Who, path: string) => request(env.app, path, { headers: { cookie: who.cookie } }, "alpha.localhost");
function post(env: Env, who: Who, path: string, fields: Record<string, string | string[]>) {
  const fd = new FormData(); fd.set("_csrf", who.csrf);
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) fd.append(k, x);
  return request(env.app, path, { method: "POST", body: fd, headers: { cookie: who.cookie } }, "alpha.localhost");
}

test("staff see orders only after the owner allows it, then can confirm them", async () => {
  const env = await setup();
  const z = createZone(env.db, env.store.id, { cityAr: "x", cityEn: "x", fee: 0 });
  const pid = createProduct(env.db, env.store.id, input());
  const vid = getProduct(env.db, env.store.id, pid)!.variants[0].id;
  const r = placeOrder(env.db, env.store.id, { items: [{ variantId: vid, qty: 1 }], name: "Lina", phone: "0591234567", zoneId: z, address: "a", notes: "", payment: "cod" });
  if (!r.ok) throw new Error("order");
  expect((await get(env, env.staff, "/admin/orders")).status).toBe(302);
  expect((await post(env, env.owner, `/admin/team/${env.staffId}/perms`, { perm: ["orders"] })).status).toBe(303);
  const list = await get(env, env.staff, "/admin/orders");
  expect(list.status).toBe(200);
  expect(await list.text()).toContain("Lina");
  expect((await post(env, env.staff, `/admin/orders/${r.order.id}/status`, { status: "confirmed" })).status).toBe(303);
  expect((env.db.query("SELECT status FROM orders WHERE id = ?").get(r.order.id) as any).status).toBe("confirmed");
  // still no owner-only pages
  expect((await get(env, env.staff, "/admin/reports")).status).toBe(302);
});

test("in-store sale: staff with permission sells pieces at the counter; stock goes down under their name", async () => {
  const env = await setup();
  const pid = createProduct(env.db, env.store.id, input());
  const vid = getProduct(env.db, env.store.id, pid)!.variants[0].id;
  expect((await post(env, env.staff, "/admin/sell", { item: `${vid}:2` })).status).toBe(302);
  await post(env, env.owner, `/admin/team/${env.staffId}/perms`, { perm: ["sell"] });
  const page = await get(env, env.staff, "/admin/sell");
  expect(page.status).toBe(200);
  expect(await page.text()).toContain("فستان");
  const res = await post(env, env.staff, "/admin/sell", { item: `${vid}:2`, discount: "10", note: "Paid cash" });
  expect(res.status).toBe(303);
  const o = env.db.query("SELECT * FROM orders WHERE store_id = ? ORDER BY id DESC LIMIT 1").get(env.store.id) as any;
  expect(o.payment).toBe("store");
  expect(o.status).toBe("delivered");
  expect(o.total).toBe(20000 - 1000);
  expect(getProduct(env.db, env.store.id, pid)!.variants[0].stock).toBe(1);
  const h = stockHistory(env.db, env.store.id, {})[0];
  expect(h.actor).toBe("sara@alpha.ps");
  expect(h.reason).toBe(`In-store sale #${o.number}`);
});

test("in-store sale refuses more than what's in stock and changes nothing", async () => {
  const env = await setup();
  const pid = createProduct(env.db, env.store.id, input());
  const vid = getProduct(env.db, env.store.id, pid)!.variants[0].id;
  const res = await post(env, env.owner, "/admin/sell", { item: `${vid}:5` });
  expect(res.status).toBe(400);
  expect(getProduct(env.db, env.store.id, pid)!.variants[0].stock).toBe(3);
  expect((env.db.query("SELECT COUNT(*) n FROM orders").get() as any).n).toBe(0);
});

test("a staff login the owner adds is saved in the store folder too", async () => {
  const env = await setup();
  await post(env, env.owner, "/admin/team", { email: "omar@alpha.ps", password: "omar-pass-123" });
  expect(readFileSync(join(storeFilesDir(), "alpha", "passwords.txt"), "utf8")).toContain("omar-pass-123");
});

test("in-store sales count as sales in reports but not as customers", async () => {
  const env = await setup();
  const { salesTotals, customerList } = await import("../src/reports/sales");
  const { localToday } = await import("../src/reports/range");
  const pid = createProduct(env.db, env.store.id, input());
  const vid = getProduct(env.db, env.store.id, pid)!.variants[0].id;
  await post(env, env.owner, "/admin/sell", { item: `${vid}:1` });
  const t = salesTotals(env.db, env.store.id, { from: localToday(), to: localToday() });
  expect(t.sales).toBe(10000);
  expect(t.customers).toBe(0);
  expect(customerList(env.db, env.store.id, {}).length).toBe(0);
});

test("staff limits: they can't cancel orders and their in-store discount is capped at 10%", async () => {
  const env = await setup();
  await post(env, env.owner, `/admin/team/${env.staffId}/perms`, { perm: ["orders", "sell"] });
  const z = createZone(env.db, env.store.id, { cityAr: "x", cityEn: "x", fee: 0 });
  const pid = createProduct(env.db, env.store.id, input());
  const vid = getProduct(env.db, env.store.id, pid)!.variants[0].id;
  const r = placeOrder(env.db, env.store.id, { items: [{ variantId: vid, qty: 1 }], name: "Lina", phone: "0591234567", zoneId: z, address: "a", notes: "", payment: "cod" });
  if (!r.ok) throw new Error("order");
  expect((await post(env, env.staff, `/admin/orders/${r.order.id}/status`, { status: "cancelled" })).status).toBe(403);
  expect((env.db.query("SELECT status FROM orders WHERE id = ?").get(r.order.id) as any).status).toBe("new");
  const big = await post(env, env.staff, "/admin/sell", { item: `${vid}:1`, discount: "50" });
  expect(big.status).toBe(400);
  const ok = await post(env, env.staff, "/admin/sell", { item: `${vid}:1`, discount: "10" });
  expect(ok.status).toBe(303);
});

test("when the plan has ended the owner and staff still see their own shop; when the operator pauses it they don't", async () => {
  const env = await setup();
  env.db.query("UPDATE stores SET paid_until = '2020-01-01' WHERE id = ?").run(env.store.id);
  expect((await request(env.app, "/", {}, "alpha.localhost")).status).toBe(503);
  const seen = await request(env.app, "/?lang=en", { headers: { cookie: env.owner.cookie } }, "alpha.localhost");
  expect(seen.status).toBe(200);
  expect(await seen.text()).toContain("only you");
  expect((await request(env.app, "/", { headers: { cookie: env.staff.cookie } }, "alpha.localhost")).status).toBe(200);
  env.db.query("UPDATE stores SET paid_until = NULL, status = 'paused' WHERE id = ?").run(env.store.id);
  for (const c of [env.owner.cookie, env.staff.cookie]) {
    expect((await request(env.app, "/", { headers: { cookie: c } }, "alpha.localhost")).status).toBe(503);
    expect((await request(env.app, "/admin", { headers: { cookie: c } }, "alpha.localhost")).status).toBe(403);
  }
});
