import { test, expect } from "bun:test";
import { makeTestDb, makeStore, request } from "./helpers";
import { createApp } from "../src/server";
import { createProduct, getProduct, type ProductInput } from "../src/catalog/products";
import { placeOrder, orderToken } from "../src/orders/checkout";
import { createZone, listZones } from "../src/orders/zones";

function input(over: Partial<ProductInput> = {}): ProductInput {
  return {
    categoryId: null, nameAr: "قميص", nameEn: "Shirt", descAr: "", descEn: "",
    price: 12000, oldPrice: null, saleEndsAt: null, visible: true,
    variants: [{ size: "M", color: "white", stock: 2 }], ...over,
  };
}

function setup() {
  const db = makeTestDb();
  const store = makeStore(db, { slug: "demo" });
  const zone = createZone(db, store.id, { cityAr: "الخليل", cityEn: "Hebron", fee: 2000 });
  const pid = createProduct(db, store.id, input());
  const variantId = getProduct(db, store.id, pid)!.variants[0].id;
  return { db, store, zone, pid, variantId };
}

const base = { name: "Sara", phone: "0591234567", address: "Ein Sara St.", notes: "", payment: "cod" as const };

test("placeOrder computes totals on the server", () => {
  const { db, store, zone, variantId } = setup();
  const r = placeOrder(db, store.id, { ...base, zoneId: zone, items: [{ variantId, qty: 2 }] });
  expect(r.ok).toBe(true);
  if (!r.ok) return;
  expect(r.order.subtotal).toBe(24000);
  expect(r.order.deliveryFee).toBe(2000);
  expect(r.order.total).toBe(26000);
  expect(r.order.number).toBe(1001);
  expect(r.order.phone).toBe("970591234567");
  expect(r.order.status).toBe("new");
});

test("order numbers are per store and increase", () => {
  const { db, store, zone, variantId } = setup();
  placeOrder(db, store.id, { ...base, zoneId: zone, items: [{ variantId, qty: 1 }] });
  const r = placeOrder(db, store.id, { ...base, zoneId: zone, items: [{ variantId, qty: 1 }] });
  expect(r.ok && r.order.number).toBe(1002);
});

test("sale price is used when active", () => {
  const { db, store, zone } = setup();
  const pid = createProduct(db, store.id, input({ price: 8000, oldPrice: 10000 }));
  const vid = getProduct(db, store.id, pid)!.variants[0].id;
  const r = placeOrder(db, store.id, { ...base, zoneId: zone, items: [{ variantId: vid, qty: 1 }] });
  expect(r.ok && r.order.subtotal).toBe(8000);
});

test("out_of_stock when qty > stock and stock unchanged", () => {
  const { db, store, zone, pid, variantId } = setup();
  const r = placeOrder(db, store.id, { ...base, zoneId: zone, items: [{ variantId, qty: 3 }] });
  expect(r).toEqual({ ok: false, error: "out_of_stock", variantId });
  expect(getProduct(db, store.id, pid)!.variants[0].stock).toBe(2);
});

test("stock decrements and last item can only be bought once", () => {
  const { db, store, zone, pid, variantId } = setup();
  const a = placeOrder(db, store.id, { ...base, zoneId: zone, items: [{ variantId, qty: 2 }] });
  const b = placeOrder(db, store.id, { ...base, zoneId: zone, items: [{ variantId, qty: 1 }] });
  expect(a.ok).toBe(true);
  expect(b.ok).toBe(false);
  expect(getProduct(db, store.id, pid)!.variants[0].stock).toBe(0);
});

test("variant of other store is invalid_item", () => {
  const { db, zone, store } = setup();
  const other = makeStore(db);
  const opid = createProduct(db, other.id, input());
  const ovid = getProduct(db, other.id, opid)!.variants[0].id;
  const r = placeOrder(db, store.id, { ...base, zoneId: zone, items: [{ variantId: ovid, qty: 1 }] });
  expect(r.ok).toBe(false);
  expect(!r.ok && r.error).toBe("invalid_item");
});

test("hidden product cannot be ordered", () => {
  const { db, store, zone } = setup();
  const pid = createProduct(db, store.id, input({ visible: false }));
  const vid = getProduct(db, store.id, pid)!.variants[0].id;
  const r = placeOrder(db, store.id, { ...base, zoneId: zone, items: [{ variantId: vid, qty: 1 }] });
  expect(!r.ok && r.error).toBe("invalid_item");
});

