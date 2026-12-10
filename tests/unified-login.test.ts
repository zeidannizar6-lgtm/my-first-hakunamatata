import { test, expect } from "bun:test";
import { createApp } from "../src/server";
import { makeTestDb, makeStore, request } from "./helpers";
import { createUser } from "../src/auth/session";

async function world() {
  const db = makeTestDb();
  const alpha = makeStore(db, { slug: "alpha", name: "Alpha" });
  const beta = makeStore(db, { slug: "beta", name: "Beta" });
  await createUser(db, { storeId: alpha.id, email: "owner@alpha.local", password: "owner-pass-123", role: "owner" });
  await createUser(db, { storeId: alpha.id, email: "staff@alpha.local", password: "staff-pass-123", role: "owner", access: "staff" });
  await createUser(db, { storeId: beta.id, email: "owner@beta.local", password: "beta-pass-1234", role: "owner" });
  await createUser(db, { storeId: null, email: "me@operator.local", password: "operator-pass-1", role: "operator" });
  return { db, app: createApp(db) };
}
const login = (w: any, email: string, password: string) => {
  const fd = new FormData(); fd.set("email", email); fd.set("password", password);
  return request(w.app, "/login", { method: "POST", body: fd, redirect: "manual" }, "admin.localhost");
};
/** follow the hand-over link on the shop's own address and return the panel page it lands on */
async function enter(w: any, res: Response) {
  const to = new URL(res.headers.get("location")!);
  const r = await request(w.app, to.pathname + to.search, { redirect: "manual" }, to.hostname);
  const cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
  return { host: to.hostname, landing: r.headers.get("location"), cookie, page: await (await request(w.app, "/admin", { headers: { cookie } }, to.hostname)).text() };
}

test("one login page: the operator lands in the operator panel", async () => {
  const w = await world();
  const page = await (await request(w.app, "/login", {}, "admin.localhost")).text();
  expect(page).toContain('name="email"');
  expect(page).toContain("تسجيل الدخول");
  const r = await login(w, "me@operator.local", "operator-pass-1");
  expect(r.headers.get("location")).toBe("/");
  expect(r.headers.get("set-cookie")).toContain("sid=");
});

test("one login page: a shop owner lands in their own shop's panel", async () => {
  const w = await world();
  const r = await login(w, "OWNER@alpha.local", "owner-pass-123");
  expect(r.headers.get("location")).toMatch(/^http:\/\/alpha\.localhost(:\d+)?\/admin\/enter\?t=/);
  const e = await enter(w, r);
  expect(e.landing).toBe("/admin");
  expect(e.page).toContain("Alpha");
  // and the hand-over link works only once
  const again = await request(w.app, new URL(r.headers.get("location")!).pathname + new URL(r.headers.get("location")!).search, { redirect: "manual" }, "alpha.localhost");
  expect(again.status).toBe(403);
});

test("one login page: staff land in their shop's staff panel, and each shop's people reach only their shop", async () => {
  const w = await world();
  const e = await enter(w, await login(w, "staff@alpha.local", "staff-pass-123"));
  expect(e.host).toBe("alpha.localhost");
  expect(e.page).not.toContain('href="/admin/settings"');
  const b = await login(w, "owner@beta.local", "beta-pass-1234");
  expect(new URL(b.headers.get("location")!).hostname).toBe("beta.localhost");
  // a hand-over code made for beta can't be used on alpha
  const to = new URL(b.headers.get("location")!);
  expect((await request(w.app, to.pathname + to.search, { redirect: "manual" }, "alpha.localhost")).status).toBe(403);
});

test("wrong passwords are refused with one message, and opening the bare address shows the login page", async () => {
  const w = await world();
  const bad = await login(w, "owner@alpha.local", "nope-nope-nope");
  expect(bad.status).toBe(401);
  expect(await bad.text()).toContain("incorrect");
  const none = await login(w, "nobody@x.local", "whatever-123");
  expect(none.status).toBe(401);
  const bare = await request(w.app, "/", { redirect: "manual" }, "localhost");
  expect(bare.status).toBe(302);
  expect(bare.headers.get("location")).toMatch(/^http:\/\/admin\.localhost(:\d+)?\/login$/);
});
