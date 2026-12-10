import { test, expect, beforeEach } from "bun:test";
import sharp from "sharp";
import { makeTestDb, makeStore, request } from "./helpers";
import { createApp } from "../src/server";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { resetLoginLimits } from "../src/auth/ratelimit";
import { createProduct, getProduct, listProducts, type ProductInput } from "../src/catalog/products";
import { createZone } from "../src/orders/zones";
import { placeOrder } from "../src/orders/checkout";
import { HOME_SECTIONS } from "../src/types";

beforeEach(() => resetLoginLimits());
const input = (over: Partial<ProductInput> = {}): ProductInput => ({ categoryId: null, nameAr: "فستان", nameEn: "Dress", descAr: "", descEn: "", price: 10000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "", stock: 20 }], ...over });

async function setup() {
  const db = makeTestDb();
  const store = makeStore(db, { slug: "alpha", name: "Alpha" });
  db.query("UPDATE stores SET theme_json = json_set(theme_json, '$.homeSections', json(?)) WHERE id = ?").run(JSON.stringify(HOME_SECTIONS), store.id);
  const ownerId = await createUser(db, { storeId: store.id, email: "owner@alpha.ps", password: "correct-horse", role: "owner" });
  const s = createSession(db, ownerId);
  const zone = createZone(db, store.id, { cityAr: "x", cityEn: "x", fee: 0 });
  return { db, store, zone, app: createApp(db), owner: { cookie: sessionCookie(s.id).split(";")[0], csrf: s.csrf } };
}
type Env = Awaited<ReturnType<typeof setup>>;
const shop = async (env: Env, path: string) => (await request(env.app, path.includes("?") ? path : `${path}?lang=en`, {}, "alpha.localhost")).text();
const owner = (env: Env, path: string) => request(env.app, path, { headers: { cookie: env.owner.cookie } }, "alpha.localhost");
function post(env: Env, path: string, fields: Record<string, string | string[] | File>, asOwner = true) {
  const fd = new FormData(); if (asOwner) fd.set("_csrf", env.owner.csrf);
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) fd.append(k, x as any);
  return request(env.app, path, { method: "POST", body: fd, headers: asOwner ? { cookie: env.owner.cookie } : {} }, "alpha.localhost");
}
const buy = (env: Env, pid: number, qty: number, phone = "0591234567") => {
  const vid = getProduct(env.db, env.store.id, pid)!.variants[0].id;
  const r = placeOrder(env.db, env.store.id, { items: [{ variantId: vid, qty }], name: "Lina", phone, zoneId: env.zone, address: "a", notes: "", payment: "cod" });
  if (!r.ok) throw new Error("order");
  return r.order;
};

