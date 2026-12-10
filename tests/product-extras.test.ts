import { test, expect } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeTestDb, makeStore, request } from "./helpers";
import { createApp } from "../src/server";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { createProduct, getProduct } from "../src/catalog/products";
import { setPageContent } from "../src/catalog/content";

process.env.UPLOAD_DIR = mkdtempSync(join(tmpdir(), "pex-"));

async function setup() {
  const db = makeTestDb();
  const s = makeStore(db, { slug: "alpha", name: "Alpha" });
  const other = makeStore(db, { slug: "beta", name: "Beta" });
  const mk = (en: string, variants = [{ size: "M", color: "", stock: 2 }]) => createProduct(db, s.id, { categoryId: null, nameAr: en, nameEn: en, descAr: "", descEn: "", price: 10000, oldPrice: null, saleEndsAt: null, visible: true, variants });
  const jacket = mk("Jacket", [{ size: "M", color: "", stock: 2 }, { size: "L", color: "", stock: 0 }]);
  const trousers = mk("Trousers");
  const belt = mk("Belt");
  const foreign = createProduct(db, other.id, { categoryId: null, nameAr: "x", nameEn: "Foreign", descAr: "", descEn: "", price: 1, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "", color: "", stock: 1 }] });
  const uid = await createUser(db, { storeId: s.id, email: "o@a.ps", password: "long-password", role: "owner" });
  const sess = createSession(db, uid);
  return { db, s, app: createApp(db), jacket, trousers, belt, foreign, cookie: sessionCookie(sess.id).split(";")[0], csrf: sess.csrf };
}
const form = (o: Record<string, string | string[]>) => { const fd = new FormData(); for (const [k, v] of Object.entries(o)) for (const x of [v].flat()) fd.append(k, x); return fd; };

test("shopper asks to be told when a sold-out size is back; owner sees the request", async () => {
  const e = await setup();
  const page = await (await request(e.app, `/store/${e.jacket}?lang=en`, {}, "alpha.localhost")).text();
  expect(page).toContain(`action="/store/${e.jacket}/notify"`);
  const res = await request(e.app, `/store/${e.jacket}/notify`, { method: "POST", body: form({ size: "L", phone: "0591234567" }) }, "alpha.localhost");
  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toContain("notify=1");
  const bad = await request(e.app, `/store/${e.jacket}/notify`, { method: "POST", body: form({ size: "L", phone: "12" }) }, "alpha.localhost");
  expect(bad.headers.get("location")).toContain("notify=0");
  const edit = await (await request(e.app, `/admin/products/${e.jacket}/edit`, { headers: { cookie: e.cookie } }, "alpha.localhost")).text();
  expect(edit).toContain("591234567");
  expect(edit).toContain("wa.me/970591234567");
});

test("owner picks pieces for Complete the look; other stores' pieces are ignored", async () => {
  const e = await setup();
  const p = getProduct(e.db, e.s.id, e.jacket)!;
  const res = await request(e.app, `/admin/products/${e.jacket}/edit`, { method: "POST", headers: { cookie: e.cookie }, body: form({ _csrf: e.csrf, nameAr: "Jacket", nameEn: "Jacket", price: "100", v_size: ["M", "L"], v_color: ["", ""], v_stock: ["2", "0"], visible: "1", pairs_present: "1", pairs: [String(e.trousers), String(e.belt), String(e.foreign), String(e.jacket)] }) }, "alpha.localhost");
  expect([302, 303]).toContain(res.status);
  expect(getProduct(e.db, e.s.id, e.jacket)!.pairs).toEqual([e.trousers, e.belt]);
  const page = await (await request(e.app, `/store/${e.jacket}?lang=en`, {}, "alpha.localhost")).text();
  expect(page).toContain("complete-look");
  expect(page).toContain(`/store/${e.trousers}`);
  expect(page).not.toContain("Foreign");
  void p;
});

test("size guide shows the store's own measurements, and the phone buy bar is on product pages", async () => {
  const e = await setup();
  setPageContent(e.db, e.s.id, "size_guide", "", "Size | Chest (cm) | Length (cm)\nM | 100 | 72\nL | 106 | 74");
  const page = await (await request(e.app, `/store/${e.jacket}?lang=en`, {}, "alpha.localhost")).text();
  expect(page).toContain("data-size-guide");
  expect(page).toContain("<td>106</td>");
  expect(page).toContain("data-buybar");
});

test("staff never see the phone numbers of shoppers waiting for a piece", async () => {
  const e = await setup();
  const { createUser, createSession, sessionCookie } = await import("../src/auth/session");
  await request(e.app, `/store/${e.jacket}/notify`, { method: "POST", body: form({ size: "L", phone: "0591234567" }) }, "alpha.localhost");
  const sid = await createUser(e.db, { storeId: e.s.id, email: "staff@a.ps", password: "long-password", role: "owner", access: "staff" });
  const ss = createSession(e.db, sid);
  const html = await (await request(e.app, `/admin/products/${e.jacket}/edit`, { headers: { cookie: sessionCookie(ss.id).split(";")[0] } }, "alpha.localhost")).text();
  expect(html).not.toContain("591234567");
  const owner = await (await request(e.app, `/admin/products/${e.jacket}/edit`, { headers: { cookie: e.cookie } }, "alpha.localhost")).text();
  expect(owner).toContain("591234567");
});
