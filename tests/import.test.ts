import { test, expect } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { makeTestDb, request } from "./helpers";
import { createApp } from "../src/server";
import { importStore, importAll } from "../src/seed/import-store";
import { listProducts } from "../src/catalog/products";
import { resolveStore } from "../src/stores/resolve";
import { getPageContent } from "../src/catalog/content";

process.env.UPLOAD_DIR = mkdtempSync(join(tmpdir(), "imp-up-"));

async function makeStoreFolder(root: string, slug: string) {
  const dir = join(root, slug);
  mkdirSync(join(dir, "photos"), { recursive: true });
  const jpg = (c: string) => sharp({ create: { width: 500, height: 625, channels: 3, background: c } }).jpeg().toBuffer();
  writeFileSync(join(dir, "photos", "a.jpg"), await jpg("#222222"));
  writeFileSync(join(dir, "photos", "b.jpg"), await jpg("#aa8866"));
  writeFileSync(join(dir, "logo.png"), await sharp({ create: { width: 300, height: 100, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } } }).png().toBuffer());
  writeFileSync(join(dir, "store.json"), JSON.stringify({
    slug, name: "Test Hafiri", defaultLocale: "ar", domains: [`${slug}.test`], ownerEmail: `owner@${slug}.local`, logo: "logo.png",
    theme: { primary: "#151515", accent: "#7a2230", bg: "#f4f3f1", text: "#151515", fontHeading: "cardo", fontBody: "dmsans", radius: "sharp", heroStyle: "full" },
    settings: { whatsapp: "+972 59-506-7993", instagram: "al.hafiri", addressAr: "بيت جالا", addressEn: "Beit Jala" },
    zones: [{ cityAr: "بيت جالا", cityEn: "Beit Jala", fee: 1000 }],
    pages: { hero_image: "a.jpg", hero_title: { ar: "عنوان", en: "Winter is in" }, about_body: { ar: "قصتنا", en: "Our story" } },
    categories: [{ slug: "jackets", ar: "جاكيتات", en: "Jackets" }],
    products: [{
      category: "jackets", ar: "جاكيت جلد", en: "Leather jacket", descAr: "", descEn: "", price: 22000, oldPrice: 26000,
      sizes: ["M", "L"], colors: ["أسود", "بني"],
      photos: [{ file: "a.jpg", color: "أسود" }, { file: "b.jpg", color: "بني" }],
    }],
  }));
  return dir;
}

test("importStore creates the store, products with color-tagged photos, zones, pages and an owner login", async () => {
  const db = makeTestDb();
  const root = mkdtempSync(join(tmpdir(), "stores-"));
  const dir = await makeStoreFolder(root, "hafiri");
  const { storeId, password } = await importStore(db, dir);
  const store = resolveStore(db, "hafiri.test")!;
  expect(store.id).toBe(storeId);
  expect(store.theme.fontHeading).toBe("cardo");
  expect(store.theme.logoPath).toBeTruthy();
  expect(store.settings.whatsapp).toBe("+972 59-506-7993");
  const products = listProducts(db, storeId, {});
  expect(products.length).toBe(1);
  expect(products[0].variants.length).toBe(4);
  expect(products[0].images.map((i) => i.color)).toEqual(["أسود", "بني"]);
  expect(products[0].oldPrice).toBe(26000);
  expect(getPageContent(db, storeId, "hero_title", "en")).toBe("Winter is in");
  expect(getPageContent(db, storeId, "hero_image", "ar")).toBeTruthy();
  expect((db.query("SELECT COUNT(*) n FROM delivery_zones WHERE store_id = ?").get(storeId) as any).n).toBe(1);
  const app = createApp(db);
  const fd = new FormData(); fd.set("email", "owner@hafiri.local"); fd.set("password", password);
  expect((await request(app, "/admin/login", { method: "POST", body: fd }, "hafiri.test")).status).toBe(303);
}, 30000);

test("importStore refuses an existing store unless replace is set", async () => {
  const db = makeTestDb();
  const root = mkdtempSync(join(tmpdir(), "stores-"));
  const dir = await makeStoreFolder(root, "hafiri");
  await importStore(db, dir);
  await expect(importStore(db, dir)).rejects.toThrow(/already exists/);
  const again = await importStore(db, dir, { replace: true });
  expect(listProducts(db, again.storeId, {}).length).toBe(1);
  expect((db.query("SELECT COUNT(*) n FROM stores WHERE slug = 'hafiri'").get() as any).n).toBe(1);
}, 30000);

