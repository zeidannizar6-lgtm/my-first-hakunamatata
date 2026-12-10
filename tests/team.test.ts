import { test, expect, beforeEach } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeTestDb, makeStore, request, type App } from "./helpers";
import { createApp } from "../src/server";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { resetLoginLimits } from "../src/auth/ratelimit";
import { createProduct, getProduct } from "../src/catalog/products";
import { resolveStore } from "../src/stores/resolve";
const getStoreBySlug = (db: Database, slug: string) => resolveStore(db, `${slug}.localhost`);
import type { Database } from "bun:sqlite";
import type { Store } from "../src/types";

process.env.UPLOAD_DIR = mkdtempSync(join(tmpdir(), "team-"));
beforeEach(() => resetLoginLimits());

type Who = { cookie: string; csrf: string };
type Env = { db: Database; app: App; a: Store; b: Store; owner: Who; staff: Who };

async function login(db: Database, uid: number): Promise<Who> {
  const s = createSession(db, uid);
  return { cookie: sessionCookie(s.id).split(";")[0], csrf: s.csrf };
}

async function setup(): Promise<Env> {
  const db = makeTestDb();
  const a = makeStore(db, { slug: "alpha", name: "Alpha" });
  const b = makeStore(db, { slug: "beta", name: "Beta" });
  const ownerId = await createUser(db, { storeId: a.id, email: "owner@alpha.ps", password: "correct-horse", role: "owner" });
  const staffId = await createUser(db, { storeId: a.id, email: "staff@alpha.ps", password: "staff-pass-1", role: "owner", access: "staff" });
  return { db, app: createApp(db), a, b, owner: await login(db, ownerId), staff: await login(db, staffId) };
}

const get = (env: Env, who: Who, path: string, host = "alpha.localhost") => request(env.app, path, { headers: { cookie: who.cookie } }, host);
function post(env: Env, who: Who, path: string, fields: Record<string, string>, host = "alpha.localhost") {
  const fd = new FormData();
  fd.set("_csrf", who.csrf);
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return request(env.app, path, { method: "POST", body: fd, headers: { cookie: who.cookie } }, host);
}
const product = (env: Env) => createProduct(env.db, env.a.id, { categoryId: null, nameAr: "قميص", nameEn: "Shirt", descAr: "", descEn: "", price: 9000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "", stock: 2 }] });

test("staff can open the products area", async () => {
  const env = await setup();
  expect((await get(env, env.staff, "/admin/products")).status).toBe(200);
  expect((await get(env, env.staff, "/admin/products/new")).status).toBe(200);
  const id = product(env);
  expect((await get(env, env.staff, `/admin/products/${id}/edit`)).status).toBe(200);
});

test("staff landing page is the products list", async () => {
  const env = await setup();
  const res = await get(env, env.staff, "/admin");
  expect([302, 303]).toContain(res.status);
  expect(res.headers.get("location")).toBe("/admin/products");
});

test("staff is refused every owner-only page", async () => {
  const env = await setup();
  for (const path of ["/admin/orders", "/admin/settings", "/admin/design", "/admin/team", "/admin/pages", "/admin/sales", "/admin/messages", "/admin/ai", "/admin/categories", "/admin/reports", "/admin/customers", "/admin/reports/orders.csv", "/admin/reports/customers.csv"]) {
    const res = await get(env, env.staff, path);
    expect([302, 303, 403]).toContain(res.status);
    expect(await res.text()).not.toContain("<h1>");
  }
});

test("staff can create a product and change stock, but not delete it", async () => {
  const env = await setup();
  const res = await post(env, env.staff, "/admin/products/new", { nameAr: "بنطلون", nameEn: "Trousers", price: "120", "v_size": "L", "v_color": "", "v_stock": "4", visible: "1" });
  expect([302, 303]).toContain(res.status);
  const id = Number(res.headers.get("location")!.match(/products\/(\d+)/)![1]);
  expect(getProduct(env.db, env.a.id, id)!.variants[0].stock).toBe(4);
  const del = await post(env, env.staff, `/admin/products/${id}/delete`, {});
  expect([302, 303, 403]).toContain(del.status);
  expect(getProduct(env.db, env.a.id, id)).not.toBeNull();
});

test("staff of alpha cannot reach beta's panel", async () => {
  const env = await setup();
  const res = await get(env, env.staff, "/admin/products", "beta.localhost");
  expect([302, 303]).toContain(res.status);
});

test("staff menu only shows products", async () => {
  const env = await setup();
  const html = await (await get(env, env.staff, "/admin/products")).text();
  expect(html).not.toContain('href="/admin/orders"');
  expect(html).not.toContain('href="/admin/settings"');
});

test("owner adds a staff login on the team page, then removes it", async () => {
  const env = await setup();
  expect((await get(env, env.owner, "/admin/team")).status).toBe(200);
  const res = await post(env, env.owner, "/admin/team", { email: "new@alpha.ps", password: "long-enough-1" });
  expect([302, 303]).toContain(res.status);
  const row = env.db.query("SELECT id, access, store_id FROM users WHERE email = 'new@alpha.ps'").get() as any;
  expect(row.access).toBe("staff");
  expect(row.store_id).toBe(env.a.id);
  const short = await post(env, env.owner, "/admin/team", { email: "x@alpha.ps", password: "short" });
  expect(short.status).toBe(400);
  await post(env, env.owner, `/admin/team/${row.id}/delete`, {});
  expect(env.db.query("SELECT id FROM users WHERE email = 'new@alpha.ps'").get()).toBeNull();
});

