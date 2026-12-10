import { test, expect } from "bun:test";
import { makeTestDb, makeStore, request } from "./helpers";
import { createApp } from "../src/server";
import { createKey, revokeKey, listKeys } from "../src/mcp/keys";
import { createProduct, getProduct, listProducts, type ProductInput } from "../src/catalog/products";
import { createZone } from "../src/orders/zones";
import { placeOrder } from "../src/orders/checkout";

function input(over: Partial<ProductInput> = {}): ProductInput {
  return { categoryId: null, nameAr: "فستان", nameEn: "Dress", descAr: "", descEn: "", price: 10000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "black", stock: 3 }], ...over };
}

function setup() {
  const db = makeTestDb();
  const a = makeStore(db, { slug: "alpha" });
  const b = makeStore(db, { slug: "beta" });
  db.query("UPDATE stores SET settings_json = ? WHERE id IN (?, ?)").run(JSON.stringify({ aiEnabled: true }), a.id, b.id);
  const key = createKey(db, a.id);
  return { db, a, b, key, app: createApp(db) };
}

let rpcId = 1;
async function rpc(app: any, key: string | null, method: string, params: any = {}, host = "alpha.localhost") {
  const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json, text/event-stream" };
  if (key) headers.authorization = `Bearer ${key}`;
  const res = await request(app, "/mcp", { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: rpcId++, method, params }) }, host);
  return { status: res.status, body: res.status === 200 ? await res.json() : null };
}
const call = (app: any, key: string, name: string, args: any, host?: string) => rpc(app, key, "tools/call", { name, arguments: args }, host);
const textOf = (r: any) => JSON.parse(r.body.result.content[0].text);

test("no, invalid or revoked key → 401", async () => {
  const { app, db, a, key } = setup();
  expect((await rpc(app, null, "tools/list")).status).toBe(401);
  expect((await rpc(app, "sk_alpha_wrong", "tools/list")).status).toBe(401);
  expect((await rpc(app, key, "tools/list")).status).toBe(200);
  revokeKey(db, a.id, listKeys(db, a.id)[0].id);
  expect((await rpc(app, key, "tools/list")).status).toBe(401);
});

test("store A key used on store B host → 401", async () => {
  const { app, key } = setup();
  expect((await rpc(app, key, "tools/list", {}, "beta.localhost")).status).toBe(401);
});

test("AI connection turned off → 403", async () => {
  const { app, db, a, key } = setup();
  db.query("UPDATE stores SET settings_json = ? WHERE id = ?").run(JSON.stringify({ aiEnabled: false }), a.id);
  expect((await rpc(app, key, "tools/list")).status).toBe(403);
});

