// Copying a store as a template, moving a whole store between servers, pausing and deleting.
import { test, expect } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Database } from "bun:sqlite";
import { makeTestDb, makeStore, request } from "./helpers";
import { createApp } from "../src/server";
import { createUser, createSession } from "../src/auth/session";
import { createCategory, createProduct, addImage, setPairs } from "../src/catalog/products";
import { createZone } from "../src/orders/zones";
import { createCode } from "../src/orders/codes";
import { placeOrder } from "../src/orders/checkout";
import { setPageContent, getPageContent } from "../src/catalog/content";
import { resolveStore, getStoreById } from "../src/stores/resolve";
import { exportStore, importPackage, copyStore, deleteStore, setStoreStatus, checkDomain, encodePackage, decodePackage, TEMPLATE_PARTS, MOVE_PARTS, PackageError } from "../src/stores/manage";
import { recordVisit, flushVisits } from "../src/reports/visits";
const roundTrip = async (db: Database, id: number) => decodePackage(new Uint8Array(await new Response(encodePackage(exportStore(db, id, MOVE_PARTS))).arrayBuffer()));
import { importAll } from "../src/seed/import-store";

process.env.UPLOAD_DIR = mkdtempSync(join(tmpdir(), "manage-"));
const UP = process.env.UPLOAD_DIR!;
const file = (rel: string, body = "x") => { mkdirSync(join(UP, rel, ".."), { recursive: true }); writeFileSync(join(UP, rel), body); };
const count = (db: Database, table: string, storeId: number) => (db.query(`SELECT COUNT(*) n FROM ${table} WHERE store_id = ?`).get(storeId) as any).n;

async function source() {
  const db = makeTestDb();
  const s = makeStore(db, { slug: "alpha", name: "Alpha" });
  const cat = createCategory(db, s.id, { nameAr: "جاكيتات", nameEn: "Jackets" });
  const a = createProduct(db, s.id, { categoryId: cat, nameAr: "جاكيت", nameEn: "Jacket", descAr: "", descEn: "", price: 10000, oldPrice: 15000, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "Black", stock: 3 }, { size: "L", color: "Black", stock: 0 }] });
  const b = createProduct(db, s.id, { categoryId: null, nameAr: "شال", nameEn: "Scarf", descAr: "", descEn: "", price: 2000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "", color: "", stock: 5 }] });
  setPairs(db, s.id, a, [b]);
  addImage(db, s.id, a, `${s.id}/img-a`);
  for (const w of [400, 800, 1600]) file(`${s.id}/img-a-${w}.webp`, `photo ${w}`);
  file(`${s.id}/hero-1-1600.webp`, "hero");
  setPageContent(db, s.id, "hero_image", `${s.id}/hero-1`, `${s.id}/hero-1`);
  setPageContent(db, s.id, "about_story", "قصتنا", "Our story");
  file(`${s.id}/logo-1-400.webp`, "logo");
  file(`${s.id}/fonts/abcd1234abcd1234.woff2`, "wOF2font");
  const theme = { ...s.theme, primary: "#123456", logoPath: `${s.id}/logo-1`, customFonts: [{ id: "abcd1234abcd1234", name: "Brand", file: `${s.id}/fonts/abcd1234abcd1234.woff2`, format: "woff2" }], fontHeading: "u:abcd1234abcd1234" };
  const settings = { ...s.settings, phone: "0599000000", whatsapp: "970599000000", alertTelegramToken: "secret-token" };
  db.query("UPDATE stores SET theme_json = ?, settings_json = ? WHERE id = ?").run(JSON.stringify(theme), JSON.stringify(settings), s.id);
  const zone = createZone(db, s.id, { cityAr: "بيت جالا", cityEn: "Beit Jala", fee: 1000 });
  createCode(db, s.id, { code: "TEN", percent: 10 });
  db.query("INSERT INTO store_domains (domain, store_id) VALUES ('alpha.ps', ?)").run(s.id);
  await createUser(db, { storeId: s.id, email: "owner@alpha.ps", password: "alpha-pass-1", role: "owner" });
  await createUser(db, { storeId: s.id, email: "staff@alpha.ps", password: "staff-pass-1", role: "owner", access: "staff" });
  const v = (db.query("SELECT id FROM variants WHERE product_id = ? AND size = 'M'").get(a) as any).id;
  const r = placeOrder(db, s.id, { items: [{ variantId: v, qty: 1 }], name: "Rami", phone: "0599111111", zoneId: zone, address: "x", notes: "", payment: "cod" });
  if (!r.ok) throw new Error(r.error);
  db.query("INSERT INTO messages (store_id, name, body) VALUES (?, 'Sami', 'Hello')").run(s.id);
  return { db, s: getStoreById(db, s.id)!, a, b };
}
const NEW = { slug: "beta", name: "Beta", ownerEmail: "owner@beta.ps", passwordHash: "hash" };