test("importAll imports only stores that aren't in the database yet", async () => {
  const db = makeTestDb();
  const root = mkdtempSync(join(tmpdir(), "stores-"));
  await makeStoreFolder(root, "one");
  await makeStoreFolder(root, "two");
  const first = await importAll(db, root);
  expect(first.map((r) => r.slug).sort()).toEqual(["one", "two"]);
  const second = await importAll(db, root);
  expect(second).toEqual([]);
}, 30000);

test("product page tags gallery photos with their color", async () => {
  const db = makeTestDb();
  const root = mkdtempSync(join(tmpdir(), "stores-"));
  const dir = await makeStoreFolder(root, "hafiri");
  const { storeId } = await importStore(db, dir);
  const id = listProducts(db, storeId, {})[0].id;
  const body = await (await request(createApp(db), `/store/${id}`, {}, "hafiri.test")).text();
  expect(body).toContain(`data-color="أسود"`);
  expect(body).toContain(`data-color="بني"`);
}, 30000);

test("importAll re-imports a store when its store.json changed (autoUpdate), and leaves it alone otherwise", async () => {
  const db = makeTestDb();
  const root = mkdtempSync(join(tmpdir(), "stores-"));
  const dir = await makeStoreFolder(root, "hafiri");
  await importAll(db, root);
  expect((await importAll(db, root)).length).toBe(0);
  const spec = JSON.parse(require("node:fs").readFileSync(join(dir, "store.json"), "utf8"));
  spec.name = "Renamed Hafiri";
  writeFileSync(join(dir, "store.json"), JSON.stringify(spec));
  const again = await importAll(db, root);
  expect(again.map((r) => r.slug)).toEqual(["hafiri"]);
  expect(resolveStore(db, "hafiri.test")!.name).toBe("Renamed Hafiri");
  spec.name = "Locked"; spec.autoUpdate = false;
  writeFileSync(join(dir, "store.json"), JSON.stringify(spec));
  expect((await importAll(db, root)).length).toBe(0);
  expect(resolveStore(db, "hafiri.test")!.name).toBe("Renamed Hafiri");
}, 30000);

test("importAll never wipes a store that is in use (orders, messages or staff), even if store.json changed", async () => {
  const db = makeTestDb();
  const root = mkdtempSync(join(tmpdir(), "stores-"));
  const dir = await makeStoreFolder(root, "busy");
  await importAll(db, root);
  const store = resolveStore(db, "busy.test")!;
  db.query("INSERT INTO messages (store_id, name, phone, body) VALUES (?, 'a', '1', 'hi')").run(store.id);
  const spec = JSON.parse(require("node:fs").readFileSync(join(dir, "store.json"), "utf8"));
  spec.name = "Should not apply";
  writeFileSync(join(dir, "store.json"), JSON.stringify(spec));
  expect((await importAll(db, root)).length).toBe(0);
  const after = resolveStore(db, "busy.test")!;
  expect(after.id).toBe(store.id);
  expect(after.name).toBe("Test Hafiri");
  expect((db.query("SELECT COUNT(*) n FROM messages WHERE store_id = ?").get(store.id) as any).n).toBe(1);
}, 30000);

test("a store in use still gets settings that are new in store.json (like turning gift cards on), but nothing it already has is changed", async () => {
  const db = makeTestDb();
  const root = mkdtempSync(join(tmpdir(), "stores-"));
  const dir = await makeStoreFolder(root, "busy2");
  await importAll(db, root);
  const store = resolveStore(db, "busy2.test")!;
  db.query("INSERT INTO messages (store_id, name, phone, body) VALUES (?, 'a', '1', 'hi')").run(store.id);
  db.query("UPDATE stores SET settings_json = json_set(settings_json, '$.instagram', 'owner.changed') WHERE id = ?").run(store.id);
  const spec = JSON.parse(require("node:fs").readFileSync(join(dir, "store.json"), "utf8"));
  spec.settings = { ...spec.settings, instagram: "from.file", giftCardsOn: true, giftAmounts: [10000, 20000], giftMonths: 12 };
  writeFileSync(join(dir, "store.json"), JSON.stringify(spec));
  await importAll(db, root);
  const s = resolveStore(db, "busy2.test")!.settings as any;
  expect(s.instagram).toBe("owner.changed");
  expect([s.giftCardsOn, s.giftAmounts, s.giftMonths]).toEqual([true, [10000, 20000], 12]);
  // the owner turns it off later: a restart doesn't turn it back on
  db.query("UPDATE stores SET settings_json = json_set(settings_json, '$.giftCardsOn', json('false')) WHERE id = ?").run(store.id);
  spec.name = "x"; writeFileSync(join(dir, "store.json"), JSON.stringify(spec));
  await importAll(db, root);
  expect((resolveStore(db, "busy2.test")!.settings as any).giftCardsOn).toBe(false);
}, 30000);

