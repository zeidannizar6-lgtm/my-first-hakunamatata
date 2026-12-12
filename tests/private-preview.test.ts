import { test, expect } from "bun:test";
import { createApp } from "../src/server";
import { makeTestDb, makeStore, request } from "./helpers";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { setPreviewLogin, applyPreviewLogins, previewUsername, passCookie } from "../src/stores/preview-lock";

async function world() {
  const db = makeTestDb();
  const shop = makeStore(db, { slug: "alhafiri", name: "Al Hafiri" });
  const open = makeStore(db, { slug: "open", name: "Open Shop" });
  await setPreviewLogin(db, shop.id, "Al-Hafiri", "test-view-pass-9");
  const owner = await createUser(db, { storeId: shop.id, email: "owner@alhafiri.local", password: "owner-pass-123", role: "owner" });
  return { db, shop, open, owner, app: createApp(db) };
}
const loginAs = (w: any, user: string, pass: string) => {
  const fd = new FormData(); fd.set("email", user); fd.set("password", pass);
  return request(w.app, "/login", { method: "POST", body: fd, redirect: "manual" }, "admin.localhost");
};
const H = "alhafiri.localhost";

test("a shop with a private preview is hidden: every shop page sends visitors to the one login page", async () => {
  const w = await world();
  for (const p of ["/", "/store", "/about", "/cart", "/sitemap.xml", "/uploads/1/x-400.webp"]) {
    const r = await request(w.app, p, { redirect: "manual" }, H);
    expect(`${p} ${r.status} ${r.headers.get("location")}`).toMatch(/ 302 http:\/\/admin\.localhost(:\d+)?\/login$/);
  }
  expect(await (await request(w.app, "/robots.txt", {}, H)).text()).toContain("Disallow: /");
  // the panel's own login still opens, and other shops stay public
  expect((await request(w.app, "/admin/login", {}, H)).status).toBe(200);
  expect((await request(w.app, "/", {}, "open.localhost")).status).toBe(200);
});

test("the preview username on the one login page opens the shop as a customer", async () => {
  const w = await world();
  const r = await loginAs(w, "al-hafiri", "test-view-pass-9");
  const to = new URL(r.headers.get("location")!);
  expect(to.hostname).toBe(H);
  expect(to.pathname).toBe("/enter-shop");
  const enter = await request(w.app, to.pathname + to.search, { redirect: "manual" }, H);
  expect(enter.headers.get("location")).toBe("/");
  const cookie = enter.headers.get("set-cookie")!.split(";")[0];
  expect(enter.headers.get("set-cookie")).toContain("HttpOnly");
  const home = await request(w.app, "/", { headers: { cookie } }, H);
  expect(home.status).toBe(200);
  expect(await home.text()).toContain("Al Hafiri");
  expect((await request(w.app, "/store", { headers: { cookie } }, H)).status).toBe(200);
  // the hand-over link works once only
  expect((await request(w.app, to.pathname + to.search, { redirect: "manual" }, H)).status).toBe(403);
});

test("wrong preview passwords, forged passes and another shop's pass don't open it", async () => {
  const w = await world();
  expect((await loginAs(w, "al-hafiri", "wrong-password")).status).toBe(401);
  expect((await loginAs(w, "nobody", "test-view-pass-9")).status).toBe(401);
  for (const cookie of ["shop_pass=1.99999999999999.forged", passCookie(w.open.id).split(";")[0], `shop_pass=${w.shop.id}.1.x`]) {
    expect((await request(w.app, "/", { headers: { cookie }, redirect: "manual" }, H)).status).toBe(302);
  }
});

test("the shop's own owner can still see it while it is private", async () => {
  const w = await world();
  const s = createSession(w.db, w.owner);
  expect((await request(w.app, "/", { headers: { cookie: sessionCookie(s.id).split(";")[0] } }, H)).status).toBe(200);
});

test("preview logins can come from a private setting, never from the code", async () => {
  const db = makeTestDb();
  const a = makeStore(db, { slug: "alpha", name: "A" });
  process.env.PREVIEW_LOGINS = "alpha=alpha-view:alpha-pass-1; nosuch=x:yyyyyyyy";
  try { expect(await applyPreviewLogins(db, "/nonexistent.txt")).toEqual(["alpha"]); } finally { delete process.env.PREVIEW_LOGINS; }
  expect(previewUsername(db, a.id)).toBe("alpha-view");
});

test("unsold shops share one preview address (PREVIEW_HOST): the visitor's login picks the shop, nobody else sees one", async () => {
  const saved = { op: process.env.OPERATOR_HOST, pv: process.env.PREVIEW_HOST };
  process.env.OPERATOR_HOST = "login.example.com"; process.env.PREVIEW_HOST = "shops.example.com";
  try {
    const w = await world();
    const other = makeStore(w.db, { slug: "castello", name: "Castello" });
    await setPreviewLogin(w.db, other.id, "castello", "castello-view-9");
    const S = "shops.example.com";
    const login = (user: string, pass: string) => { const fd = new FormData(); fd.set("email", user); fd.set("password", pass);
      return request(w.app, "/login", { method: "POST", body: fd, redirect: "manual" }, "login.example.com"); };
    const enter = async (user: string, pass: string) => {
      const to = new URL((await login(user, pass)).headers.get("location")!);
      expect(to.hostname).toBe(S);
      const r = await request(w.app, to.pathname + to.search, { redirect: "manual" }, S);
      expect(r.headers.get("location")).toBe("/");
      return r.headers.get("set-cookie")!.split(";")[0];
    };
    // no login: straight to the login page
    for (const p of ["/", "/store", "/admin"]) expect((await request(w.app, p, { redirect: "manual" }, S)).headers.get("location")).toBe("https://login.example.com/login");
    // each preview login shows its own shop on the same address
    const a = await enter("al-hafiri", "test-view-pass-9"), c = await enter("castello", "castello-view-9");
    expect(await (await request(w.app, "/", { headers: { cookie: a } }, S)).text()).toContain("Al Hafiri");
    const home = await (await request(w.app, "/", { headers: { cookie: c } }, S)).text();
    expect(home).toContain("Castello"); expect(home).not.toContain("Al Hafiri");
    // a forged pass opens nothing
    expect((await request(w.app, "/", { headers: { cookie: "shop_pass=2.99999999999999.forged" }, redirect: "manual" }, S)).status).toBe(302);
    // the owner's login lands in their own panel on the shared address
    const r = await login("owner@alhafiri.local", "owner-pass-123");
    const to = new URL(r.headers.get("location")!);
    expect(to.hostname).toBe(S);
    const panel = await request(w.app, to.pathname + to.search, { redirect: "manual" }, S);
    const sess = panel.headers.get("set-cookie")!.split(";")[0];
    const dash = await request(w.app, "/admin", { headers: { cookie: sess } }, S);
    expect(dash.status).toBe(200); expect(await dash.text()).toContain("Al Hafiri");
    // once a shop is sold (no preview lock) its links use its own domain again
    w.db.query("INSERT INTO store_domains (domain, store_id) VALUES ('castello.ps', ?)").run(other.id);
    w.db.query("DELETE FROM preview_logins WHERE store_id = ?").run(other.id);
    const { storeUrl } = await import("../src/pages/operator/shared");
    expect(storeUrl(w.db, other, "/")).toBe("https://castello.ps/");
    expect(storeUrl(w.db, w.shop, "/")).toBe("https://shops.example.com/");
  } finally {
    for (const [k, v] of [["OPERATOR_HOST", saved.op], ["PREVIEW_HOST", saved.pv]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});