test("copying as a template brings design, texts, photos, products, areas and codes, but no contact details, secrets, orders or people", async () => {
  const { db, s } = await source();
  const id = copyStore(db, s.id, { ...NEW, parts: TEMPLATE_PARTS });
  const t = getStoreById(db, id)!;
  expect(t.name).toBe("Beta");
  expect(t.theme.primary).toBe("#123456");
  expect(t.theme.logoPath).toBe(`${id}/logo-1`);
  expect(t.theme.customFonts[0].file).toBe(`${id}/fonts/abcd1234abcd1234.woff2`);
  expect(t.theme.fontHeading).toBe("u:abcd1234abcd1234");
  expect(t.settings.phone).toBe("");
  expect(t.settings.alertTelegramToken).toBeUndefined();
  expect(getPageContent(db, id, "about_story", "en")).toBe("Our story");
  expect(getPageContent(db, id, "hero_image", "en")).toBe(`${id}/hero-1`);
  for (const f of ["img-a-400.webp", "img-a-1600.webp", "hero-1-1600.webp", "logo-1-400.webp", "fonts/abcd1234abcd1234.woff2"]) expect(existsSync(join(UP, String(id), f))).toBe(true);
  expect([count(db, "products", id), count(db, "categories", id), count(db, "delivery_zones", id), count(db, "discount_codes", id)]).toEqual([2, 1, 1, 1]);
  const [ja, sc] = db.query("SELECT id, pairs, category_id FROM products WHERE store_id = ? ORDER BY id").all(id) as any[];
  expect(JSON.parse(ja.pairs)).toEqual([sc.id]);
  expect((db.query("SELECT store_id FROM categories WHERE id = ?").get(ja.category_id) as any).store_id).toBe(id);
  expect((db.query("SELECT path_base FROM images WHERE product_id = ?").get(ja.id) as any).path_base).toBe(`${id}/img-a`);
  expect((db.query("SELECT COUNT(*) n FROM variants WHERE product_id = ?").get(ja.id) as any).n).toBe(2);
  expect([count(db, "orders", id), count(db, "messages", id), count(db, "store_domains", id)]).toEqual([0, 0, 0]);
  expect((db.query("SELECT email FROM users WHERE store_id = ?").all(id) as any[]).map((u) => u.email)).toEqual(["owner@beta.ps"]);
  expect(count(db, "products", s.id)).toBe(2); // the original is untouched
});

test("you can copy only the design", async () => {
  const { db, s } = await source();
  const id = copyStore(db, s.id, { ...NEW, parts: { ...TEMPLATE_PARTS, pages: false, catalog: false, zones: false, codes: false } });
  expect(getStoreById(db, id)!.theme.primary).toBe("#123456");
  expect([count(db, "products", id), count(db, "page_content", id), count(db, "delivery_zones", id), count(db, "discount_codes", id)]).toEqual([0, 0, 0, 0]);
});

