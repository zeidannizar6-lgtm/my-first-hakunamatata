import { test, expect, beforeEach } from "bun:test";
import { makeTestDb, makeStore, request } from "./helpers";
import { createApp } from "../src/server";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { resetLoginLimits } from "../src/auth/ratelimit";
import { createProduct, getProduct, type ProductInput } from "../src/catalog/products";
import { createZone } from "../src/orders/zones";
import { placeOrder } from "../src/orders/checkout";
import { stockHistory, withActor } from "../src/catalog/stock-log";

beforeEach(() => resetLoginLimits());
const input = (over: Partial<ProductInput> = {}): ProductInput => ({ categoryId: null, nameAr: "فستان", nameEn: "Dress", descAr: "", descEn: "", price: 10000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "", stock: 3 }], ...over });

async function setup() {
  const db = makeTestDb();
  const store = makeStore(db, { slug: "alpha", name: "Alpha" });
  const owner = await createUser(db, { storeId: store.id, email: "owner@alpha.ps", password: "correct-horse", role: "owner" });
  const staff = await createUser(db, { storeId: store.id, email: "sara@alpha.ps", password: "correct-horse", role: "owner", access: "staff" });
  const so = createSession(db, owner), ss = createSession(db, staff);
  const app = createApp(db);
  const as = (s: typeof so) => ({ cookie: sessionCookie(s.id).split(";")[0], csrf: s.csrf });
  return { db, store, app, ownerS: as(so), staffS: as(ss) };
}
type Env = Awaited<ReturnType<typeof setup>>;
function post(env: Env, who: { cookie: string; csrf: string }, path: string, fields: Record<string, string>) {
  const fd = new FormData(); fd.set("_csrf", who.csrf);
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return request(env.app, path, { method: "POST", body: fd, headers: { cookie: who.cookie } }, "alpha.localhost");
}

test("every stock change is recorded with who did it, the size and before/after numbers", async () => {
  const env = await setup();
  const pid = withActor(env.db, { label: "owner@alpha.ps", reason: "New product" }, () => createProduct(env.db, env.store.id, input()));
  const vid = getProduct(env.db, env.store.id, pid)!.variants[0].id;
  // staff changes stock on the stock page
  expect((await post(env, env.staffS, "/admin/stock", { [`v_${vid}`]: "7" })).status).toBe(303);
  // a shopper buys 2
  const z = createZone(env.db, env.store.id, { cityAr: "x", cityEn: "x", fee: 0 });
  const r = placeOrder(env.db, env.store.id, { items: [{ variantId: vid, qty: 2 }], name: "Lina", phone: "0591234567", zoneId: z, address: "a", notes: "", payment: "cod" });
  if (!r.ok) throw new Error("order failed");
  // owner cancels it: stock comes back
  await post(env, env.ownerS, `/admin/orders/${r.order.id}/status`, { status: "cancelled" });

  const h = stockHistory(env.db, env.store.id, {});
  expect(h.map((e) => [e.actor, e.before, e.after, e.reason])).toEqual([
    ["owner@alpha.ps", 5, 7, `Order #${r.order.number} cancelled`],
    ["Shopper: Lina", 7, 5, `Order #${r.order.number}`],
    ["sara@alpha.ps", 3, 7, "Stock page"],
    ["owner@alpha.ps", 0, 3, "New product"],
  ]);
  expect(h[0].productName).toBe("فستان");
  expect(h[0].size).toBe("M");
});

test("removing a size or deleting a product is recorded too, with the product's name kept", async () => {
  const env = await setup();
  const pid = createProduct(env.db, env.store.id, input({ variants: [{ size: "M", color: "", stock: 3 }, { size: "L", color: "", stock: 2 }] }));
  const p = getProduct(env.db, env.store.id, pid)!;
  const fields: Record<string, string> = { nameAr: "فستان", nameEn: "Dress", price: "100", visible: "1" };
  fields["v_size"] = "M"; fields["v_color"] = ""; fields["v_stock"] = "3";
  await post(env, env.ownerS, `/admin/products/${pid}/delete`, {});
  const h = stockHistory(env.db, env.store.id, {});
  expect(h.filter((e) => e.after === 0 && e.reason === "Product deleted").map((e) => e.size).sort()).toEqual(["L", "M"]);
  expect(h.every((e) => e.productName === "فستان")).toBe(true);
  expect(p.variants.length).toBe(2);
});

test("history page: owner sees it and can filter by person; staff can't open it", async () => {
  const env = await setup();
  const pid = createProduct(env.db, env.store.id, input());
  const vid = getProduct(env.db, env.store.id, pid)!.variants[0].id;
  await post(env, env.staffS, "/admin/stock", { [`v_${vid}`]: "9" });
  const page = await request(env.app, "/admin/stock/history?who=sara%40alpha.ps", { headers: { cookie: env.ownerS.cookie } }, "alpha.localhost");
  expect(page.status).toBe(200);
  const body = await page.text();
  expect(body).toContain("sara@alpha.ps");
  expect(body).toContain("فستان");
  const staffView = await request(env.app, "/admin/stock/history", { headers: { cookie: env.staffS.cookie } }, "alpha.localhost");
  expect([302, 303, 403]).toContain(staffView.status);
});

test("a stock change that isn't a change (same number) records nothing", async () => {
  const env = await setup();
  const pid = createProduct(env.db, env.store.id, input());
  const vid = getProduct(env.db, env.store.id, pid)!.variants[0].id;
  const before = stockHistory(env.db, env.store.id, {}).length;
  await post(env, env.staffS, "/admin/stock", { [`v_${vid}`]: "3" });
  expect(stockHistory(env.db, env.store.id, {}).length).toBe(before);
});

test("the person filter groups every shopper into one choice", async () => {
  const env = await setup();
  const { historyPeople } = await import("../src/catalog/stock-log");
  const pid = createProduct(env.db, env.store.id, input({ variants: [{ size: "M", color: "", stock: 9 }] }));
  const vid = getProduct(env.db, env.store.id, pid)!.variants[0].id;
  const z = createZone(env.db, env.store.id, { cityAr: "x", cityEn: "x", fee: 0 });
  for (const name of ["Lina", "Omar"]) placeOrder(env.db, env.store.id, { items: [{ variantId: vid, qty: 1 }], name, phone: "0591234567", zoneId: z, address: "a", notes: "", payment: "cod" });
  expect(historyPeople(env.db, env.store.id).filter((p) => p.startsWith("Shopper"))).toEqual(["Shoppers"]);
  expect(stockHistory(env.db, env.store.id, { who: "Shoppers" }).length).toBe(2);
});