test("key in URL path works too", async () => {
  const { app, key } = setup();
  const res = await request(app, `/mcp/${key}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }, "alpha.localhost");
  expect(res.status).toBe(200);
});

test("initialize and tools/list returns 10 tools", async () => {
  const { app, key } = setup();
  const init = await rpc(app, key, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  expect(init.body.result.protocolVersion).toBe("2025-06-18");
  expect(init.body.result.capabilities.tools).toBeDefined();
  const list = await rpc(app, key, "tools/list");
  const names = list.body.result.tools.map((t: any) => t.name).sort();
  expect(names).toEqual(["add_product", "get_product", "list_orders", "list_products", "sales_summary", "set_sale", "set_stock", "update_order_status", "update_product", "update_store_info"]);
  for (const t of list.body.result.tools) expect(t.inputSchema.type).toBe("object");
});

test("notifications/initialized returns 202", async () => {
  const { app, key } = setup();
  const res = await request(app, "/mcp", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) }, "alpha.localhost");
  expect(res.status).toBe(202);
});

test("add_product price_ils 149.9 stores 14990 with variants", async () => {
  const { app, db, a, key } = setup();
  const r = await call(app, key, "add_product", { name_ar: "معطف", name_en: "Coat", price_ils: 149.9, sizes: ["S", "M"], colors: ["black"], stock: 2 });
  expect(r.body.result.isError).toBeFalsy();
  const out = textOf(r);
  const p = getProduct(db, a.id, out.id)!;
  expect(p.price).toBe(14990);
  expect(p.variants.length).toBe(2);
  expect(p.variants.every((v) => v.stock === 2 && v.color === "black")).toBe(true);
});

test("update_product on other store id → isError not found", async () => {
  const { app, db, b, key } = setup();
  const bid = createProduct(db, b.id, input());
  const r = await call(app, key, "update_product", { id: bid, price_ils: 1 });
  expect(r.body.result.isError).toBe(true);
  expect(r.body.result.content[0].text).toContain("not found");
  expect(getProduct(db, b.id, bid)!.price).toBe(10000);
});

test("list_products only returns this store's products", async () => {
  const { app, db, a, b, key } = setup();
  createProduct(db, a.id, input({ nameEn: "Mine" }));
  createProduct(db, b.id, input({ nameEn: "Theirs" }));
  const out = textOf(await call(app, key, "list_products", {}));
  expect(out.products.map((p: any) => p.name_en)).toEqual(["Mine"]);
});

test("set_stock and set_sale", async () => {
  const { app, db, a, key } = setup();
  const id = createProduct(db, a.id, input({ price: 20000 }));
  await call(app, key, "set_stock", { product_id: id, size: "M", color: "black", stock: 9 });
  expect(getProduct(db, a.id, id)!.variants[0].stock).toBe(9);
  await call(app, key, "set_sale", { product_ids: [id], percent: 10 });
  expect(getProduct(db, a.id, id)!.price).toBe(18000);
  expect(listProducts(db, a.id, { onSale: true }).length).toBe(1);
});

test("update_order_status validates status enum and changes status", async () => {
  const { app, db, a, key } = setup();
  const z = createZone(db, a.id, { cityAr: "x", cityEn: "x", fee: 1000 });
  const pid = createProduct(db, a.id, input());
  const vid = getProduct(db, a.id, pid)!.variants[0].id;
  const r = placeOrder(db, a.id, { items: [{ variantId: vid, qty: 1 }], name: "n", phone: "0591234567", zoneId: z, address: "a", notes: "", payment: "cod" });
  if (!r.ok) throw new Error("setup");
  const bad = await call(app, key, "update_order_status", { number: r.order.number, status: "shipped-ish" });
  expect(bad.body.result.isError).toBe(true);
  const ok = await call(app, key, "update_order_status", { number: r.order.number, status: "confirmed" });
  expect(ok.body.result.isError).toBeFalsy();
  const orders = textOf(await call(app, key, "list_orders", { status: "confirmed" }));
  expect(orders.orders[0].number).toBe(1001);
  expect(orders.orders[0].total_ils).toBe(110);
  const summary = textOf(await call(app, key, "sales_summary", { days: 7 }));
  expect(summary.orders).toBe(1);
});

test("update_store_info changes whatsapp", async () => {
  const { app, db, a, key } = setup();
  await call(app, key, "update_store_info", { whatsapp: "0599999999" });
  const s = JSON.parse((db.query("SELECT settings_json FROM stores WHERE id = ?").get(a.id) as any).settings_json);
  expect(s.whatsapp).toBe("0599999999");
  expect(s.aiEnabled).toBe(true);
});

test("unknown method → JSON-RPC error", async () => {
  const { app, key } = setup();
  const r = await rpc(app, key, "nope/nope");
  expect(r.body.error.code).toBe(-32601);
});

test("admin AI page: turn on, create key once, key works", async () => {
  const { createUser, createSession, sessionCookie } = await import("../src/auth/session");
  const db = makeTestDb();
  const s = makeStore(db, { slug: "gamma" });
  const uid = await createUser(db, { storeId: s.id, email: "o@g.ps", password: "pw-12345678", role: "owner" });
  const sess = createSession(db, uid);
  const cookie = sessionCookie(sess.id).split(";")[0];
  const app = createApp(db);
  const post = (fields: Record<string, string>, extraCookie = "") => {
    const fd = new FormData(); fd.set("_csrf", sess.csrf);
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    return request(app, "/admin/ai", { method: "POST", body: fd, headers: { cookie: cookie + extraCookie } }, "gamma.localhost");
  };
  expect((await post({ action: "create" })).headers.get("set-cookie")).toBeNull(); // off → no key
  await post({ action: "on" });
  const created = await post({ action: "create" });
  const keyCookie = created.headers.get("set-cookie")!.split(";")[0];
  const key = decodeURIComponent(keyCookie.split("=")[1]);
  expect(key.startsWith("sk_gamma_")).toBe(true);
  const page = await request(app, "/admin/ai?lang=en", { headers: { cookie: `${cookie}; ${keyCookie}` } }, "gamma.localhost");
  expect(await page.text()).toContain(`/mcp/${key}`);
  expect(page.headers.get("set-cookie")).toContain("newkey=;");
  const r = await rpc(app, key, "tools/list", {}, "gamma.localhost");
  expect(r.status).toBe(200);
});

test("stock changed through the AI connection shows as the AI assistant in the stock history", async () => {
  const { db, a, key, app } = setup();
  const { stockHistory } = await import("../src/catalog/stock-log");
  const pid = createProduct(db, a.id, input());
  const r = await call(app, key, "set_stock", { product_id: pid, size: "M", color: "black", stock: 9 });
  expect(r.body.result.isError).toBe(false);
  const h = stockHistory(db, a.id, {})[0];
  expect([h.actor, h.reason, h.before, h.after]).toEqual(["AI assistant", "AI change", 3, 9]);
});