test("moving a whole store to another server keeps everything: orders, messages, logins, domains and settings", async () => {
  const { db, s } = await source();
  const pkg = await roundTrip(db, s.id); // as if downloaded and uploaded
  const other = makeTestDb();
  const id = importPackage(other, pkg, { slug: "alpha", name: "Alpha" });
  const t = getStoreById(other, id)!;
  expect(t.settings.alertTelegramToken).toBe("secret-token");
  expect(t.settings.phone).toBe("0599000000");
  expect(resolveStore(other, "alpha.ps")!.id).toBe(id);
  expect((other.query("SELECT email, access FROM users WHERE store_id = ? ORDER BY id").all(id) as any[]).map((u) => `${u.email}:${u.access}`)).toEqual(["owner@alpha.ps:full", "staff@alpha.ps:staff"]);
  const o = other.query("SELECT * FROM orders WHERE store_id = ?").get(id) as any;
  expect([o.number, o.customer_name, o.total]).toEqual([1001, "Rami", 11000]);
  const item = other.query("SELECT product_id FROM order_items WHERE order_id = ?").get(o.id) as any;
  expect((other.query("SELECT store_id, name_en FROM products WHERE id = ?").get(item.product_id) as any)).toEqual({ store_id: id, name_en: "Jacket" });
  expect((other.query("SELECT store_id FROM delivery_zones WHERE id = ?").get(o.zone_id) as any).store_id).toBe(id);
  expect(count(other, "messages", id)).toBe(1);
});

test("a package is refused if it isn't one, or if its logins or domains are already used on this server", async () => {
  const { db, s } = await source();
  expect(() => importPackage(db, { hello: 1 } as any, NEW)).toThrow(PackageError);
  const pkg = exportStore(db, s.id, MOVE_PARTS);
  expect(() => importPackage(db, pkg, { slug: "alpha2", name: "Alpha 2" })).toThrow(/already used/);
  expect(() => importPackage(db, pkg, { slug: "alpha", name: "Alpha" })).toThrow(/short id "alpha" is already used/);
  expect(count(db, "products", s.id)).toBe(2);
  expect((db.query("SELECT COUNT(*) n FROM stores").get() as any).n).toBe(1); // nothing half-made left behind
});

test("deleting a store removes its data, photos and logins, keeps the others, and START-HERE doesn't bring it back", async () => {
  const { db, s } = await source();
  const keep = copyStore(db, s.id, { ...NEW, parts: TEMPLATE_PARTS });
  const uid = (db.query("SELECT id FROM users WHERE email = 'owner@alpha.ps'").get() as any).id;
  createSession(db, uid);
  const storesDir = mkdtempSync(join(tmpdir(), "stores-"));
  mkdirSync(join(storesDir, "alpha"));
  writeFileSync(join(storesDir, "alpha", "store.json"), JSON.stringify({ slug: "alpha", name: "Alpha", owner: { email: "new@alpha.ps" }, products: [] }));
  deleteStore(db, s.id);
  expect(getStoreById(db, s.id)).toBeNull();
  for (const t of ["products", "orders", "messages", "store_domains", "users"]) expect(count(db, t, s.id)).toBe(0);
  expect((db.query("SELECT COUNT(*) n FROM sessions WHERE user_id = ?").get(uid) as any).n).toBe(0);
  expect(existsSync(join(UP, String(s.id)))).toBe(false);
  expect(getStoreById(db, keep)).not.toBeNull();
  expect(readdirSync(join(UP, String(keep))).length).toBeGreaterThan(0);
  await importAll(db, storesDir);
  expect(db.query("SELECT 1 FROM stores WHERE slug = 'alpha'").get()).toBeNull();
});