test("best sellers: ranked by pieces sold, cancelled orders don't count, shown on home with a badge", async () => {
  const env = await setup();
  const a = createProduct(env.db, env.store.id, input({ nameEn: "Coat A" }));
  const b = createProduct(env.db, env.store.id, input({ nameEn: "Coat B" }));
  const c = createProduct(env.db, env.store.id, input({ nameEn: "Coat C" }));
  buy(env, a, 2); buy(env, b, 5); const big = buy(env, c, 9);
  env.db.query("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(big.id);
  expect(listProducts(env.db, env.store.id, { visibleOnly: true, sort: "best" }).slice(0, 2).map((p) => p.nameEn)).toEqual(["Coat B", "Coat A"]);
  const home = await shop(env, "/");
  expect(home).toContain('data-section="best"');
  expect(home.indexOf("Coat B")).toBeLessThan(home.indexOf("Coat A"));
  expect(home).toContain("Best seller");
  expect(await shop(env, "/store?sort=best&lang=en")).toContain('value="best" selected');
});

test("pieces added in the last days (owner sets how many) wear a New badge", async () => {
  const env = await setup();
  const fresh = createProduct(env.db, env.store.id, input({ nameEn: "Fresh" }));
  const old = createProduct(env.db, env.store.id, input({ nameEn: "Old one" }));
  env.db.query("UPDATE products SET created_at = datetime('now', '-40 days') WHERE id = ?").run(old);
  const html = await shop(env, "/store");
  const card = (name: string) => html.slice(html.lastIndexOf('<a class="card', html.indexOf(name)), html.indexOf(name));
  expect(card("Fresh")).toContain("badge-new");
  expect(card("Old one")).not.toContain("badge-new");
  await post(env, "/admin/shop-sections", { newDays: "60" });
  const after = await shop(env, "/store");
  expect(after.slice(after.lastIndexOf('<a class="card', after.indexOf("Old one")), after.indexOf("Old one"))).toContain("badge-new");
  void fresh;
});

test("collections: owner groups pieces; trending ones show on home and get their own page", async () => {
  const env = await setup();
  const a = createProduct(env.db, env.store.id, input({ nameEn: "Linen shirt" }));
  const b = createProduct(env.db, env.store.id, input({ nameEn: "Straw hat" }));
  const cover = new File([await sharp({ create: { width: 800, height: 1000, channels: 3, background: "#cc9" } }).jpeg().toBuffer()], "c.jpg", { type: "image/jpeg" });
  const r = await post(env, "/admin/collections", { name_en: "Summer edit", name_ar: "تشكيلة الصيف", on_home: "1", product: [String(a), String(b)], cover });
  expect(r.status).toBe(303);
  const home = await shop(env, "/");
  expect(home).toContain('data-section="collections"');
  expect(home).toContain("Summer edit");
  expect(home).toContain('href="/collections/summer-edit"');
  const page = await shop(env, "/collections/summer-edit");
  expect(page).toContain("Linen shirt");
  expect(page).toContain("Straw hat");
});

test("coming collection: countdown and sign-up before launch, pieces hidden until the launch, then shown by themselves", async () => {
  const env = await setup();
  const p = createProduct(env.db, env.store.id, input({ nameEn: "Eid kaftan" }));
  const launch = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 16);
  await post(env, "/admin/collections", { name_en: "Eid collection", name_ar: "تشكيلة العيد", on_home: "1", product: [String(p)], launch_at: launch, hold: "1" });
  expect(getProduct(env.db, env.store.id, p)!.visible).toBe(false);
  expect(await shop(env, "/store")).not.toContain("Eid kaftan");
  const home = await shop(env, "/");
  expect(home).toContain('data-section="coming"');
  expect(home).toMatch(/data-countdown="20\d\d-/);
  const page = await shop(env, "/collections/eid-collection");
  expect(page).not.toContain("Eid kaftan");
  expect(page).toContain('action="/collections/eid-collection/notify"');
  const sign = await post(env, "/collections/eid-collection/notify", { phone: "0599111222" }, false);
  expect(sign.status).toBe(303);
  expect((env.db.query("SELECT COUNT(*) n FROM coming_signups WHERE store_id = ?").get(env.store.id) as any).n).toBe(1);
  // launch time passes
  env.db.query("UPDATE collections SET launch_at = ? WHERE store_id = ?").run(new Date(Date.now() - 60000).toISOString(), env.store.id);
  expect(await shop(env, "/collections/eid-collection")).toContain("Eid kaftan");
  expect(getProduct(env.db, env.store.id, p)!.visible).toBe(true);
  expect(await shop(env, "/store")).toContain("Eid kaftan");
  expect(await (await owner(env, "/admin/collections?lang=en")).text()).toContain("970599111222");
});

test("reviews: waiting for the owner by default, verified when the phone bought the piece, shown with the average", async () => {
  const env = await setup();
  const p = createProduct(env.db, env.store.id, input({ nameEn: "Wool coat" }));
  buy(env, p, 1, "0598765432");
  const r1 = await post(env, `/store/${p}/review`, { name: "Sara", rating: "5", body: "Beautiful fabric, fits perfectly.", phone: "0598765432" }, false);
  expect(r1.status).toBe(303);
  await post(env, `/store/${p}/review`, { name: "Omar", rating: "3", body: "Nice but runs small." }, false);
  expect(await shop(env, `/store/${p}`)).not.toContain("Beautiful fabric");
  const rows = env.db.query("SELECT id, verified, status FROM reviews WHERE product_id = ? ORDER BY id").all(p) as any[];
  expect(rows.map((r) => [r.verified, r.status])).toEqual([[1, "pending"], [0, "pending"]]);
  for (const r of rows) await post(env, `/admin/reviews/${r.id}`, { action: "approve" });
  const page = await shop(env, `/store/${p}`);
  expect(page).toContain("Beautiful fabric");
  expect(page).toContain("Verified buyer");
  expect(page).toContain("4.0");
  expect(page).toContain('"aggregateRating"');
  expect(page).not.toContain("598765432");
});

test("reviews: robots are ignored, bad ratings refused, auto-approve works, favourites show on home", async () => {
  const env = await setup();
  const p = createProduct(env.db, env.store.id, input({ nameEn: "Silk scarf" }));
  await post(env, `/store/${p}/review`, { name: "Bot", rating: "5", body: "buy cheap", website: "http://spam" }, false);
  await post(env, `/store/${p}/review`, { name: "X", rating: "9", body: "?" }, false);
  expect((env.db.query("SELECT COUNT(*) n FROM reviews").get() as any).n).toBe(0);
  await post(env, "/admin/shop-sections", { newDays: "14", reviewsAuto: "1" });
  await post(env, `/store/${p}/review`, { name: "Lina", rating: "5", body: "Soft and elegant, wear it every day." }, false);
  const id = (env.db.query("SELECT id, status FROM reviews").get() as any);
  expect(id.status).toBe("approved");
  await post(env, `/admin/reviews/${id.id}`, { action: "feature" });
  const home = await shop(env, "/");
  expect(home).toContain('data-section="reviews"');
  expect(home).toContain("Soft and elegant");
  expect((await owner(env, "/admin/reviews?lang=en")).status).toBe(200);
});

test("a sale with an end date shows a countdown on the piece", async () => {
  const env = await setup();
  const ends = new Date(Date.now() + 2 * 86400000).toISOString();
  const p = createProduct(env.db, env.store.id, input({ oldPrice: 15000, saleEndsAt: ends }));
  const page = await shop(env, `/store/${p}`);
  expect(page).toContain(`data-countdown="${ends}"`);
});

test("ticked boxes count even when the form also sends the hidden 'off' value first (as the real form does)", async () => {
  const env = await setup();
  const p = createProduct(env.db, env.store.id, input({ nameEn: "Velvet abaya" }));
  const launch = new Date(Date.now() + 86400000).toISOString().slice(0, 16);
  await post(env, "/admin/collections", { name_en: "Ramadan", name_ar: "رمضان", on_home: ["0", "1"], hold: ["0", "1"], product: [String(p)], launch_at: launch });
  expect(await shop(env, "/")).toContain('data-section="coming"');
  expect(getProduct(env.db, env.store.id, p)!.visible).toBe(false);
});

test("staff logins and other shops' owners can't see or change collections, reviews or section settings", async () => {
  const env = await setup();
  const p = createProduct(env.db, env.store.id, input());
  await post(env, "/admin/collections", { name_en: "Mine", name_ar: "لي", product: [String(p)] });
  const cid = (env.db.query("SELECT id FROM collections").get() as any).id;
  await post(env, `/store/${p}/review`, { name: "A", rating: "5", body: "Good one" }, false);
  const rid = (env.db.query("SELECT id FROM reviews").get() as any).id;
  const staffId = await createUser(env.db, { storeId: env.store.id, email: "staff@alpha.ps", password: "staff-horse-1", role: "owner", access: "staff" });
  const other = makeStore(env.db, { slug: "beta", name: "Beta" });
  const otherOwner = await createUser(env.db, { storeId: other.id, email: "o@beta.ps", password: "beta-horse-1", role: "owner" });
  for (const uid of [staffId, otherOwner]) {
    const s = createSession(env.db, uid);
    const cookie = sessionCookie(s.id).split(";")[0];
    for (const path of ["/admin/collections", `/admin/collections/${cid}`, "/admin/reviews"]) {
      const r = await request(env.app, path, { headers: { cookie } }, "alpha.localhost");
      expect([302, 303, 403, 404]).toContain(r.status);
    }
    for (const [path, f] of [[`/admin/collections/${cid}/delete`, {}], [`/admin/reviews/${rid}`, { action: "delete" }], ["/admin/shop-sections", { reviewsForm: "1" }]] as const) {
      const fd = new FormData(); fd.set("_csrf", s.csrf); for (const [k, v] of Object.entries(f)) fd.set(k, v as string);
      const r = await request(env.app, path, { method: "POST", body: fd, headers: { cookie } }, "alpha.localhost");
      expect([302, 303, 403, 404]).toContain(r.status);
    }
  }
  expect((env.db.query("SELECT COUNT(*) n FROM collections").get() as any).n).toBe(1);
  expect((env.db.query("SELECT COUNT(*) n FROM reviews").get() as any).n).toBe(1);
  expect(env.db.query("SELECT json_extract(settings_json, '$.reviewsOff') v FROM stores WHERE id = ?").get(env.store.id)).toEqual({ v: null });
});

test("held pieces come back when the owner clears the launch date, unticks a piece, or unticks 'hide until launch'", async () => {
  const { saveCollection } = await import("../src/catalog/collections");
  const env = await setup();
  const [a, b, c] = ["A", "B", "C"].map((n) => createProduct(env.db, env.store.id, input({ nameEn: n })));
  const future = new Date(Date.now() + 86400000).toISOString();
  const base = { nameAr: "ع", nameEn: "Eid", descAr: "", descEn: "", onHome: true };
  const id = saveCollection(env.db, env.store.id, null, { ...base, launchAt: future, hold: true, productIds: [a, b, c] });
  const vis = (pid: number) => getProduct(env.db, env.store.id, pid)!.visible;
  expect([vis(a), vis(b), vis(c)]).toEqual([false, false, false]);
  saveCollection(env.db, env.store.id, id, { ...base, launchAt: future, hold: true, productIds: [a, b] }); // c unticked
  expect(vis(c)).toBe(true);
  saveCollection(env.db, env.store.id, id, { ...base, launchAt: future, hold: false, productIds: [a, b] }); // stop hiding
  expect([vis(a), vis(b)]).toEqual([true, true]);
  saveCollection(env.db, env.store.id, id, { ...base, launchAt: future, hold: true, productIds: [a, b] });
  saveCollection(env.db, env.store.id, id, { ...base, launchAt: null, hold: true, productIds: [a, b] }); // date cleared
  expect([vis(a), vis(b)]).toEqual([true, true]);
});

test("a sale's last day ends at midnight Palestine time, summer and winter, and its page counts down to it", async () => {
  const env = await setup();
  const p = createProduct(env.db, env.store.id, input());
  await post(env, "/admin/sales", { action: "apply", percent: "20", product: String(p), endsAt: "2027-07-01" });
  expect(getProduct(env.db, env.store.id, p)!.saleEndsAt).toBe("2027-07-01T20:59:00.000Z");
  await post(env, "/admin/sales", { action: "apply", percent: "20", product: String(p), endsAt: "2027-01-10" });
  expect(getProduct(env.db, env.store.id, p)!.saleEndsAt).toBe("2027-01-10T21:59:00.000Z");
  expect(await shop(env, `/store/${p}`)).toContain('data-countdown="2027-01-10T21:59:00.000Z"');
});

test("deleting a piece removes its reviews; deleting a shop leaves no reviews, collections or waiting phone numbers behind", async () => {
  const { deleteProduct } = await import("../src/catalog/products");
  const { deleteStore } = await import("../src/stores/manage");
  const { saveCollection, addSignup } = await import("../src/catalog/collections");
  const { addReview } = await import("../src/catalog/reviews");
  const env = await setup();
  const [a, b] = [createProduct(env.db, env.store.id, input()), createProduct(env.db, env.store.id, input())];
  const cid = saveCollection(env.db, env.store.id, null, { nameAr: "x", nameEn: "x", descAr: "", descEn: "", onHome: true, launchAt: new Date(Date.now() + 86400000).toISOString(), hold: false, productIds: [a, b] });
  addSignup(env.db, env.store.id, cid, "970599000111");
  for (const pid of [a, b]) addReview(env.db, env.store.id, pid, { name: "n", rating: 5, body: "b", phone: "970599000222", approve: true });
  deleteProduct(env.db, env.store.id, a);
  const n = (sql: string) => (env.db.query(sql).get() as any).n;
  expect(n("SELECT COUNT(*) n FROM reviews")).toBe(1);
  expect(n("SELECT COUNT(*) n FROM collection_products")).toBe(1);
  deleteStore(env.db, env.store.id);
  for (const t of ["reviews", "collections", "collection_products", "coming_signups"]) expect(n(`SELECT COUNT(*) n FROM ${t}`)).toBe(0);
});
