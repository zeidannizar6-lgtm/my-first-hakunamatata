import { test, expect, beforeEach } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { makeTestDb, makeStore, request, type App } from "./helpers";
import { createApp } from "../src/server";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { resetLoginLimits } from "../src/auth/ratelimit";
import { createProduct, getProduct, type ProductInput } from "../src/catalog/products";
import { createZone, listZones } from "../src/orders/zones";
import { placeOrder } from "../src/orders/checkout";
import type { Database } from "bun:sqlite";
import type { Store } from "../src/types";

process.env.UPLOAD_DIR = mkdtempSync(join(tmpdir(), "adm-"));

function input(over: Partial<ProductInput> = {}): ProductInput {
  return { categoryId: null, nameAr: "فستان", nameEn: "Dress", descAr: "", descEn: "", price: 10000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "", stock: 3 }], ...over };
}

type Env = { db: Database; app: App; a: Store; b: Store; cookieA: string; csrfA: string; hostA: string };

async function setup(): Promise<Env> {
  const db = makeTestDb();
  const a = makeStore(db, { slug: "alpha", name: "Alpha" });
  const b = makeStore(db, { slug: "beta", name: "Beta" });
  const uid = await createUser(db, { storeId: a.id, email: "owner@alpha.ps", password: "correct-horse", role: "owner" });
  const s = createSession(db, uid);
  return { db, app: createApp(db), a, b, cookieA: sessionCookie(s.id).split(";")[0], csrfA: s.csrf, hostA: "alpha.localhost" };
}

function post(env: Env, path: string, fields: Record<string, string | Blob>, opts: { csrf?: string | null; host?: string } = {}) {
  const fd = new FormData();
  if (opts.csrf !== null) fd.set("_csrf", opts.csrf ?? env.csrfA);
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return request(env.app, path, { method: "POST", body: fd, headers: { cookie: env.cookieA } }, opts.host ?? env.hostA);
}
function get(env: Env, path: string, host?: string) {
  return request(env.app, path, { headers: { cookie: env.cookieA } }, host ?? env.hostA);
}

beforeEach(() => resetLoginLimits());

test("unauthenticated /admin redirects to login", async () => {
  const { app } = await setup();
  const res = await request(app, "/admin", {}, "alpha.localhost");
  expect(res.status).toBe(302);
  expect(res.headers.get("location")).toBe("/admin/login");
  expect((await request(app, "/admin/login", {}, "alpha.localhost")).status).toBe(200);
});

test("login with correct password sets a session; wrong password fails", async () => {
  const { app } = await setup();
  const login = (pw: string) => {
    const fd = new FormData(); fd.set("email", "owner@alpha.ps"); fd.set("password", pw);
    return request(app, "/admin/login", { method: "POST", body: fd }, "alpha.localhost");
  };
  const bad = await login("nope");
  expect(bad.status).toBe(401);
  const ok = await login("correct-horse");
  expect(ok.status).toBe(303);
  expect(ok.headers.get("set-cookie")).toContain("sid=");
});

test("owner of alpha cannot log into beta's panel", async () => {
  const { app } = await setup();
  const fd = new FormData(); fd.set("email", "owner@alpha.ps"); fd.set("password", "correct-horse");
  const res = await request(app, "/admin/login", { method: "POST", body: fd }, "beta.localhost");
  expect(res.status).toBe(401);
});

test("dashboard shows store name and new order count", async () => {
  const env = await setup();
  const res = await get(env, "/admin");
  expect(res.status).toBe(200);
  expect(await res.text()).toContain("Alpha");
});

test("POST without valid _csrf returns 403", async () => {
  const env = await setup();
  const res = await post(env, "/admin/products/new", { nameAr: "x", price: "10" }, { csrf: "wrong" });
  expect(res.status).toBe(403);
});

test("create product via form then appears on /store", async () => {
  const env = await setup();
  const res = await post(env, "/admin/products/new", {
    nameAr: "معطف أسود", nameEn: "Black coat", price: "180", oldPrice: "", descAr: "", descEn: "", visible: "1",
    "v_size": "S", "v_color": "black", "v_stock": "2",
  });
  expect(res.status).toBe(303);
  const loc = res.headers.get("location")!;
  expect(loc).toMatch(/^\/admin\/products\/\d+\/edit/);
  const store = await (await request(env.app, "/store?lang=en", {}, env.hostA)).text();
  expect(store).toContain("Black coat");
  expect(store).toContain("₪180");
});

