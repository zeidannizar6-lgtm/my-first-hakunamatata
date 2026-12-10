import { test, expect, beforeEach } from "bun:test";
import { mkdtempSync, readFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeTestDb, request } from "./helpers";
import { createApp } from "../src/server";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { resetLoginLimits } from "../src/auth/ratelimit";
import { getStoreById } from "../src/stores/resolve";
import { localToday } from "../src/reports/range";
import { addPeriod } from "../src/stores/billing";

const OP = "admin.localhost";
process.env.STORE_FILES_DIR = mkdtempSync(join(tmpdir(), "storefiles-"));
beforeEach(() => resetLoginLimits());

async function setup() {
  const db = makeTestDb();
  const uid = await createUser(db, { storeId: null, email: "me@operator.ps", password: "operator-pass", role: "operator" });
  const s = createSession(db, uid);
  return { db, app: createApp(db), cookie: sessionCookie(s.id).split(";")[0], csrf: s.csrf };
}
type Env = Awaited<ReturnType<typeof setup>>;
function post(env: Env, path: string, fields: Record<string, string>) {
  const fd = new FormData(); fd.set("_csrf", env.csrf);
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return request(env.app, path, { method: "POST", body: fd, headers: { cookie: env.cookie } }, OP);
}
const get = (env: Env, path: string) => request(env.app, path, { headers: { cookie: env.cookie } }, OP);
async function newStore(env: Env, over: Record<string, string> = {}) {
  const fields = {
    name: "Layla Boutique", slug: "layla", domains: "", defaultLocale: "ar", primary: "#2b2233", accent: "#9c3d54", bg: "#f3eef0", text: "#2b2233",
    fontHeading: "cardo", fontBody: "dmsans", fontArHeading: "amiri", fontArBody: "plexar", radius: "soft", heroStyle: "editorial",
    ownerEmail: "owner@layla.ps", ownerPassword: "layla-pass-1", plan: "year", ...over,
  };
  const res = await post(env, "/stores/new", fields);
  expect(res.status).toBe(303);
  return (env.db.query("SELECT id FROM stores WHERE slug = ?").get(fields.slug) as any).id as number;
}

test("a new store gets its plan and paid-until date; renewing adds time and records the payment", async () => {
  const env = await setup();
  const id = await newStore(env);
  const st = getStoreById(env.db, id)!;
  expect(st.plan).toBe("year");
  expect(st.paidUntil).toBe(addPeriod(localToday(), "year"));
  await post(env, `/stores/${id}/billing`, { period: "month", amount: "150", note: "Cash" });
  expect(getStoreById(env.db, id)!.paidUntil).toBe(addPeriod(addPeriod(localToday(), "year"), "month"));
  const page = await (await get(env, `/stores/${id}/manage`)).text();
  expect(page).toContain("150");
  expect(page).toContain("Cash");
});

test("when the plan runs out the shop shows the back-soon page, the owner can still log in, and the list says Ended", async () => {
  const env = await setup();
  const id = await newStore(env);
  await post(env, `/stores/${id}/billing`, { period: "date", until: "2020-01-31" });
  expect((await request(env.app, "/", {}, "layla.localhost")).status).toBe(503);
  expect((await request(env.app, "/admin/login", {}, "layla.localhost")).status).toBe(200);
  expect(await (await get(env, "/?show=ended")).text()).toContain("Layla Boutique");
  expect(await (await get(env, "/?show=soon")).text()).not.toContain("Layla Boutique");
  await post(env, `/stores/${id}/billing`, { period: "none" });
  expect(getStoreById(env.db, id)!.paidUntil).toBeNull();
  expect((await request(env.app, "/", {}, "layla.localhost")).status).toBe(200);
});

test("operator sets the page limit", async () => {
  const env = await setup();
  const id = await newStore(env);
  expect(getStoreById(env.db, id)!.pageLimit).toBe(10);
  await post(env, `/stores/${id}/limits`, { pageLimit: "50" });
  expect(getStoreById(env.db, id)!.pageLimit).toBe(50);
  await post(env, `/stores/${id}/limits`, { pageLimit: "7" });
  expect(getStoreById(env.db, id)!.pageLimit).toBe(50);
});

test("operator adds a staff login, resets a password and removes a login, but never the last owner", async () => {
  const env = await setup();
  const id = await newStore(env);
  expect((await post(env, `/stores/${id}/logins`, { email: "sara@layla.ps", password: "sara-pass-12", access: "staff" })).status).toBe(303);
  const sara = env.db.query("SELECT id, access FROM users WHERE email = 'sara@layla.ps'").get() as any;
  expect(sara.access).toBe("staff");
  await post(env, `/stores/${id}/logins/${sara.id}/password`, { password: "new-pass-123" });
  const login = new FormData(); login.set("email", "sara@layla.ps"); login.set("password", "new-pass-123");
  const r = await request(env.app, "/admin/login", { method: "POST", body: login }, "layla.localhost");
  expect(r.status).toBe(303);
  await post(env, `/stores/${id}/logins/${sara.id}/remove`, {});
  expect(env.db.query("SELECT 1 FROM users WHERE email = 'sara@layla.ps'").get()).toBeNull();
  const ownerId = (env.db.query("SELECT id FROM users WHERE email = 'owner@layla.ps'").get() as any).id;
  expect((await post(env, `/stores/${id}/logins/${ownerId}/remove`, {})).status).toBe(400);
});