test("owner cannot remove their own login or another store's user from the team page", async () => {
  const env = await setup();
  const own = env.db.query("SELECT id FROM users WHERE email = 'owner@alpha.ps'").get() as any;
  await post(env, env.owner, `/admin/team/${own.id}/delete`, {});
  expect(env.db.query("SELECT id FROM users WHERE id = ?").get(own.id)).not.toBeNull();
  const otherId = await createUser(env.db, { storeId: env.b.id, email: "s@beta.ps", password: "whatever-1", role: "owner", access: "staff" });
  const res = await post(env, env.owner, `/admin/team/${otherId}/delete`, {});
  expect(res.status).toBe(404);
  expect(env.db.query("SELECT id FROM users WHERE id = ?").get(otherId)).not.toBeNull();
});

test("owner changes colors, fonts and corners on the design page; storefront uses them", async () => {
  const env = await setup();
  expect((await get(env, env.owner, "/admin/design")).status).toBe(200);
  const res = await post(env, env.owner, "/admin/design", {
    name: "Alpha Store", primary: "#112233", accent: "#aa3344", bg: "#fafafa", text: "#101010",
    fontHeading: "cardo", fontBody: "dmsans", fontArHeading: "amiri", fontArBody: "plexar", radius: "round", heroStyle: "split",
  });
  expect([302, 303]).toContain(res.status);
  const s = getStoreBySlug(env.db, "alpha")!;
  expect(s.name).toBe("Alpha Store");
  expect(s.theme.primary).toBe("#112233");
  expect(s.theme.radius).toBe("round");
  expect(s.theme.heroStyle).toBe("split");
  const home = await (await request(env.app, "/", {}, "alpha.localhost")).text();
  expect(home).toContain("#112233");
  expect(home).toContain("hero-split");
});

test("design page ignores bad values instead of breaking the site", async () => {
  const env = await setup();
  await post(env, env.owner, "/admin/design", { name: "", primary: "red;}</style><script>", accent: "#aa3344", bg: "#fafafa", text: "#101010", fontHeading: "comic", fontBody: "dmsans", fontArHeading: "amiri", fontArBody: "plexar", radius: "huge", heroStyle: "full" });
  const s = getStoreBySlug(env.db, "alpha")!;
  expect(s.name).toBe("Alpha");
  expect(s.theme.primary).not.toContain("<");
  expect(["sharp", "soft", "round"]).toContain(s.theme.radius);
});

test("owner dashboard shows a sales chart and quick stats", async () => {
  const env = await setup();
  const html = await (await get(env, env.owner, "/admin")).text();
  expect(html).toContain('class="a-chart"');
  expect(html).toContain("a-stat");
});

test("pages editor saves FAQ lines shown on the contact page", async () => {
  const env = await setup();
  const res = await post(env, env.owner, "/admin/pages", { faq_ar: "", faq_en: "Do you ship abroad? | Not yet, only locally." });
  expect([302, 303]).toContain(res.status);
  const page = await (await request(env.app, "/contact?lang=en", {}, "alpha.localhost")).text();
  expect(page).toContain("Do you ship abroad?");
  expect(page).toContain("Not yet, only locally.");
});

test("owner renames and reorders categories; other store's category is refused", async () => {
  const env = await setup();
  const { createCategory, listCategories } = await import("../src/catalog/products");
  const a = createCategory(env.db, env.a.id, { nameAr: "قمصان", nameEn: "Shirts" });
  const b = createCategory(env.db, env.a.id, { nameAr: "جاكيتات", nameEn: "Jackets" });
  const res = await post(env, env.owner, `/admin/categories/${b}`, { nameAr: "معاطف", nameEn: "Coats", sort: "0" });
  expect([302, 303]).toContain(res.status);
  await post(env, env.owner, `/admin/categories/${a}`, { nameAr: "قمصان", nameEn: "Shirts", sort: "5" });
  const cats = listCategories(env.db, env.a.id);
  expect(cats[0].nameEn).toBe("Coats");
  expect(cats[1].nameEn).toBe("Shirts");
  const other = createCategory(env.db, env.b.id, { nameAr: "س", nameEn: "B" });
  expect((await post(env, env.owner, `/admin/categories/${other}`, { nameAr: "x", nameEn: "x", sort: "0" })).status).toBe(404);
  expect(listCategories(env.db, env.b.id)[0].nameEn).toBe("B");
});

test("store promises (home strip and product page) come from the pages editor", async () => {
  const env = await setup();
  await post(env, env.owner, "/admin/pages", { promises_ar: "", promises_en: "Free alterations | On every suit\nSame-day pickup | Order before noon" });
  const home = await (await request(env.app, "/?lang=en", {}, "alpha.localhost")).text();
  expect(home).toContain("Free alterations");
  expect(home).toContain("Order before noon");
  const id = product(env);
  const p = await (await request(env.app, `/store/${id}?lang=en`, {}, "alpha.localhost")).text();
  expect(p).toContain("Same-day pickup");
});