test("product form validation: missing name or bad price returns 400", async () => {
  const env = await setup();
  expect((await post(env, "/admin/products/new", { nameAr: "", nameEn: "", price: "10" })).status).toBe(400);
  expect((await post(env, "/admin/products/new", { nameAr: "x", price: "abc" })).status).toBe(400);
});

test("owner A GET /admin/products/<B id>/edit → 404", async () => {
  const env = await setup();
  const bid = createProduct(env.db, env.b.id, input());
  expect((await get(env, `/admin/products/${bid}/edit`)).status).toBe(404);
  expect((await post(env, `/admin/products/${bid}/delete`, {})).status).toBe(404);
  expect(getProduct(env.db, env.b.id, bid)).not.toBeNull();
});

test("image upload attaches photo; non-image shows error", async () => {
  const env = await setup();
  const id = createProduct(env.db, env.a.id, input());
  const jpg = await sharp({ create: { width: 900, height: 1100, channels: 3, background: "#333" } }).jpeg().toBuffer();
  const ok = await post(env, `/admin/products/${id}/images`, { photos: new File([jpg], "a.jpg", { type: "image/jpeg" }) });
  expect(ok.status).toBe(303);
  expect(getProduct(env.db, env.a.id, id)!.images.length).toBe(1);
  const bad = await post(env, `/admin/products/${id}/images`, { photos: new File(["x"], "a.txt") });
  expect(bad.status).toBe(303);
  expect(bad.headers.get("location")).toContain("err=upload.not_image");
  expect(getProduct(env.db, env.a.id, id)!.images.length).toBe(1);
});

test("owner A POST status to B order → 404", async () => {
  const env = await setup();
  const z = createZone(env.db, env.b.id, { cityAr: "x", cityEn: "x", fee: 0 });
  const pid = createProduct(env.db, env.b.id, input());
  const vid = getProduct(env.db, env.b.id, pid)!.variants[0].id;
  const r = placeOrder(env.db, env.b.id, { items: [{ variantId: vid, qty: 1 }], name: "n", phone: "0591234567", zoneId: z, address: "a", notes: "", payment: "cod" });
  if (!r.ok) throw new Error("setup");
  expect((await post(env, `/admin/orders/${r.order.id}/status`, { status: "confirmed" })).status).toBe(404);
  expect((await get(env, `/admin/orders/${r.order.id}`)).status).toBe(404);
});

test("status change to cancelled restores stock once", async () => {
  const env = await setup();
  const z = createZone(env.db, env.a.id, { cityAr: "x", cityEn: "x", fee: 0 });
  const pid = createProduct(env.db, env.a.id, input());
  const vid = getProduct(env.db, env.a.id, pid)!.variants[0].id;
  const r = placeOrder(env.db, env.a.id, { items: [{ variantId: vid, qty: 2 }], name: "n", phone: "0591234567", zoneId: z, address: "a", notes: "", payment: "cod" });
  if (!r.ok) throw new Error("setup");
  expect(getProduct(env.db, env.a.id, pid)!.variants[0].stock).toBe(1);
  expect((await post(env, `/admin/orders/${r.order.id}/status`, { status: "confirmed" })).status).toBe(303);
  expect((await post(env, `/admin/orders/${r.order.id}/status`, { status: "cancelled" })).status).toBe(303);
  expect(getProduct(env.db, env.a.id, pid)!.variants[0].stock).toBe(3);
  await post(env, `/admin/orders/${r.order.id}/status`, { status: "cancelled" });
  await post(env, `/admin/orders/${r.order.id}/status`, { status: "new" });
  expect(getProduct(env.db, env.a.id, pid)!.variants[0].stock).toBe(3);
  expect((await post(env, `/admin/orders/${r.order.id}/status`, { status: "bogus" })).status).toBe(400);
});