test("pausing a store stops everything: the shop, the owner's and staff panels, their logins and the AI connection; only the operator gets in", async () => {
  const { db, s } = await source();
  const app = createApp(db);
  const H = "alpha.localhost";
  const owner = await createUser(db, { storeId: s.id, email: "boss@alpha.local", password: "owner-pass-123", role: "owner" });
  const staff = await createUser(db, { storeId: s.id, email: "help@alpha.local", password: "staff-pass-123", role: "owner", access: "staff" });
  const opUser = await createUser(db, { storeId: null, email: "op@site.local", password: "operator-pass-1", role: "operator" });
  const cookieFor = (id: string) => ({ headers: { cookie: `sid=${id}` }, redirect: "manual" as const });
  const ownerS = createSession(db, owner), staffS = createSession(db, staff), opS = createSession(db, opUser, { impersonatedStoreId: s.id });
  const login = (email: string, password: string) => { const fd = new FormData(); fd.set("email", email); fd.set("password", password);
    return request(app, "/login", { method: "POST", body: fd, redirect: "manual" }, "admin.localhost"); };
  setStoreStatus(db, s.id, "paused");

  // shoppers: the back-soon page
  const res = await request(app, "/?lang=en", {}, H);
  expect(res.status).toBe(503);
  expect(await res.text()).toContain("back soon");
  // owner and staff: no panel, not even with a session they already had, and no shop preview
  for (const sess of [ownerS, staffS]) {
    for (const p of ["/admin", "/admin/products", "/admin/orders"]) {
      const r = await request(app, p + "?lang=en", cookieFor(sess.id), H);
      expect(`${p} ${r.status}`).toBe(`${p} 403`);
      expect(await r.text()).toContain("This shop is paused");
    }
    expect((await request(app, "/", cookieFor(sess.id), H)).status).toBe(503);
  }
  expect((await request(app, "/admin/login", {}, H)).status).toBe(403);
  // the one login page says it's paused instead of letting them in (after a correct password only)
  const r1 = await login("boss@alpha.local", "owner-pass-123");
  expect(r1.status).toBe(403);
  expect(await r1.text()).toContain("This shop is paused");
  expect((await login("help@alpha.local", "staff-pass-123")).status).toBe(403);
  expect((await login("boss@alpha.local", "wrong-password")).status).toBe(401);
  // the AI connection is off
  expect((await request(app, "/mcp", { method: "POST", body: "{}", headers: { "content-type": "application/json" } }, H)).status).toBe(403);
  // the operator can still open the panel and look at the shop
  expect((await request(app, "/admin", cookieFor(opS.id), H)).status).toBe(200);
  expect((await request(app, "/", cookieFor(opS.id), H)).status).toBe(200);

  setStoreStatus(db, s.id, "live");
  expect((await request(app, "/", {}, H)).status).toBe(200);
  expect((await request(app, "/admin", cookieFor(ownerS.id), H)).status).toBe(200);
  expect((await login("boss@alpha.local", "owner-pass-123")).status).toBe(303);
});

test("domain check compares the domain's address with this server's", async () => {
  const fake = (ips: Record<string, string[]>) => async (d: string) => { if (!ips[d]) throw Object.assign(new Error("nx"), { code: "ENOTFOUND" }); return ips[d]; };
  const resolve = fake({ "good.ps": ["1.2.3.4"], "wrong.ps": ["9.9.9.9"] });
  expect(await checkDomain("good.ps", "1.2.3.4", resolve)).toMatchObject({ state: "ok" });
  expect(await checkDomain("wrong.ps", "1.2.3.4", resolve)).toMatchObject({ state: "elsewhere", ips: ["9.9.9.9"] });
  expect(await checkDomain("missing.ps", "1.2.3.4", resolve)).toMatchObject({ state: "missing" });
  expect(await checkDomain("good.ps", "", resolve)).toMatchObject({ state: "unknown", ips: ["1.2.3.4"] });
});

test("a crafted package can't add an operator login or photo paths outside the store's folder", async () => {
  const { db, s } = await source();
  const other = makeTestDb();
  const evil = await roundTrip(db, s.id);
  evil.users[0].role = "operator";
  expect(() => importPackage(other, evil, { slug: "alpha", name: "Alpha" })).toThrow(PackageError);
  const sneaky = await roundTrip(db, s.id);
  sneaky.images[0].path_base = "../../etc/x";
  expect(() => importPackage(other, sneaky, { slug: "alpha", name: "Alpha" })).toThrow(PackageError);
  const logo = await roundTrip(db, s.id);
  logo.store.theme.logoPath = "../1/img";
  expect(() => importPackage(other, logo, { slug: "alpha", name: "Alpha" })).toThrow(PackageError);
  expect(other.query("SELECT COUNT(*) n FROM users WHERE role = 'operator'").get()).toEqual({ n: 0 });
});

test("deleting a store removes everything even if the database was opened without cascading deletes", async () => {
  const { db, s } = await source();
  db.exec("PRAGMA foreign_keys = OFF");
  deleteStore(db, s.id);
  for (const table of ["users", "products", "categories", "orders", "messages", "delivery_zones", "discount_codes", "page_content", "store_domains"]) {
    expect([table, (db.query(`SELECT COUNT(*) n FROM ${table} WHERE store_id = ?`).get(s.id) as any).n]).toEqual([table, 0]);
  }
  expect((db.query("SELECT COUNT(*) n FROM variants").get() as any).n).toBe(0);
  expect((db.query("SELECT COUNT(*) n FROM order_items").get() as any).n).toBe(0);
  db.exec("PRAGMA foreign_keys = ON");
});