test("validation errors", () => {
  const { db, store, zone, variantId } = setup();
  const other = makeStore(db);
  const otherZone = createZone(db, other.id, { cityAr: "x", cityEn: "x", fee: 0 });
  expect(placeOrder(db, store.id, { ...base, zoneId: zone, items: [] })).toMatchObject({ ok: false, error: "empty" });
  expect(placeOrder(db, store.id, { ...base, phone: "12", zoneId: zone, items: [{ variantId, qty: 1 }] })).toMatchObject({ ok: false, error: "invalid_phone" });
  expect(placeOrder(db, store.id, { ...base, zoneId: otherZone, items: [{ variantId, qty: 1 }] })).toMatchObject({ ok: false, error: "invalid_zone" });
  expect(placeOrder(db, store.id, { ...base, name: " ", zoneId: zone, items: [{ variantId, qty: 1 }] })).toMatchObject({ ok: false, error: "missing" });
  expect(placeOrder(db, store.id, { ...base, zoneId: zone, items: [{ variantId, qty: 0 }] })).toMatchObject({ ok: false, error: "invalid_item" });
  expect(placeOrder(db, store.id, { ...base, zoneId: zone, items: [{ variantId, qty: 1.5 }] })).toMatchObject({ ok: false, error: "invalid_item" });
});

test("duplicate variant lines are merged before the stock check", () => {
  const { db, store, zone, variantId } = setup();
  const r = placeOrder(db, store.id, { ...base, zoneId: zone, items: [{ variantId, qty: 2 }, { variantId, qty: 1 }] });
  expect(!r.ok && r.error).toBe("out_of_stock");
});

test("POST /cart/preview returns server prices and availability", async () => {
  const { db, variantId } = setup();
  const app = createApp(db);
  const res = await request(app, "/cart/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: [{ variantId, qty: 5, price: 1 }, { variantId: 99999, qty: 1 }], locale: "en" }) });
  const data = await res.json();
  expect(data.lines.length).toBe(1);
  expect(data.lines[0].unitPrice).toBe(12000);
  expect(data.lines[0].qty).toBe(2); // capped to stock
  expect(data.lines[0].available).toBe(true);
  expect(data.subtotalText).toBe("₪240");
});

test("checkout flow: POST /checkout redirects to tokened confirmation; bad token 404", async () => {
  const { db, zone, variantId } = setup();
  const app = createApp(db);
  const fd = new FormData();
  fd.set("items", JSON.stringify([{ variantId, qty: 1 }]));
  fd.set("name", "Sara"); fd.set("phone", "059 123 4567"); fd.set("zone", String(zone)); fd.set("address", "Street 1"); fd.set("payment", "cod");
  const res = await request(app, "/checkout", { method: "POST", body: fd });
  expect(res.status).toBe(303);
  const loc = res.headers.get("location")!;
  expect(loc).toMatch(/^\/order\/1001\?t=/);
  const conf = await request(app, loc + "&lang=en");
  expect(conf.status).toBe(200);
  const html = await conf.text();
  expect(html).toContain("1001");
  expect(html).toContain("₪140");
  expect((await request(app, "/order/1001?t=bad")).status).toBe(404);
});

test("checkout with error re-renders the form with message (400)", async () => {
  const { db, zone, variantId } = setup();
  const app = createApp(db);
  const fd = new FormData();
  fd.set("items", JSON.stringify([{ variantId, qty: 1 }]));
  fd.set("name", "Sara"); fd.set("phone", "12"); fd.set("zone", String(zone)); fd.set("address", "Street 1");
  const res = await request(app, "/checkout?lang=en", { method: "POST", body: fd });
  expect(res.status).toBe(400);
  expect(await res.text()).toContain("Enter a valid phone number");
});

test("GET /checkout lists zones; confirmation token is order-specific", async () => {
  const { db, store } = setup();
  const app = createApp(db);
  const body = await (await request(app, "/checkout?lang=en")).text();
  expect(body).toContain("Hebron");
  expect(listZones(db, store.id).length).toBe(1);
  expect(orderToken(1)).not.toBe(orderToken(2));
});
