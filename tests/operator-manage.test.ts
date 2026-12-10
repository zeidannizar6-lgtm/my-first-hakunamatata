import { test, expect, beforeEach } from "bun:test";
import { makeTestDb, request } from "./helpers";
import { createApp } from "../src/server";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { resetLoginLimits } from "../src/auth/ratelimit";
import { getStoreById } from "../src/stores/resolve";

const OP = "admin.localhost";
beforeEach(() => resetLoginLimits());

async function setup() {
  const db = makeTestDb();
  const uid = await createUser(db, { storeId: null, email: "me@operator.ps", password: "operator-pass", role: "operator" });
  const s = createSession(db, uid);
  return { db, app: createApp(db), cookie: sessionCookie(s.id).split(";")[0], csrf: s.csrf };
}
type Env = Awaited<ReturnType<typeof setup>>;
function post(env: Env, path: string, fields: Record<string, string | File>, csrf = env.csrf) {
  const fd = new FormData(); fd.set("_csrf", csrf);
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return request(env.app, path, { method: "POST", body: fd, headers: { cookie: env.cookie } }, OP);
}
const get = (env: Env, path: string) => request(env.app, path, { headers: { cookie: env.cookie } }, OP);
const base = (over: Record<string, string> = {}) => ({
  name: "Layla Boutique", slug: "layla", domains: "layla-boutique.com", defaultLocale: "ar",
  primary: "#2b2233", accent: "#9c3d54", bg: "#f3eef0", text: "#2b2233", fontHeading: "cardo", fontBody: "dmsans", fontArHeading: "amiri", fontArBody: "plexar", radius: "soft", heroStyle: "editorial",
  ownerEmail: "owner@layla.ps", ownerPassword: "layla-pass-1", ...over,
});
async function makeLayla(env: Env) {
  await post(env, "/stores/new", base());
  const id = (env.db.query("SELECT id FROM stores WHERE slug = 'layla'").get() as any).id as number;
  env.db.query("INSERT INTO categories (store_id, slug, name_ar, name_en) VALUES (?, 'dresses', 'فساتين', 'Dresses')").run(id);
  env.db.query("INSERT INTO products (store_id, name_ar, name_en, price) VALUES (?, 'فستان', 'Dress', 9000)").run(id);
  return id;
}

test("store list shows each store's numbers, status and finds stores by search", async () => {
  const env = await setup();
  await makeLayla(env);
  await post(env, "/stores/new", base({ name: "Noor Kids", slug: "noor", domains: "", ownerEmail: "o@noor.ps" }));
  const all = await (await get(env, "/")).text();
  expect(all).toContain("Layla Boutique");
  expect(all).toContain("Noor Kids");
  expect(all).toContain("Live");
  const found = await (await get(env, "/?q=noor")).text();
  expect(found).toContain("Noor Kids");
  expect(found).not.toContain("Layla Boutique");
});

test("new store from a ready-made look uses that look's colours", async () => {
  const env = await setup();
  const res = await post(env, "/stores/new", base({ start: "preset:1" }));
  expect(res.status).toBe(303);
  const st = env.db.query("SELECT theme_json FROM stores WHERE slug = 'layla'").get() as any;
  expect(JSON.parse(st.theme_json).primary).not.toBe("#2b2233");
});

test("new store copied from another takes the chosen parts and never its orders or contact details", async () => {
  const env = await setup();
  const src = await makeLayla(env);
  env.db.query("UPDATE stores SET settings_json = json_set(settings_json, '$.phone', '0599000000') WHERE id = ?").run(src);
  const res = await post(env, "/stores/new", base({ name: "Copy", slug: "copy", domains: "copy.ps", ownerEmail: "o@copy.ps", start: `copy:${src}`, p_design: "1", p_catalog: "1" }));
  expect(res.status).toBe(303);
  const id = (env.db.query("SELECT id FROM stores WHERE slug = 'copy'").get() as any).id;
  expect((env.db.query("SELECT COUNT(*) n FROM products WHERE store_id = ?").get(id) as any).n).toBe(1);
  expect(getStoreById(env.db, id)!.settings.phone).toBe("");
  expect((env.db.query("SELECT domain FROM store_domains WHERE store_id = ?").all(id) as any[]).map((d) => d.domain)).toEqual(["copy.ps"]);
  expect((env.db.query("SELECT email FROM users WHERE store_id = ?").all(id) as any[]).map((u) => u.email)).toEqual(["o@copy.ps"]);
});

