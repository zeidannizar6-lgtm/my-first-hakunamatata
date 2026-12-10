import { test, expect, beforeEach } from "bun:test";
import { makeTestDb, makeStore, request } from "./helpers";
import { createApp } from "../src/server";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { resolveStore } from "../src/stores/resolve";
import { resetLoginLimits } from "../src/auth/ratelimit";

const OP = "admin.localhost";
beforeEach(() => resetLoginLimits());

async function setup() {
  const db = makeTestDb();
  const uid = await createUser(db, { storeId: null, email: "me@operator.ps", password: "operator-pass", role: "operator" });
  const s = createSession(db, uid);
  return { db, app: createApp(db), cookie: sessionCookie(s.id).split(";")[0], csrf: s.csrf };
}

function post(env: Awaited<ReturnType<typeof setup>>, path: string, fields: Record<string, string>) {
  const fd = new FormData(); fd.set("_csrf", env.csrf);
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return request(env.app, path, { method: "POST", body: fd, headers: { cookie: env.cookie } }, OP);
}

const storeFields = (over: Record<string, string> = {}) => ({
  name: "Layla Boutique", slug: "layla", domains: "layla-boutique.com\nwww.layla-boutique.com", defaultLocale: "ar",
  primary: "#2b2233", accent: "#9c3d54", bg: "#f3eef0", text: "#2b2233", fontHeading: "cardo", fontBody: "dmsans", radius: "soft", heroStyle: "editorial",
  ownerEmail: "owner@layla.ps", ownerPassword: "layla-pass-1", ...over,
});

test("operator panel requires operator login", async () => {
  const { app } = await setup();
  const res = await request(app, "/", {}, OP);
  expect(res.status).toBe(302);
  expect(res.headers.get("location")).toBe("/login");
  expect((await request(app, "/login", {}, OP)).status).toBe(200);
});

test("operator routes 404 on store hosts", async () => {
  const env = await setup();
  makeStore(env.db, { slug: "demo" });
  expect((await request(env.app, "/stores/new", { headers: { cookie: env.cookie } }, "demo.localhost")).status).toBe(404);
});

test("create store with domain then resolveStore finds it and owner can log in", async () => {
  const env = await setup();
  const res = await post(env, "/stores/new", storeFields());
  expect(res.status).toBe(303);
  const s = resolveStore(env.db, "layla-boutique.com");
  expect(s?.name).toBe("Layla Boutique");
  expect(s?.theme.fontHeading).toBe("cardo");
  expect(resolveStore(env.db, "www.layla-boutique.com")?.id).toBe(s!.id);
  const fd = new FormData(); fd.set("email", "owner@layla.ps"); fd.set("password", "layla-pass-1");
  const login = await request(env.app, "/admin/login", { method: "POST", body: fd }, "layla-boutique.com");
  expect(login.status).toBe(303);
  // new stores start with default delivery zones
  expect((env.db.query("SELECT COUNT(*) n FROM delivery_zones WHERE store_id = ?").get(s!.id) as any).n).toBeGreaterThan(0);
});

test("duplicate domain or slug rejected with message", async () => {
  const env = await setup();
  await post(env, "/stores/new", storeFields());
  const dup = await post(env, "/stores/new", storeFields({ slug: "layla2", ownerEmail: "x@y.ps" }));
  expect(dup.status).toBe(400);
  expect(await dup.text()).toContain("layla-boutique.com");
  const dupSlug = await post(env, "/stores/new", storeFields({ domains: "other.com", ownerEmail: "z@y.ps" }));
  expect(dupSlug.status).toBe(400);
});

test("owner cannot log into operator panel: the shared login page sends them to their own shop instead", async () => {
  const env = await setup();
  await post(env, "/stores/new", storeFields());
  const fd = new FormData(); fd.set("email", "owner@layla.ps"); fd.set("password", "layla-pass-1");
  const r = await request(env.app, "/login", { method: "POST", body: fd }, OP);
  expect(r.headers.get("set-cookie")).toBeNull(); // no login on the operator address
  expect(r.headers.get("location")).toMatch(/\/admin\/enter\?t=/);
  expect(new URL(r.headers.get("location")!).hostname).not.toBe(OP);
  const fd2 = new FormData(); fd2.set("email", "me@operator.ps"); fd2.set("password", "operator-pass");
  expect((await request(env.app, "/login", { method: "POST", body: fd2 }, OP)).status).toBe(303);
});

test("edit store updates theme and domains", async () => {
  const env = await setup();
  await post(env, "/stores/new", storeFields());
  const id = resolveStore(env.db, "layla-boutique.com")!.id;
  const res = await post(env, `/stores/${id}`, storeFields({ domains: "newlayla.com", accent: "#123456", ownerPassword: "" }));
  expect(res.status).toBe(303);
  expect(resolveStore(env.db, "layla-boutique.com")).toBeNull();
  expect(resolveStore(env.db, "newlayla.com")?.theme.accent).toBe("#123456");
});

test("stores list and impersonation link into store panel", async () => {
  const env = await setup();
  await post(env, "/stores/new", storeFields());
  const id = resolveStore(env.db, "layla-boutique.com")!.id;
  const list = await request(env.app, "/", { headers: { cookie: env.cookie } }, OP);
  expect(await list.text()).toContain("Layla Boutique");
  const imp = await post(env, `/stores/${id}/impersonate`, {});
  expect(imp.status).toBe(303);
  const loc = imp.headers.get("location")!;
  expect(loc).toMatch(/^http:\/\/layla\.localhost(:\d+)?\/admin\/impersonate\?t=/);
  const url = new URL(loc);
  const enter = await request(env.app, url.pathname + url.search, {}, "layla.localhost");
  expect(enter.status).toBe(303);
  const cookie = enter.headers.get("set-cookie")!.split(";")[0];
  expect((await request(env.app, "/admin", { headers: { cookie } }, "layla.localhost")).status).toBe(200);
  // token is single-use
  expect((await request(env.app, url.pathname + url.search, {}, "layla.localhost")).status).toBe(403);
});

test("Open panel keeps the local port when PORT isn't set (the default 3000)", async () => {
  const saved = process.env.PORT;
  delete process.env.PORT;
  try {
    const env = await setup();
    await post(env, "/stores/new", storeFields());
    const id = resolveStore(env.db, "layla-boutique.com")!.id;
    const imp = await post(env, `/stores/${id}/impersonate`, {});
    expect(imp.headers.get("location")!).toMatch(/^http:\/\/layla\.localhost:3000\/admin\/impersonate\?t=/);
  } finally {
    if (saved !== undefined) process.env.PORT = saved;
  }
});
