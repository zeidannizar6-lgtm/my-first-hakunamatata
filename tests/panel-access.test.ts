import { test, expect, beforeEach } from "bun:test";
import { makeTestDb, request } from "./helpers";
import { createApp } from "../src/server";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { resetLoginLimits } from "../src/auth/ratelimit";

const OP = "admin.localhost";
beforeEach(() => resetLoginLimits());

async function setup() {
  const db = makeTestDb();
  const uid = await createUser(db, { storeId: null, email: "me@operator.ps", password: "operator-pass", role: "operator" });
  const s = createSession(db, uid);
  const env = { db, app: createApp(db), cookie: sessionCookie(s.id).split(";")[0], csrf: s.csrf };
  await post(env, "/stores/new", base());
  const id = (db.query("SELECT id FROM stores WHERE slug = 'layla'").get() as any).id as number;
  const ownerId = (db.query("SELECT id FROM users WHERE email = 'owner@layla.ps'").get() as any).id as number;
  const os = createSession(db, ownerId);
  return { ...env, id, ownerCookie: sessionCookie(os.id).split(";")[0] };
}
type Env = { db: any; app: any; cookie: string; csrf: string };
function post(env: Env, path: string, fields: Record<string, string | string[]>) {
  const fd = new FormData(); fd.set("_csrf", env.csrf);
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) fd.append(k, x);
  return request(env.app, path, { method: "POST", body: fd, headers: { cookie: env.cookie } }, OP);
}
const get = (env: Env, path: string) => request(env.app, path, { headers: { cookie: env.cookie } }, OP);
const base = (over: Record<string, string | string[]> = {}) => ({
  name: "Layla Boutique", slug: "layla", domains: "", defaultLocale: "en",
  primary: "#2b2233", accent: "#9c3d54", bg: "#f3eef0", text: "#2b2233", fontHeading: "cardo", fontBody: "dmsans", fontArHeading: "amiri", fontArBody: "plexar", radius: "soft", heroStyle: "editorial",
  ownerEmail: "owner@layla.ps", ownerPassword: "layla-pass-1", ...over,
});
const ownerGet = (env: any, path: string) => request(env.app, path, { headers: { cookie: env.ownerCookie } }, "layla.localhost");

test("the operator's Edit page lists every owner-panel section with a tick box, all ticked at first", async () => {
  const env = await setup();
  const page = await (await get(env, `/stores/${env.id}`)).text();
  for (const h of ["/admin", "/admin/orders", "/admin/products", "/admin/design", "/admin/team"]) expect(page).toContain(`name="panelShow" value="${h}" checked`);
  expect(page).toContain("Owner panel");
});

test("sections the operator unticks disappear from the owner's panel and can't be opened; ticking brings them back", async () => {
  const env = await setup();
  const page = await (await get(env, `/stores/${env.id}`)).text();
  const all = [...page.matchAll(/name="panelShow" value="([^"]+)"/g)].map((m) => m[1]);
  const keep = all.filter((h) => !["/admin/orders", "/admin/sell", "/admin/messages", "/admin/design"].includes(h));
  const res = await post(env, `/stores/${env.id}`, base({ panelAccessForm: "1", panelShow: keep }));
  expect(res.status).toBeLessThan(400);
  const nav = await (await ownerGet(env, "/admin/products")).text();
  expect(nav).toContain('href="/admin/products"');
  expect(nav).not.toContain('href="/admin/orders"');
  expect(nav).not.toContain('href="/admin/design"');
  expect((await ownerGet(env, "/admin/orders")).status).toBe(403);
  expect((await ownerGet(env, "/admin/design")).status).toBe(403);
  expect((await ownerGet(env, "/admin/products")).status).toBe(200);
  // tick everything again
  await post(env, `/stores/${env.id}`, base({ panelAccessForm: "1", panelShow: all }));
  expect((await ownerGet(env, "/admin/orders")).status).toBe(200);
});

test("when the overview is hidden the owner lands on the first section still shown", async () => {
  const env = await setup();
  const page = await (await get(env, `/stores/${env.id}`)).text();
  const all = [...page.matchAll(/name="panelShow" value="([^"]+)"/g)].map((m) => m[1]);
  await post(env, `/stores/${env.id}`, base({ panelAccessForm: "1", panelShow: all.filter((h) => h !== "/admin") }));
  const res = await ownerGet(env, "/admin");
  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/admin/reports");
});

test("the visitor log is only in the operator panel", async () => {
  const env = await setup();
  await request(env.app, "/?lang=en", { headers: { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1", "x-forwarded-for": "8.8.8.8" } }, "layla.localhost");
  const log = await (await get(env, `/stores/${env.id}/visitors`)).text();
  expect(log).toContain("iPhone");
  expect((await ownerGet(env, "/admin/visitors")).status).toBe(404);
});
