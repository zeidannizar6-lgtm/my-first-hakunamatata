// Walks every route the shop server knows and checks the locks on each one, so a new page can't
// ship without them: logged-out visitors, another shop's owner, staff, and forged forms are all refused.
import { test, expect } from "bun:test";
import { readFileSync } from "fs";
import { makeStore, request } from "./helpers";
import { setup } from "./round4-helpers";
import { createUser, createSession, sessionCookie } from "../src/auth/session";

const src = readFileSync(new URL("../src/server.ts", import.meta.url), "utf8");
const block = src.slice(src.indexOf("export function storeRouter"), src.indexOf("const SECURITY_HEADERS"));
const routes = [...block.matchAll(/\.(get|post)\("([^"]+)"/g)].map(([, m, p]) => ({ method: m.toUpperCase(), path: p.replace(/:id\b/g, "1").replace(/:[a-zA-Z]+/g, "x") }));
// pages anyone may open or send: the login flow
const PUBLIC_ADMIN = /^\/admin\/(login|logout|forgot|reset)/;
const adminRoutes = routes.filter((r) => r.path.startsWith("/admin") && !PUBLIC_ADMIN.test(r.path));

async function env2() {
  const env = await setup();
  const other = makeStore(env.db, { slug: "beta", name: "Beta" });
  const otherOwner = createSession(env.db, await createUser(env.db, { storeId: other.id, email: "o@beta.ps", password: "correct-horse", role: "owner" }));
  const staff = createSession(env.db, await createUser(env.db, { storeId: env.store.id, email: "s@alpha.ps", password: "correct-horse", role: "owner", access: "staff" }));
  return { ...env, otherCookie: sessionCookie(otherOwner.id).split(";")[0], otherCsrf: otherOwner.csrf, staffCookie: sessionCookie(staff.id).split(";")[0], staffCsrf: staff.csrf };
}
const send = (env: any, r: { method: string; path: string }, cookie?: string, csrf?: string) => {
  const init: RequestInit = { method: r.method, headers: cookie ? { cookie } : {} };
  if (r.method === "POST") { const fd = new FormData(); if (csrf) fd.set("_csrf", csrf); fd.set("x", "1"); init.body = fd; }
  return request(env.app, r.path, init, "alpha.localhost");
};

test("the route list was read, and the real owner gets in (so the checks below test real pages)", async () => {
  expect(adminRoutes.length).toBeGreaterThan(60);
  const env = await env2();
  let ok = 0;
  for (const r of adminRoutes.filter((x) => x.method === "GET" && !x.path.includes("/1") && !x.path.includes("/x"))) if ((await send(env, r, env.owner.cookie)).status === 200) ok++;
  expect(ok).toBeGreaterThan(25);
});

test("no panel page or action works for someone who isn't logged in", async () => {
  const env = await env2();
  const leaks: string[] = [];
  for (const r of adminRoutes) {
    const res = await send(env, r);
    const loc = res.headers.get("location") ?? "";
    const refused = [401, 403, 404, 405].includes(res.status) || (res.status >= 300 && res.status < 400 && loc.includes("/admin/login"));
    if (!refused) leaks.push(`${r.method} ${r.path} → ${res.status} ${loc}`);
  }
  expect(leaks).toEqual([]);
});

test("another shop's owner can't open or change anything in this shop's panel", async () => {
  const env = await env2();
  const leaks: string[] = [];
  for (const r of adminRoutes) {
    const res = await send(env, r, env.otherCookie, env.otherCsrf);
    if (res.status === 200 || (r.method === "POST" && res.status >= 300 && res.status < 400 && !(res.headers.get("location") ?? "").includes("/admin/login"))) leaks.push(`${r.method} ${r.path} → ${res.status}`);
  }
  expect(leaks).toEqual([]);
});

test("every panel form is refused without its security code, even for the real owner", async () => {
  const env = await env2();
  const leaks: string[] = [];
  for (const r of adminRoutes.filter((x) => x.method === "POST")) {
    const res = await send(env, r, env.owner.cookie);
    if (res.status !== 403 && res.status !== 404) leaks.push(`${r.path} → ${res.status}`);
    const wrong = await send(env, r, env.owner.cookie, "x".repeat(env.owner.csrf.length));
    if (wrong.status !== 403 && wrong.status !== 404) leaks.push(`${r.path} (wrong code) → ${wrong.status}`);
  }
  expect(leaks).toEqual([]);
});

test("staff can't open the owner-only pages", async () => {
  const env = await env2();
  const ownerOnly = ["/admin/settings", "/admin/design", "/admin/team", "/admin/payments", "/admin/ai", "/admin/reports", "/admin/customers", "/admin/gift-cards", "/admin/credits", "/admin/pages", "/admin/codes"];
  const leaks: string[] = [];
  for (const p of ownerOnly) {
    const res = await send(env, { method: "GET", path: p }, env.staffCookie);
    if (res.status === 200) leaks.push(p);
  }
  expect(leaks).toEqual([]);
});

test("files outside the uploads folder can't be read through it", async () => {
  const env = await env2();
  for (const p of ["/uploads/../src/server.ts", "/uploads/%2e%2e/src/server.ts", "/uploads/..%2fpackage.json", "/assets/../src/server.ts", "/assets/%2e%2e%2fsrc%2fserver.ts", "/uploads/../../etc/passwd"]) {
    const res = await request(env.app, p, {}, "alpha.localhost");
    const body = await res.text();
    expect(body).not.toContain("createApp");
    expect(body).not.toContain("root:");
  }
});

test("pages carry the safety headers and the login cookie can't be read by scripts", async () => {
  const env = await env2();
  const res = await request(env.app, "/", {}, "alpha.localhost");
  expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'self'");
  expect(sessionCookie("abc")).toMatch(/HttpOnly/i);
  expect(sessionCookie("abc")).toMatch(/SameSite=(Lax|Strict)/i);
});

// ---------- the operator panel (admin.localhost) ----------
const opSrc = ["../src/pages/operator/operator.ts", "../src/pages/operator/manage-pages.ts"].map((f) => readFileSync(new URL(f, import.meta.url), "utf8")).join("\n");
const opRoutes = [...new Set([...opSrc.matchAll(/\.(get|post)\("(\/[^"]*)"/g)].map(([, m, p]) => `${m.toUpperCase()} ${p.replace(/:[a-zA-Z]+/g, "1")}`))]
  .map((x) => ({ method: x.split(" ")[0], path: x.split(" ")[1] })).filter((r) => r.path !== "/login");

test("no operator page or action works for a logged-out visitor or a shop owner", async () => {
  const env = await env2();
  expect(opRoutes.length).toBeGreaterThan(20);
  const leaks: string[] = [];
  for (const r of opRoutes) {
    for (const who of [undefined, env.owner.cookie]) {
      const init: RequestInit = { method: r.method, headers: who ? { cookie: who } : {} };
      if (r.method === "POST") { const fd = new FormData(); fd.set("_csrf", env.owner.csrf); init.body = fd; }
      const res = await request(env.app, r.path, init, "admin.localhost");
      const loc = res.headers.get("location") ?? "";
      const refused = [401, 403, 404, 405].includes(res.status) || (res.status >= 300 && res.status < 400 && loc.includes("/login"));
      if (!refused) leaks.push(`${who ? "owner" : "anon"} ${r.method} ${r.path} → ${res.status} ${loc}`);
    }
  }
  expect(leaks).toEqual([]);
});

// ---------- nasty text from owners and customers never becomes code on a page ----------
import { createProduct } from "../src/catalog/products";
import { placeOrder } from "../src/orders/checkout";
import { addReview } from "../src/catalog/reviews";
import { setPageContent } from "../src/catalog/content";
import { saveCollection } from "../src/catalog/collections";
import { createGiftCard } from "../src/orders/giftcards";
import { createProduct as cp2, createCategory } from "../src/catalog/products";
import { createCode } from "../src/orders/codes";
import { createSitePage } from "../src/catalog/site-pages";
import { createZone } from "../src/orders/zones";

test("text with HTML or script in it is shown as text everywhere it appears", async () => {
  const env = await env2();
  const X = `"><img src=x onerror=alert(1)><script>alert(2)</script>`;
  const db = env.db, sid = env.store.id;
  const pid = createProduct(db, sid, { categoryId: null, nameAr: X, nameEn: X, descAr: X, descEn: X, price: 10000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: X.slice(0, 20), color: X.slice(0, 20), stock: 5 }] });
  const vid = (db.query("SELECT id FROM variants WHERE product_id = ?").get(pid) as any).id;
  const r = placeOrder(db, sid, { items: [{ variantId: vid, qty: 1 }], name: X, phone: "0599123456", zoneId: env.zone, address: X, notes: X, payment: "cod" });
  expect(r).toMatchObject({ ok: true });
  addReview(db, sid, pid, { name: X, rating: 5, body: X, phone: null, approve: true });
  db.query("INSERT INTO messages (store_id, name, phone, body) VALUES (?, ?, ?, ?)").run(sid, X, "0599", X);
  setPageContent(db, sid, "home_intro", X, X);
  saveCollection(db, sid, null, { nameAr: X, nameEn: X, descAr: X, descEn: X, onHome: true, launchAt: null, hold: false, productIds: [pid], slug: "c1" });
  const gift = createGiftCard(db, sid, { amount: 10000, design: "brand", toName: X, fromName: X, message: X, buyerName: X, buyerPhone: "0599123456", status: "active", paidVia: "shop", expiresAt: null, actor: "test" }) as any;
  db.query("UPDATE stores SET theme_json = json_set(theme_json, '$.homeBlocks', json(?), '$.homeSections', json(?), '$.sectionsV', 2) WHERE id = ?")
    .run(JSON.stringify([{ id: "xss1", kind: "intro", textAr: X, textEn: X, col: "" }, { id: "xss2", kind: "features", textAr: X + " | " + X, textEn: X + " | " + X, col: "" }]), JSON.stringify(["b_xss1", "b_xss2", "collections", "features"]), sid);
  setPageContent(db, sid, "announcement", X, X);
  db.query("UPDATE stores SET settings_json = json_patch(settings_json, ?) WHERE id = ?").run(JSON.stringify({ season: "christmas-5", seasonUntil: "2099-01-01", seasonTextAr: X, seasonTextEn: X }), sid);
  const orderId = (r as any).order.id;
  const pages = ["/?lang=en", "/?lang=ar", "/store?lang=en", `/store/${pid}?lang=en`, "/store?lang=en&q=" + encodeURIComponent(X), "/collections/c1?lang=en", `/gift-cards/view/${gift.viewToken}?lang=en`];
  const admin = ["/admin", "/admin/design", "/admin/collections", "/admin/gift-cards", `/admin/gift-cards/${gift.id}`, "/admin/products", `/admin/products/${pid}`, "/admin/orders", `/admin/orders/${orderId}`, "/admin/reviews", "/admin/messages", "/admin/customers", "/admin/pages", "/admin/stock"];
  const bad: string[] = [];
  for (const p of pages) { const t = await (await request(env.app, p, {}, "alpha.localhost")).text(); if (t.includes("<img src=x") || t.includes("<script>alert")) bad.push(p); }
  for (const p of admin) { const t = await (await request(env.app, p, { headers: { cookie: env.owner.cookie } }, "alpha.localhost")).text(); if (t.includes("<img src=x") || t.includes("<script>alert")) bad.push(p); }
  expect(bad).toEqual([]);
  // and the text is really there, escaped (so the check above looked at real output)
  expect(await (await request(env.app, `/store/${pid}?lang=en`, {}, "alpha.localhost")).text()).toContain("&lt;img src=x");
  expect(await (await request(env.app, `/admin/orders/${orderId}`, { headers: { cookie: env.owner.cookie } }, "alpha.localhost")).text()).toContain("&lt;img src=x");
});

test("staff with a valid form code still can't change owner-only things", async () => {
  const env = await env2();
  const ownerOnlyPosts = adminRoutes.filter((r) => r.method === "POST" && /^\/admin\/(settings|design|team|payments|ai|gift-cards|credits|pages|site-pages|codes|reviews|collections|sales)/.test(r.path));
  expect(ownerOnlyPosts.length).toBeGreaterThan(10);
  const before = (env.db.query("SELECT theme_json t, settings_json s FROM stores WHERE id = ?").get(env.store.id) as any);
  const leaks: string[] = [];
  for (const r of ownerOnlyPosts) {
    const res = await send(env, r, env.staffCookie, env.staffCsrf);
    if (res.status === 200 || (res.status >= 300 && res.status < 400 && !(res.headers.get("location") ?? "").match(/\/admin\/(login|products)/))) leaks.push(`${r.path} → ${res.status} ${res.headers.get("location") ?? ""}`);
  }
  expect(leaks).toEqual([]);
  expect(env.db.query("SELECT theme_json t, settings_json s FROM stores WHERE id = ?").get(env.store.id)).toEqual(before);
});

test("an owner can't see or change another shop's orders, products, gift cards, messages or pages by guessing their numbers", async () => {
  const env = await env2();
  const db = env.db;
  const beta = (db.query("SELECT id FROM stores WHERE slug = 'beta'").get() as any).id;
  // beta's things get number 1 in every table; alpha has none of its own
  const cat = createCategory(db, beta, { nameAr: "ب", nameEn: "B" });
  const pid = cp2(db, beta, { categoryId: cat, nameAr: "سرّي", nameEn: "Secret", descAr: "", descEn: "", price: 5000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "", stock: 3 }] });
  const zone = createZone(db, beta, { cityAr: "ب", cityEn: "B", fee: 1000 });
  const vid = (db.query("SELECT id FROM variants WHERE product_id = ?").get(pid) as any).id;
  placeOrder(db, beta, { items: [{ variantId: vid, qty: 1 }], name: "Beta buyer", phone: "0599000111", zoneId: zone, address: "x", notes: "", payment: "cod" });
  addReview(db, beta, pid, { name: "Beta", rating: 4, body: "secret review", phone: null, approve: false });
  db.query("INSERT INTO messages (store_id, name, phone, body) VALUES (?, 'Beta', '0599', 'secret message')").run(beta);
  createGiftCard(db, beta, { amount: 10000, design: "brand", toName: "Beta", fromName: "", message: "", status: "active", paidVia: "shop", expiresAt: null, actor: "t" });
  createCode(db, beta, { code: "BETA10", percent: 10 });
  saveCollection(db, beta, null, { nameAr: "ب", nameEn: "BetaCol", descAr: "", descEn: "", onHome: true, launchAt: null, hold: false, productIds: [pid] });
  createSitePage(db, beta, { titleAr: "ب", titleEn: "BetaPage" });
  const snap = () => ["products", "variants", "orders", "reviews", "messages", "gift_cards", "discount_codes", "collections", "categories", "site_pages"]
    .map((t) => JSON.stringify(db.query(`SELECT * FROM ${t} WHERE ${t === "variants" ? "product_id IN (SELECT id FROM products WHERE store_id = " + beta + ")" : "store_id = " + beta}`).all())).join("|");
  const before = snap();
  const idRoutes = adminRoutes.filter((r) => /\/1(\/|$)/.test(r.path));
  expect(idRoutes.length).toBeGreaterThan(15);
  const leaks: string[] = [];
  for (const r of idRoutes) {
    const fd = new FormData(); fd.set("_csrf", env.owner.csrf);
    for (const [k, v] of Object.entries({ status: "cancelled", nameAr: "hacked", nameEn: "hacked", price: "1", amount: "1", balance: "1", body: "hacked", titleAr: "h", titleEn: "h", percent: "90", delta: "100", note: "x", approve: "1" })) fd.set(k, v);
    const res = await request(env.app, r.path, { method: r.method, body: r.method === "POST" ? fd : undefined, headers: { cookie: env.owner.cookie } }, "alpha.localhost");
    const text = await res.text();
    if (res.status === 200 && /Secret|Beta buyer|secret review|secret message|BETA10|BetaCol|BetaPage/.test(text)) leaks.push(`${r.method} ${r.path} shows beta's data`);
  }
  expect(leaks).toEqual([]);
  expect(snap()).toBe(before);
});
