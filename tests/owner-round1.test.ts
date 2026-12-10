import { test, expect, beforeEach } from "bun:test";
import { makeTestDb, makeStore, request } from "./helpers";
import { createApp } from "../src/server";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { resetLoginLimits } from "../src/auth/ratelimit";
import { getStoreById } from "../src/stores/resolve";
import { addPeriod } from "../src/stores/billing";
import { localToday } from "../src/reports/range";

beforeEach(() => resetLoginLimits());
async function setup() {
  const db = makeTestDb();
  const store = makeStore(db, { slug: "alpha", name: "Alpha" });
  const uid = await createUser(db, { storeId: store.id, email: "owner@alpha.ps", password: "correct-horse", role: "owner" });
  const s = createSession(db, uid);
  return { db, store, app: createApp(db), cookie: sessionCookie(s.id).split(";")[0], csrf: s.csrf };
}
type Env = Awaited<ReturnType<typeof setup>>;
const get = (env: Env, path: string) => request(env.app, path, { headers: { cookie: env.cookie } }, "alpha.localhost");
function post(env: Env, path: string, fields: Record<string, string>) {
  const fd = new FormData(); fd.set("_csrf", env.csrf);
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return request(env.app, path, { method: "POST", body: fd, headers: { cookie: env.cookie } }, "alpha.localhost");
}

test("one click connects the AI: turns it on and makes a key", async () => {
  const env = await setup();
  expect(getStoreById(env.db, env.store.id)!.settings.aiEnabled).toBeFalsy();
  const r = await post(env, "/admin/ai", { action: "connect" });
  expect(r.status).toBe(303);
  expect(getStoreById(env.db, env.store.id)!.settings.aiEnabled).toBe(true);
  expect((env.db.query("SELECT COUNT(*) n FROM ai_keys WHERE store_id = ?").get(env.store.id) as any).n).toBe(1);
});

test("owner sees when the plan is about to end, and that the shop is closed after it ended", async () => {
  const env = await setup();
  expect(await (await get(env, "/admin?lang=en")).text()).not.toContain('class="a-plan');
  env.db.query("UPDATE stores SET plan = 'month', paid_until = ? WHERE id = ?").run(addPeriod(localToday(), "trial").slice(0, 8) + localToday().slice(8), env.store.id);
  env.db.query("UPDATE stores SET paid_until = date(?, '+5 days') WHERE id = ?").run(localToday(), env.store.id);
  expect(await (await get(env, "/admin?lang=en")).text()).toContain("5 days");
  env.db.query("UPDATE stores SET paid_until = '2020-01-01' WHERE id = ?").run(env.store.id);
  const page = await (await get(env, "/admin/products?lang=en")).text();
  expect(page).toContain("closed");
});

test("owner panel has the phone preview of the shop", async () => {
  const env = await setup();
  const page = await (await get(env, "/admin/preview")).text();
  expect(page).toContain("<iframe");
  expect(page).toContain('src="/"');
});

test("plan notice says 1 day and today properly", async () => {
  const env = await setup();
  env.db.query("UPDATE stores SET paid_until = date(?, '+1 days') WHERE id = ?").run(localToday(), env.store.id);
  expect(await (await get(env, "/admin?lang=en")).text()).toContain("ends in 1 day ");
  env.db.query("UPDATE stores SET paid_until = ? WHERE id = ?").run(localToday(), env.store.id);
  expect(await (await get(env, "/admin?lang=en")).text()).toContain("ends today");
});