test("store.json collections: live ones and a coming one with a countdown, products picked by name", async () => {
  const db = makeTestDb();
  const root = mkdtempSync(join(tmpdir(), "stores-"));
  const dir = await makeStoreFolder(root, "cols");
  const spec = JSON.parse(require("node:fs").readFileSync(join(dir, "store.json"), "utf8"));
  spec.collections = [
    { slug: "winter", ar: "أساسيات الشتاء", en: "Winter essentials", cover: "b.jpg", products: ["Leather jacket"], onHome: true },
    { slug: "spring", ar: "تشكيلة الربيع", en: "Spring drop", descEn: "Light layers", cover: "a.jpg", products: [], launchInDays: 20, onHome: true },
  ];
  writeFileSync(join(dir, "store.json"), JSON.stringify(spec));
  const { storeId } = await importStore(db, dir);
  const rows = db.query("SELECT slug, name_en, launch_at, on_home FROM collections WHERE store_id = ? ORDER BY slug").all(storeId) as any[];
  expect(rows.map((r) => r.slug)).toEqual(["spring", "winter"]);
  const days = (Date.parse(rows[0].launch_at) - Date.now()) / 864e5;
  expect(days).toBeGreaterThan(19); expect(days).toBeLessThan(21);
  expect((db.query("SELECT COUNT(*) n FROM collection_products cp JOIN collections c ON c.id = cp.collection_id WHERE c.slug = 'winter' AND c.store_id = ?").get(storeId) as any).n).toBe(1);
}, 30000);

test("a store in use gets a refreshed design when store.json raises designVersion: look, page texts, new products and collections; its orders, existing products and owner changes to products stay", async () => {
  const db = makeTestDb();
  const root = mkdtempSync(join(tmpdir(), "stores-"));
  const dir = await makeStoreFolder(root, "fresh");
  await importAll(db, root);
  const store = resolveStore(db, "fresh.test")!;
  db.query("INSERT INTO messages (store_id, name, phone, body) VALUES (?, 'a', '1', 'hi')").run(store.id);
  db.query("UPDATE products SET price = 19900 WHERE store_id = ?").run(store.id); // the owner changed a price
  const spec = JSON.parse(require("node:fs").readFileSync(join(dir, "store.json"), "utf8"));
  spec.designVersion = 2;
  spec.theme = { ...spec.theme, headerStyle: "stack", fx3d: ["tilt"] };
  spec.pages.hero_title = { ar: "جديد", en: "A legendary winter" };
  spec.products.push({ category: "jackets", ar: "بومبر أخضر", en: "Green bomber", price: 15000, sizes: ["L"], colors: [""], photos: [{ file: "b.jpg" }] });
  spec.collections = [{ slug: "winter", ar: "الشتاء", en: "Winter", products: ["Green bomber"], onHome: true }];
  writeFileSync(join(dir, "store.json"), JSON.stringify(spec));
  await importAll(db, root);
  const after = resolveStore(db, "fresh.test")!;
  expect(after.id).toBe(store.id);
  expect(after.theme.headerStyle).toBe("stack");
  expect(after.theme.fx3d).toEqual(["tilt"]);
  expect(after.theme.logoPath).toBe(store.theme.logoPath);
  expect(getPageContent(db, store.id, "hero_title", "en")).toBe("A legendary winter");
  const names = listProducts(db, store.id, {}).map((p) => [p.nameEn, p.price]);
  expect(names).toContainEqual(["Leather jacket", 19900]);
  expect(names).toContainEqual(["Green bomber", 15000]);
  expect((db.query("SELECT COUNT(*) n FROM collections WHERE store_id = ?").get(store.id) as any).n).toBe(1);
  expect((db.query("SELECT COUNT(*) n FROM messages WHERE store_id = ?").get(store.id) as any).n).toBe(1);
  // the same version again changes nothing (the owner's later design edits stay)
  db.query("UPDATE stores SET theme_json = json_set(theme_json, '$.headerStyle', 'pill') WHERE id = ?").run(store.id);
  spec.name = "touch"; writeFileSync(join(dir, "store.json"), JSON.stringify(spec));
  await importAll(db, root);
  expect(resolveStore(db, "fresh.test")!.theme.headerStyle).toBe("pill");
  expect(listProducts(db, store.id, {}).filter((p) => p.nameEn === "Green bomber").length).toBe(1);
}, 30000);