test("each store gets a folder with its links, its passwords as they were set, and a store file", async () => {
  const env = await setup();
  const id = await newStore(env);
  const dir = join(process.env.STORE_FILES_DIR!, "layla");
  expect(readFileSync(join(dir, "passwords.txt"), "utf8")).toContain("owner@layla.ps");
  expect(readFileSync(join(dir, "passwords.txt"), "utf8")).toContain("layla-pass-1");
  expect(readFileSync(join(dir, "store-info.txt"), "utf8")).toContain("layla.localhost");
  await post(env, `/stores/${id}/logins`, { email: "sara@layla.ps", password: "sara-pass-12", access: "staff" });
  expect(readFileSync(join(dir, "passwords.txt"), "utf8")).toContain("sara-pass-12");
  await post(env, `/stores/${id}/folder`, {});
  expect(readdirSync(dir).some((f) => f.endsWith(".store"))).toBe(true);
  expect(existsSync(join(dir, "README.txt"))).toBe(true);
});

test("phone preview: the operator opens the shop's own panel preview; shops can only be framed by themselves", async () => {
  const env = await setup();
  const id = await newStore(env);
  const page = await (await get(env, `/stores/${id}/preview`)).text();
  expect(page).toContain('name="next" value="/admin/preview"');
  const go = await post(env, `/stores/${id}/impersonate`, { next: "/admin/preview" });
  const hand = new URL(go.headers.get("location")!);
  const enter = await request(env.app, hand.pathname + hand.search, {}, "layla.localhost");
  expect(enter.headers.get("location")).toBe("/admin/preview");
  const cookie = enter.headers.get("set-cookie")!.split(";")[0];
  const pv = await request(env.app, "/admin/preview", { headers: { cookie } }, "layla.localhost");
  expect(await pv.text()).toContain("<iframe");
  const evil = await post(env, `/stores/${id}/impersonate`, { next: "https://evil.example/" });
  const h2 = new URL(evil.headers.get("location")!);
  expect((await request(env.app, h2.pathname + h2.search, {}, "layla.localhost")).headers.get("location")).toBe("/admin");
  const shop = await request(env.app, "/", {}, "layla.localhost");
  expect(shop.headers.get("content-security-policy")).toBe("frame-ancestors 'self'");
});

test("on start, existing stores get their folder, with logins from the stores folder copied once", async () => {
  const env = await setup();
  const { makeStore } = await import("./helpers");
  const { syncAllStoreFolders } = await import("../src/stores/folder");
  const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
  makeStore(env.db, { slug: "old-shop", name: "Old Shop" });
  const stores = mkdtempSync(join(tmpdir(), "stores-"));
  mkdirSync(join(stores, "old-shop"));
  writeFileSync(join(stores, "old-shop", "owner-login.txt"), "Shop: http://old-shop.localhost:3000\nEmail: owner@old.local\nPassword: Secret123abc\n");
  syncAllStoreFolders(env.db, stores);
  syncAllStoreFolders(env.db, stores);
  const pw = readFileSync(join(process.env.STORE_FILES_DIR!, "old-shop", "passwords.txt"), "utf8");
  expect(pw.match(/Secret123abc/g)?.length).toBe(1);
  expect(existsSync(join(process.env.STORE_FILES_DIR!, "old-shop", "store-info.txt"))).toBe(true);
});

test("on start, a store without a store file gets one", async () => {
  const env = await setup();
  const { makeStore } = await import("./helpers");
  const { ensureStoreFiles } = await import("../src/stores/folder");
  const st = makeStore(env.db, { slug: "file-shop", name: "File Shop" });
  await ensureStoreFiles(env.db);
  const dir = join(process.env.STORE_FILES_DIR!, "file-shop");
  expect(readdirSync(dir).filter((f) => f.endsWith(".store")).length).toBe(1);
  void st;
});

test("a new store can start from any of the ready-made looks", async () => {
  const env = await setup();
  const { lookById } = await import("../src/catalog/looks");
  const id = await newStore(env, { slug: "noir-shop", name: "Noir Shop", ownerEmail: "o@noir.ps", start: "look:noir" });
  const t = getStoreById(env.db, id)!.theme;
  const look = lookById("noir")!.theme;
  expect([t.primary, t.fontHeading, t.buttonStyle, t.headingCase]).toEqual([look.primary, look.fontHeading, look.buttonStyle, look.headingCase]);
  const page = await (await get(env, "/stores/new")).text();
  expect((page.match(/name="start" value="look:/g) ?? []).length).toBeGreaterThanOrEqual(40);
});