test("pause and resume a store", async () => {
  const env = await setup();
  const id = await makeLayla(env);
  expect((await post(env, `/stores/${id}/status`, { status: "paused" })).status).toBe(303);
  expect(getStoreById(env.db, id)!.status).toBe("paused");
  expect((await request(env.app, "/", {}, "layla.localhost")).status).toBe(503);
  await post(env, `/stores/${id}/status`, { status: "live" });
  expect((await request(env.app, "/", {}, "layla.localhost")).status).toBe(200);
});

test("delete needs the short id typed exactly", async () => {
  const env = await setup();
  const id = await makeLayla(env);
  const wrong = await post(env, `/stores/${id}/delete`, { confirm: "lay" });
  expect(wrong.status).toBe(400);
  expect(getStoreById(env.db, id)).not.toBeNull();
  const ok = await post(env, `/stores/${id}/delete`, { confirm: "layla" });
  expect(ok.status).toBe(303);
  expect(getStoreById(env.db, id)).toBeNull();
});

test("download a store and upload it again on another server", async () => {
  const env = await setup();
  const id = await makeLayla(env);
  const dl = await get(env, `/stores/${id}/export?kind=move`);
  expect(dl.status).toBe(200);
  expect(dl.headers.get("content-disposition")).toContain("layla");
  const file = new File([await dl.arrayBuffer()], "layla.store");

  const other = await setup();
  const up = await post(other, "/stores/import", { file, slug: "layla", name: "Layla Boutique" });
  expect(up.status).toBe(303);
  const nid = (other.db.query("SELECT id FROM stores WHERE slug = 'layla'").get() as any).id;
  expect((other.db.query("SELECT COUNT(*) n FROM products WHERE store_id = ?").get(nid) as any).n).toBe(1);
  expect((other.db.query("SELECT email FROM users WHERE store_id = ?").get(nid) as any).email).toBe("owner@layla.ps");

  const bad = await post(other, "/stores/import", { file: new File(["{}"], "x.json"), slug: "zzz", name: "Z" });
  expect(bad.status).toBe(400);
  expect(await bad.text()).toContain("a store package from this system");
});

test("domains: add, make one the main domain, remove", async () => {
  const env = await setup();
  const id = await makeLayla(env);
  await post(env, `/stores/${id}/domains`, { domain: "https://Shop.Layla.ps/" });
  const list = () => (env.db.query("SELECT domain FROM store_domains WHERE store_id = ? ORDER BY rowid").all(id) as any[]).map((d) => d.domain);
  expect(list()).toEqual(["layla-boutique.com", "shop.layla.ps"]);
  await post(env, `/stores/${id}/domains/main`, { domain: "shop.layla.ps" });
  expect(list()[0]).toBe("shop.layla.ps");
  await post(env, `/stores/${id}/domains/remove`, { domain: "layla-boutique.com" });
  expect(list()).toEqual(["shop.layla.ps"]);
  const page = await (await get(env, `/stores/${id}/manage`)).text();
  expect(page).toContain("shop.layla.ps");
});

test("hosting page and database backup are for the operator only", async () => {
  const env = await setup();
  expect((await request(env.app, "/hosting", {}, OP)).status).toBe(302);
  const page = await get(env, "/hosting");
  expect(page.status).toBe(200);
  expect(await page.text()).toContain("A record");
  const backup = await get(env, "/backup.db");
  expect(backup.status).toBe(200);
  expect(new TextDecoder().decode((await backup.arrayBuffer()).slice(0, 15))).toBe("SQLite format 3");
});

test("management forms refuse a missing or wrong security token", async () => {
  const env = await setup();
  const id = await makeLayla(env);
  for (const path of [`/stores/${id}/delete`, `/stores/${id}/status`, "/stores/import", `/stores/${id}/domains`]) {
    expect((await post(env, path, { confirm: "layla", status: "paused", domain: "x.ps" }, "wrong")).status).toBe(403);
  }
  expect(getStoreById(env.db, id)!.status).toBe("live");
});

test("big uploads are only accepted on the operator's upload page", async () => {
  const env = await setup();
  await makeLayla(env);
  const big = { "content-length": String(200 * 1024 * 1024), "content-type": "application/x-www-form-urlencoded" };
  const shop = await request(env.app, "/checkout", { method: "POST", body: "x=1", headers: big }, "layla.localhost");
  expect(shop.status).toBe(413);
  const op = await request(env.app, "/stores/new", { method: "POST", body: "x=1", headers: { ...big, cookie: env.cookie } }, OP);
  expect(op.status).toBe(413);
});