test("settings zone fee change affects checkout total", async () => {
  const env = await setup();
  const res = await post(env, "/admin/settings", {
    name: "Alpha", whatsapp: "0591234567", phone: "", instagram: "alpha.boutique", addressAr: "الخليل", addressEn: "Hebron",
    mapUrl: "", hoursAr: "", hoursEn: "", defaultLocale: "ar",
    zone_ar: "الخليل", zone_en: "Hebron", zone_fee: "15",
  });
  expect(res.status).toBe(303);
  const zones = listZones(env.db, env.a.id);
  expect(zones.length).toBe(1);
  expect(zones[0].fee).toBe(1500);
  const pid = createProduct(env.db, env.a.id, input());
  const vid = getProduct(env.db, env.a.id, pid)!.variants[0].id;
  const r = placeOrder(env.db, env.a.id, { items: [{ variantId: vid, qty: 1 }], name: "n", phone: "0591234567", zoneId: zones[0].id, address: "a", notes: "", payment: "cod" });
  expect(r.ok && r.order.total).toBe(11500);
});

test("settings rejects javascript: map url", async () => {
  const env = await setup();
  await post(env, "/admin/settings", { name: "Alpha", whatsapp: "", mapUrl: "javascript:alert(1)", defaultLocale: "ar" });
  const body = await (await request(env.app, "/contact", {}, env.hostA)).text();
  expect(body).not.toContain("javascript:");
});

test("sales page applies a percentage discount to selected products", async () => {
  const env = await setup();
  const id = createProduct(env.db, env.a.id, input({ price: 20000 }));
  const res = await post(env, "/admin/sales", { action: "apply", percent: "25", product: String(id), endsAt: "" });
  expect(res.status).toBe(303);
  const p = getProduct(env.db, env.a.id, id)!;
  expect(p.price).toBe(15000);
  expect(p.oldPrice).toBe(20000);
});

test("all admin pages render for the owner", async () => {
  const env = await setup();
  createProduct(env.db, env.a.id, input());
  for (const path of ["/admin", "/admin/products", "/admin/products/new", "/admin/orders", "/admin/sales", "/admin/pages", "/admin/messages", "/admin/settings", "/admin/categories", "/admin?lang=en"]) {
    const res = await get(env, path);
    expect(res.status, path).toBe(200);
  }
});

test("pages editor saves hero title shown on home", async () => {
  const env = await setup();
  await post(env, "/admin/pages", { hero_title_ar: "تشكيلة الشتاء", hero_title_en: "Winter edit", hero_subtitle_ar: "", hero_subtitle_en: "", home_intro_ar: "", home_intro_en: "", about_body_ar: "", about_body_en: "" });
  expect(await (await request(env.app, "/?lang=en", {}, env.hostA)).text()).toContain("Winter edit");
});

test("logout destroys the session", async () => {
  const env = await setup();
  await post(env, "/admin/logout", {});
  expect((await get(env, "/admin")).status).toBe(302);
});

test("owner can tag a photo with a color; other store's photo is refused", async () => {
  const env = await setup();
  const id = createProduct(env.db, env.a.id, input({ variants: [{ size: "M", color: "black", stock: 1 }, { size: "M", color: "brown", stock: 1 }] }));
  const jpg = await sharp({ create: { width: 500, height: 600, channels: 3, background: "#333" } }).jpeg().toBuffer();
  await post(env, `/admin/products/${id}/images`, { photos: new File([jpg], "a.jpg", { type: "image/jpeg" }) });
  const img = getProduct(env.db, env.a.id, id)!.images[0];
  const res = await post(env, `/admin/products/${id}/images/${img.id}/color`, { color: "brown" });
  expect(res.status).toBe(303);
  expect(getProduct(env.db, env.a.id, id)!.images[0].color).toBe("brown");
  const edit = await (await get(env, `/admin/products/${id}/edit`)).text();
  expect(edit).toContain(`action="/admin/products/${id}/images/${img.id}/color"`);
  const bid = createProduct(env.db, env.b.id, input());
  expect((await post(env, `/admin/products/${bid}/images/${img.id}/color`, { color: "x" })).status).toBe(404);
});