test("a design refresh also updates the shop's address, hours and seasonal greeting, but never its phone, payments or credits", async () => {
  const db = makeTestDb();
  const root = mkdtempSync(join(tmpdir(), "stores-"));
  const dir = await makeStoreFolder(root, "fresh");
  const spec = JSON.parse(require("node:fs").readFileSync(join(dir, "store.json"), "utf8"));
  spec.settings = { ...(spec.settings ?? {}), addressAr: "قديم", addressEn: "Old street", whatsapp: "+970599000000", creditsOn: false, seasonTextEn: "Old greeting" };
  writeFileSync(join(dir, "store.json"), JSON.stringify(spec));
  await importAll(db, root);
  const store = resolveStore(db, "fresh.test")!;
  db.query("INSERT INTO messages (store_id, name, phone, body) VALUES (?, 'a', '1', 'hi')").run(store.id);
  db.query("UPDATE stores SET settings_json = json_set(settings_json, '$.whatsapp', '+970591111111') WHERE id = ?").run(store.id); // owner changed it
  spec.designVersion = 2;
  spec.defaultLocale = spec.defaultLocale === "en" ? "ar" : "en"; // the first language travels with the design too
  spec.settings = { ...spec.settings, addressAr: "المنشية", addressEn: "Al-Manshiyya", hoursEn: "Daily 9–9", seasonTextEn: "New greeting", whatsapp: "+970599999999", creditsOn: true };
  writeFileSync(join(dir, "store.json"), JSON.stringify(spec));
  await importAll(db, root);
  const s = resolveStore(db, "fresh.test")!.settings as any;
  expect([s.addressAr, s.addressEn, s.hoursEn, s.seasonTextEn]).toEqual(["المنشية", "Al-Manshiyya", "Daily 9–9", "New greeting"]);
  expect(s.whatsapp).toBe("+970591111111");
  expect((db.query("SELECT default_locale l FROM stores WHERE slug = 'fresh'").get() as any).l).toBe(spec.defaultLocale ?? "ar");
  expect(s.creditsOn).toBe(false);
  expect(s.designVersion).toBe(2);
}, 30000);

test("the new-store template in docs/ imports as-is once photos and a logo are added, and a missing photo is reported clearly", async () => {
  const fs = require("node:fs");
  const root = mkdtempSync(join(tmpdir(), "stores-"));
  const dir = join(root, "layla");
  mkdirSync(join(dir, "photos"), { recursive: true });
  fs.copyFileSync(new URL("../docs/store-template/store.json", import.meta.url), join(dir, "store.json"));
  const jpg = await sharp({ create: { width: 500, height: 625, channels: 3, background: "#884455" } }).jpeg().toBuffer();
  writeFileSync(join(dir, "photos", "dress-1.jpg"), jpg);
  writeFileSync(join(dir, "logo.png"), await sharp({ create: { width: 300, height: 100, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } } }).png().toBuffer());
  // dress-2.jpg is missing on purpose
  const db = makeTestDb();
  const errs: string[] = []; const was = console.error; console.error = (m: unknown) => errs.push(String(m));
  try { expect(await importAll(db, root)).toEqual([]); } finally { console.error = was; }
  expect(errs.join(" ")).toContain("dress-2.jpg");
  expect(errs.join(" ")).toContain("layla");
  expect(db.query("SELECT COUNT(*) n FROM stores").get()).toEqual({ n: 0 }); // nothing half-made
  writeFileSync(join(dir, "photos", "dress-2.jpg"), jpg);
  const db2 = makeTestDb();
  await importAll(db2, root);
  const store = resolveStore(db2, "layla.localhost");
  expect(store?.name).toBeTruthy();
  const home = await request(createApp(db2), "/?lang=en", {}, "layla.localhost");
  expect(home.status).toBe(200);
  const body = await home.text();
  expect(body).toContain("[Piece name]");
  expect(store!.name).toContain("Shop name");
  expect((db2.query("SELECT COUNT(*) n FROM collections WHERE store_id = ?").get(store!.id) as any).n).toBe(2);
}, 30000);