test("the download format keeps photos as raw bytes, and anything else is refused", async () => {
  const { db, s } = await source();
  const bytes = new Uint8Array(await new Response(encodePackage(exportStore(db, s.id, MOVE_PARTS))).arrayBuffer());
  expect(bytes.length).toBeLessThan(20_000); // small fixture: no base64 bloat
  const pkg = decodePackage(bytes);
  expect(new TextDecoder().decode(pkg.files["img-a-1600.webp"] as Uint8Array)).toBe("photo 1600");
  expect(() => decodePackage(new TextEncoder().encode("hello"))).toThrow(PackageError);
  expect(() => decodePackage(bytes.slice(0, 60))).toThrow(PackageError);
});

test("visitor counts waiting to be saved don't break when their store is deleted", async () => {
  const { db, s } = await source();
  const keep = makeStore(db, { slug: "keep", name: "Keep" });
  const info = { entry: true, source: "direct", device: "phone" } as any;
  recordVisit(db, s.id, "home", info);
  recordVisit(db, keep.id, "home", info);
  deleteStore(db, s.id);
  flushVisits(db);
  expect((db.query("SELECT COALESCE(SUM(n),0) n FROM visit_stats WHERE store_id = ?").get(keep.id) as any).n).toBeGreaterThan(0);
  expect((db.query("SELECT COUNT(*) n FROM visit_stats WHERE store_id = ?").get(s.id) as any).n).toBe(0);
});

test("moving a whole store keeps staff permissions, the stock history and the payment records", async () => {
  const { db, s } = await source();
  const { withActor } = await import("../src/catalog/stock-log");
  const { renew } = await import("../src/stores/billing");
  db.query("UPDATE users SET perms = 'orders,sell' WHERE store_id = ? AND access = 'staff'").run(s.id);
  const v = db.query("SELECT v.id FROM variants v JOIN products p ON p.id = v.product_id WHERE p.store_id = ? LIMIT 1").get(s.id) as any;
  withActor(db, { label: "sara@alpha.ps", reason: "Stock page" }, () => db.query("UPDATE variants SET stock = stock + 4 WHERE id = ?").run(v.id));
  renew(db, s.id, { period: "year", amount: 50000, note: "Cash" });
  const other = makeTestDb();
  const id = importPackage(other, await roundTrip(db, s.id), { slug: "alpha", name: "Alpha" });
  expect((other.query("SELECT perms FROM users WHERE store_id = ? AND access = 'staff'").get(id) as any).perms).toBe("orders,sell");
  const log = other.query("SELECT * FROM stock_log WHERE store_id = ? AND actor = 'sara@alpha.ps'").get(id) as any;
  expect(log.reason).toBe("Stock page");
  expect(other.query("SELECT 1 FROM variants WHERE id = ?").get(log.variant_id)).not.toBeNull();
  expect((other.query("SELECT note, amount FROM store_payments WHERE store_id = ?").get(id) as any)).toEqual({ note: "Cash", amount: 50000 });
  // a template copy carries none of it
  const tpl = copyStore(db, s.id, { slug: "tpl", name: "Tpl", ownerEmail: "o@tpl.ps", passwordHash: "h", parts: TEMPLATE_PARTS });
  expect((db.query("SELECT COUNT(*) n FROM stock_log WHERE store_id = ? AND actor = 'sara@alpha.ps'").get(tpl) as any).n).toBe(0);
  expect((db.query("SELECT COUNT(*) n FROM store_payments WHERE store_id = ?").get(tpl) as any).n).toBe(0);
});

