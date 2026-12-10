import { test, expect } from "bun:test";
import { makeTestDb, makeStore } from "./helpers";
import { hashPassword, verifyPassword } from "../src/auth/password";
import { createSession, getSession, sessionCookie, createUser } from "../src/auth/session";
import { checkCsrf } from "../src/auth/csrf";
import { loginAllowed, recordLoginFailure, resetLoginLimits } from "../src/auth/ratelimit";
import { requireOwner } from "../src/auth/guards";

function reqWithCookie(cookie: string, host = "demo.localhost") {
  return new Request(`http://${host}/admin`, { headers: { cookie: cookie.split(";")[0], host } });
}

test("hash verifies and wrong password fails", async () => {
  const h = await hashPassword("s3cret-pass");
  expect(await verifyPassword("s3cret-pass", h)).toBe(true);
  expect(await verifyPassword("wrong", h)).toBe(false);
});

test("session round-trips via cookie", async () => {
  const db = makeTestDb();
  const s = makeStore(db);
  const uid = await createUser(db, { storeId: s.id, email: "a@x.com", password: "pw123456", role: "owner" });
  const sess = createSession(db, uid);
  const got = getSession(db, reqWithCookie(sessionCookie(sess.id)));
  expect(got?.user.email).toBe("a@x.com");
  expect(got?.csrf).toBe(sess.csrf);
});

test("expired session is null", async () => {
  const db = makeTestDb();
  const uid = await createUser(db, { storeId: null, email: "op@x.com", password: "pw123456", role: "operator" });
  const sess = createSession(db, uid);
  db.query("UPDATE sessions SET expires_at = ? WHERE id = ?").run(Date.now() - 1000, sess.id);
  expect(getSession(db, reqWithCookie(sessionCookie(sess.id)))).toBeNull();
});

test("owner of other store is rejected by requireOwner", async () => {
  const db = makeTestDb();
  const a = makeStore(db);
  const b = makeStore(db);
  const uid = await createUser(db, { storeId: a.id, email: "own@a.com", password: "pw123456", role: "owner" });
  const sess = createSession(db, uid);
  const okRes = requireOwner(db, reqWithCookie(sessionCookie(sess.id)), a);
  expect(okRes instanceof Response).toBe(false);
  const bad = requireOwner(db, reqWithCookie(sessionCookie(sess.id)), b);
  expect(bad instanceof Response).toBe(true);
  expect((bad as Response).status).toBe(302);
});

test("6th failed login within 15 min is blocked", () => {
  resetLoginLimits();
  const key = "1.2.3.4|a@x.com";
  for (let i = 0; i < 5; i++) {
    expect(loginAllowed(key)).toBe(true);
    recordLoginFailure(key);
  }
  expect(loginAllowed(key)).toBe(false);
  expect(loginAllowed("1.2.3.4|other@x.com")).toBe(true);
});

test("checkCsrf rejects missing or wrong token", () => {
  const form = new FormData();
  expect(checkCsrf({ csrf: "abc" }, form)).toBe(false);
  form.set("_csrf", "abd");
  expect(checkCsrf({ csrf: "abc" }, form)).toBe(false);
  form.set("_csrf", "abc");
  expect(checkCsrf({ csrf: "abc" }, form)).toBe(true);
});
