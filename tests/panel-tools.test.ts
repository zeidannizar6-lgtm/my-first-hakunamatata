import { test, expect } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { makeTestDb, makeStore, request } from "./helpers";
import { createApp } from "../src/server";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { createProduct, getProduct, addImage, listProducts } from "../src/catalog/products";
import { saveUpload, uploadDir } from "../src/catalog/images";
import { seedDemoActivity } from "../src/seed/demo-activity";
import { cleanDemo } from "../src/seed/clean-demo";
import { createZone } from "../src/orders/zones";

process.env.UPLOAD_DIR = mkdtempSync(join(tmpdir(), "tools-"));

async function setup(access: "full" | "staff" = "full") {
  const db = makeTestDb();
  const s = makeStore(db, { slug: "alpha", name: "Alpha" });
  const b = makeStore(db, { slug: "beta", name: "Beta" });
  const id = createProduct(db, s.id, { categoryId: null, nameAr: "جاكيت", nameEn: "Jacket", descAr: "", descEn: "", price: 20000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "", stock: 3 }, { size: "L", color: "", stock: 1 }] });
  addImage(db, s.id, id, "1/x");
  const foreign = createProduct(db, b.id, { categoryId: null, nameAr: "x", nameEn: "X", descAr: "", descEn: "", price: 1, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "", color: "", stock: 1 }] });
  const uid = await createUser(db, { storeId: s.id, email: "o@a.ps", password: "long-password", role: "owner", access });
  const sess = createSession(db, uid);
  return { db, s, b, id, foreign, app: createApp(db), cookie: sessionCookie(sess.id).split(";")[0], csrf: sess.csrf };
}
const post = (e: any, path: string, fields: Record<string, string | string[]> = {}) => {
  const fd = new FormData(); fd.set("_csrf", e.csrf);
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) fd.append(k, x);
  return request(e.app, path, { method: "POST", body: fd, headers: { cookie: e.cookie } }, "alpha.localhost");
};

test("duplicate a product: same sizes, photos and price, hidden until edited; not across stores", async () => {
  const e = await setup("staff");
  const res = await post(e, `/admin/products/${e.id}/duplicate`);
  expect([302, 303]).toContain(res.status);
  const newId = Number(res.headers.get("location")!.match(/products\/(\d+)/)![1]);
  const copy = getProduct(e.db, e.s.id, newId)!;
  expect(copy.nameEn).toContain("Jacket");
  expect(copy.visible).toBe(false);
  expect(copy.variants.map((v) => [v.size, v.stock])).toEqual([["M", 3], ["L", 1]]);
  expect(copy.images.map((i) => i.pathBase)).toEqual(["1/x"]);
  expect((await post(e, `/admin/products/${e.foreign}/duplicate`)).status).toBe(404);
});

test("stock page updates many sizes at once, ignoring other stores' sizes", async () => {
  const e = await setup("staff");
  expect((await request(e.app, "/admin/stock", { headers: { cookie: e.cookie } }, "alpha.localhost")).status).toBe(200);
  const p = getProduct(e.db, e.s.id, e.id)!;
  const fv = getProduct(e.db, e.b.id, e.foreign)!.variants[0];
  await post(e, "/admin/stock", { [`v_${p.variants[0].id}`]: "10", [`v_${p.variants[1].id}`]: "0", [`v_${fv.id}`]: "99" });
  expect(getProduct(e.db, e.s.id, e.id)!.variants.map((v) => v.stock)).toEqual([10, 0]);
  expect(getProduct(e.db, e.b.id, e.foreign)!.variants[0].stock).toBe(1);
});

test("pinning a product moves it to the front of the shop", async () => {
  const e = await setup();
  const later = createProduct(e.db, e.s.id, { categoryId: null, nameAr: "ب", nameEn: "Newer", descAr: "", descEn: "", price: 1000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "", stock: 1 }] });
  expect(listProducts(e.db, e.s.id, { visibleOnly: true })[0].id).toBe(later);
  await post(e, `/admin/products/${e.id}/pin`);
  expect(listProducts(e.db, e.s.id, { visibleOnly: true })[0].id).toBe(e.id);
});

test("product photos are cropped to the same 4:5 shape; logos are not", async () => {
  const square = await sharp({ create: { width: 900, height: 900, channels: 3, background: "#884422" } }).jpeg().toBuffer();
  const { pathBase } = await saveUpload(1, new Blob([square]), { crop45: true });
  const m = await sharp(join(uploadDir(), `${pathBase}-800.webp`)).metadata();
  expect(m.width).toBe(800);
  expect(m.height).toBe(1000);
  const { pathBase: logo } = await saveUpload(1, new Blob([square]));
  const lm = await sharp(join(uploadDir(), `${logo}-800.webp`)).metadata();
  expect(lm.height).toBe(800);
});

test("clean-demo removes sample orders, messages and the demo staff login only", async () => {
  const e = await setup();
  createZone(e.db, e.s.id, { cityAr: "بيت جالا", cityEn: "Beit Jala", fee: 1000 });
  await seedDemoActivity(e.db, e.s.id, { staffEmail: "staff@alpha.local", staffPassword: "staff-pass-123" });
  e.db.query("INSERT INTO messages (store_id, name, phone, body) VALUES (?, 'Real', '1', 'real message')").run(e.s.id);
  const r = cleanDemo(e.db, "alpha");
  expect(r.orders).toBeGreaterThan(0);
  expect((e.db.query("SELECT COUNT(*) n FROM orders WHERE store_id = ?").get(e.s.id) as any).n).toBe(0);
  expect((e.db.query("SELECT body FROM messages WHERE store_id = ?").all(e.s.id) as any[]).map((m) => m.body)).toEqual(["real message"]);
  expect(e.db.query("SELECT id FROM users WHERE email = 'staff@alpha.local'").get()).toBeNull();
  expect(e.db.query("SELECT id FROM users WHERE email = 'o@a.ps'").get()).not.toBeNull();
});