test("copies and moves bring background videos and section backgrounds along", async () => {
  const { db, s } = await source();
  const { mkdirSync, writeFileSync, existsSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { uploadDir } = await import("../src/catalog/images");
  const { setPageContent } = await import("../src/catalog/content");
  mkdirSync(join(uploadDir(), String(s.id), "media"), { recursive: true });
  writeFileSync(join(uploadDir(), `${s.id}/media/clip1.mp4`), "video");
  writeFileSync(join(uploadDir(), `${s.id}/media/clip2.webm`), "video2");
  setPageContent(db, s.id, "hero_video", `${s.id}/media/clip1.mp4`, `${s.id}/media/clip1.mp4`);
  const th = JSON.parse((db.query("SELECT theme_json FROM stores WHERE id = ?").get(s.id) as any).theme_json);
  th.sectionStyles = { rail: { bg: "video", color: "#ffffff", media: `${s.id}/media/clip2.webm`, pad: "m", align: "start" }, intro: { bg: "image", color: "#ffffff", media: `${s.id}/img-a`, pad: "l", align: "center" } };
  db.query("UPDATE stores SET theme_json = ? WHERE id = ?").run(JSON.stringify(th), s.id);
  const id = copyStore(db, s.id, { slug: "vid", name: "Vid", ownerEmail: "o@vid.ps", passwordHash: "h", parts: TEMPLATE_PARTS });
  const t2 = JSON.parse((db.query("SELECT theme_json FROM stores WHERE id = ?").get(id) as any).theme_json);
  expect(t2.sectionStyles.rail.media).toBe(`${id}/media/clip2.webm`);
  expect(t2.sectionStyles.intro.media).toBe(`${id}/img-a`);
  expect(existsSync(join(uploadDir(), `${id}/media/clip2.webm`))).toBe(true);
  const hv = (db.query("SELECT value_ar FROM page_content WHERE store_id = ? AND key = 'hero_video'").get(id) as any).value_ar;
  expect(hv).toBe(`${id}/media/clip1.mp4`);
  expect(existsSync(join(uploadDir(), hv))).toBe(true);
  // and through a downloaded file
  const other = makeTestDb();
  const nid = importPackage(other, await roundTrip(db, s.id), { slug: "alpha", name: "Alpha" });
  expect(JSON.parse((other.query("SELECT theme_json FROM stores WHERE id = ?").get(nid) as any).theme_json).sectionStyles.rail.media).toBe(`${nid}/media/clip2.webm`);
});

test("collections travel with the catalogue (pieces and cover remapped); reviews and launch sign-ups only move with the history", async () => {
  const { saveCollection, listCollections } = await import("../src/catalog/collections");
  const { addReview } = await import("../src/catalog/reviews");
  const { db, s, a, b } = await source();
  file(`${s.id}/cover-1-800.webp`, "cover");
  const cid = saveCollection(db, s.id, null, { nameAr: "الصيف", nameEn: "Summer", descAr: "", descEn: "", cover: `${s.id}/cover-1`, onHome: true, launchAt: null, hold: false, productIds: [b, a] });
  addReview(db, s.id, a, { name: "Sara", rating: 5, body: "Lovely", phone: "970599111111", approve: true });
  db.query("INSERT INTO coming_signups (store_id, collection_id, phone) VALUES (?, ?, '970599222222')").run(s.id, cid);

  const copy = copyStore(db, s.id, { ...NEW, parts: TEMPLATE_PARTS });
  const [c] = listCollections(db, copy);
  const names = c.productIds.map((pid) => (db.query("SELECT name_en, store_id FROM products WHERE id = ?").get(pid) as any));
  expect(names).toEqual([{ name_en: "Scarf", store_id: copy }, { name_en: "Jacket", store_id: copy }]);
  expect(c.cover).toBe(`${copy}/cover-1`);
  expect(existsSync(join(UP, `${copy}/cover-1-800.webp`))).toBe(true);
  expect(count(db, "reviews", copy)).toBe(0);
  expect(count(db, "coming_signups", copy)).toBe(0);

  const other = makeTestDb();
  const moved = importPackage(other, await roundTrip(db, s.id), { slug: "alpha", name: "Alpha" });
  expect(listCollections(other, moved).map((x) => x.nameEn)).toEqual(["Summer"]);
  expect(count(other, "reviews", moved)).toBe(1);
  expect((other.query("SELECT verified FROM reviews WHERE store_id = ?").get(moved) as any).verified).toBe(1);
  expect(count(other, "coming_signups", moved)).toBe(1);
});

test("shop rules (New-badge days, review switches, credits, reserve, card demo) travel with the design; junk values are dropped", async () => {
  const { db, s } = await source();
  const rules = { newDays: 30, reviewsAuto: true, reviewsOff: false, creditsOn: true, creditEvery: 10000, creditRedeemN: 5, creditRedeemValue: 5000, reserveOn: true, reserveDays: [2, 7], reserveMaxPieces: 3, cardDemo: true };
  db.query("UPDATE stores SET settings_json = json_patch(settings_json, ?) WHERE id = ?").run(JSON.stringify({ ...rules, creditEvery: -5, reserveDays: [2, 99] }), s.id);
  db.query("UPDATE stores SET settings_json = json_patch(settings_json, ?) WHERE id = ?").run(JSON.stringify({ creditEvery: 10000, reserveDays: [2, 7] }), s.id);
  const copy = copyStore(db, s.id, { ...NEW, parts: TEMPLATE_PARTS });
  expect(getStoreById(db, copy)!.settings).toMatchObject(rules);
  const other = makeTestDb();
  const pkg = await roundTrip(db, s.id);
  (pkg.store.settings as any).creditEvery = "lots"; (pkg.store.settings as any).reserveDays = [2, 5];
  const moved = importPackage(other, pkg, { slug: "alpha", name: "Alpha" });
  const st = getStoreById(other, moved)!.settings as any;
  expect(st.newDays).toBe(30);
  expect(st.creditEvery).toBeUndefined();
  expect(st.reserveDays).toEqual([2]);
});

test("the credits ledger moves with a store's history (linked to the moved orders) and never goes into a template copy", async () => {
  const { db, s } = await source();
  const oid = (db.query("SELECT id FROM orders WHERE store_id = ?").get(s.id) as any).id;
  db.query("INSERT INTO credit_ledger (store_id, phone, order_id, delta, kind) VALUES (?, '970599111111', ?, 3, 'earn')").run(s.id, oid);
  db.query("INSERT INTO credit_ledger (store_id, phone, order_id, delta, kind, note) VALUES (?, '970599111111', NULL, -1, 'adjust', 'fix')").run(s.id);
  const copy = copyStore(db, s.id, { ...NEW, parts: TEMPLATE_PARTS });
  expect(count(db, "credit_ledger", copy)).toBe(0);
  const other = makeTestDb();
  const moved = importPackage(other, await roundTrip(db, s.id), { slug: "alpha", name: "Alpha" });
  const rows = other.query("SELECT l.delta, l.kind, o.number FROM credit_ledger l LEFT JOIN orders o ON o.id = l.order_id WHERE l.store_id = ? ORDER BY l.id").all(moved) as any[];
  expect(rows).toEqual([{ delta: 3, kind: "earn", number: 1001 }, { delta: -1, kind: "adjust", number: null }]);
});

test("gift cards and their history move with a store's history (linked to moved orders), never into a template copy", async () => {
  const { db, s } = await source();
  const oid = (db.query("SELECT id FROM orders WHERE store_id = ?").get(s.id) as any).id;
  const gid = (db.query("INSERT INTO gift_cards (store_id, code, initial, balance, status, to_name) VALUES (?, 'ABCD-EFGH-JKLM', 10000, 7000, 'active', 'Sara') RETURNING id").get(s.id) as any).id;
  db.query("INSERT INTO gift_card_ledger (store_id, card_id, order_id, delta, kind) VALUES (?, ?, ?, -3000, 'spend')").run(s.id, gid, oid);
  const copy = copyStore(db, s.id, { ...NEW, parts: TEMPLATE_PARTS });
  expect(count(db, "gift_cards", copy)).toBe(0);
  const other = makeTestDb();
  const moved = importPackage(other, await roundTrip(db, s.id), { slug: "alpha", name: "Alpha" });
  expect(other.query("SELECT code, balance, to_name FROM gift_cards WHERE store_id = ?").all(moved)).toEqual([{ code: "ABCD-EFGH-JKLM", balance: 7000, to_name: "Sara" }]);
  expect((other.query("SELECT o.number FROM gift_card_ledger l JOIN orders o ON o.id = l.order_id WHERE l.store_id = ?").get(moved) as any).number).toBe(1001);
});
