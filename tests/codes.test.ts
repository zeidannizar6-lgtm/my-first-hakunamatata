import { test, expect } from "bun:test";
import { makeTestDb, makeStore, request } from "./helpers";
import { createApp } from "../src/server";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { createProduct, getProduct } from "../src/catalog/products";
import { createZone, listZones } from "../src/orders/zones";
import { placeOrder, orderToken } from "../src/orders/checkout";
import { createCode, findValidCode } from "../src/orders/codes";

function setup() {
  const db = makeTestDb();
  const s = makeStore(db, { slug: "alpha", name: "Alpha" });
  const b = makeStore(db, { slug: "beta", name: "Beta" });
  const z = createZone(db, s.id, { cityAr: "بيت جالا", cityEn: "Beit Jala", fee: 1000 });
  const pid = createProduct(db, s.id, { categoryId: null, nameAr: "ج", nameEn: "Jacket", descAr: "", descEn: "", price: 20000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "", stock: 9 }] });
  const vid = getProduct(db, s.id, pid)!.variants[0].id;
  const base = { items: [{ variantId: vid, qty: 2 }], name: "R", phone: "0591234567", zoneId: z, address: "A", notes: "", payment: "cod" as const };
  return { db, s, b, z, vid, base };
}

test("a valid code takes its percent off the pieces, not the delivery, and counts the use", () => {
  const e = setup();
  createCode(e.db, e.s.id, { code: "insta10", percent: 10 });
  const r = placeOrder(e.db, e.s.id, { ...e.base, code: "INSTA10" });
  expect(r.ok).toBe(true);
  if (!r.ok) return;
  expect(r.order.subtotal).toBe(40000);
  expect(r.order.discount).toBe(4000);
  expect(r.order.total).toBe(40000 - 4000 + 1000);
  expect(r.order.code).toBe("INSTA10");
  expect((e.db.query("SELECT uses FROM discount_codes WHERE code = 'INSTA10'").get() as any).uses).toBe(1);
});

test("unknown, switched-off, expired, used-up or other store's codes are refused", () => {
  const e = setup();
  createCode(e.db, e.s.id, { code: "OFF", percent: 10, active: false });
  createCode(e.db, e.s.id, { code: "OLD", percent: 10, endsAt: "2020-01-01" });
  createCode(e.db, e.s.id, { code: "ONCE", percent: 10, maxUses: 1 });
  createCode(e.db, e.b.id, { code: "BETA", percent: 50 });
  for (const c of ["NOPE", "OFF", "OLD", "BETA"]) {
    const r = placeOrder(e.db, e.s.id, { ...e.base, code: c });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("bad_code");
  }
  expect(placeOrder(e.db, e.s.id, { ...e.base, code: "ONCE" }).ok).toBe(true);
  expect(placeOrder(e.db, e.s.id, { ...e.base, code: "ONCE" }).ok).toBe(false);
  expect(findValidCode(e.db, e.s.id, "ONCE")).toBeNull();
  expect(placeOrder(e.db, e.s.id, { ...e.base, code: "" }).ok).toBe(true);
});

test("percent is limited to 1-90 and codes are tidy", () => {
  const e = setup();
  expect(() => createCode(e.db, e.s.id, { code: "x", percent: 0 })).toThrow();
  expect(() => createCode(e.db, e.s.id, { code: "free", percent: 100 })).toThrow();
  expect(() => createCode(e.db, e.s.id, { code: "a b<", percent: 10 })).toThrow();
});

test("cart preview shows the discount for a code", async () => {
  const e = setup();
  createCode(e.db, e.s.id, { code: "SUMMER", percent: 25 });
  const res = await request(createApp(e.db), "/cart/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: [{ variantId: e.vid, qty: 1 }], code: "summer", locale: "en" }) }, "alpha.localhost");
  const j = await res.json();
  expect(j.discount).toBe(5000);
  expect(j.codeOk).toBe(true);
  const bad = await (await request(createApp(e.db), "/cart/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: [{ variantId: e.vid, qty: 1 }], code: "nope" }) }, "alpha.localhost")).json();
  expect(bad.codeOk).toBe(false);
  expect(bad.discount).toBe(0);
});

test("owner creates and removes codes in the panel", async () => {
  const e = setup();
  const uid = await createUser(e.db, { storeId: e.s.id, email: "o@a.ps", password: "long-password", role: "owner" });
  const sess = createSession(e.db, uid);
  const cookie = sessionCookie(sess.id).split(";")[0];
  const app = createApp(e.db);
  expect((await request(app, "/admin/codes", { headers: { cookie } }, "alpha.localhost")).status).toBe(200);
  const fd = new FormData(); fd.set("_csrf", sess.csrf); fd.set("code", "eid20"); fd.set("percent", "20");
  await request(app, "/admin/codes", { method: "POST", body: fd, headers: { cookie } }, "alpha.localhost");
  expect(findValidCode(e.db, e.s.id, "EID20")?.percent).toBe(20);
  const id = (e.db.query("SELECT id FROM discount_codes WHERE code = 'EID20'").get() as any).id;
  const d = new FormData(); d.set("_csrf", sess.csrf);
  await request(app, `/admin/codes/${id}/delete`, { method: "POST", body: d, headers: { cookie } }, "alpha.localhost");
  expect(findValidCode(e.db, e.s.id, "EID20")).toBeNull();
});

test("the order page shows where the order is now", async () => {
  const e = setup();
  const r = placeOrder(e.db, e.s.id, e.base);
  if (!r.ok) throw new Error("order");
  e.db.query("UPDATE orders SET status = 'out_for_delivery' WHERE id = ?").run(r.order.id);
  const html = await (await request(createApp(e.db), `/order/${r.order.number}?t=${orderToken(r.order.id)}&lang=en`, {}, "alpha.localhost")).text();
  expect(html).toContain("track");
  expect(html).toMatch(/aria-current="step"><span class="track-dot">(?:(?!<\/li>).)*<\/span>On the way/s);
});

test("pickup from the shop can be switched on as a free delivery option", async () => {
  const e = setup();
  const uid = await createUser(e.db, { storeId: e.s.id, email: "o@a.ps", password: "long-password", role: "owner" });
  const sess = createSession(e.db, uid);
  const cookie = sessionCookie(sess.id).split(";")[0];
  const fd = new FormData(); fd.set("_csrf", sess.csrf); fd.set("pickup", "1");
  for (const z of listZones(e.db, e.s.id)) { fd.append("zone_ar", z.cityAr); fd.append("zone_en", z.cityEn); fd.append("zone_fee", String(z.fee / 100)); }
  await request(createApp(e.db), "/admin/settings", { method: "POST", body: fd, headers: { cookie } }, "alpha.localhost");
  const zones = listZones(e.db, e.s.id);
  expect(zones.some((z) => z.fee === 0 && /Pickup/.test(z.cityEn))).toBe(true);
});
