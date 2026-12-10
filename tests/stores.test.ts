import { test, expect } from "bun:test";
import { makeTestDb, makeStore, request } from "./helpers";
import { resolveStore } from "../src/stores/resolve";
import { createApp } from "../src/server";

test("resolves store by exact domain", () => {
  const db = makeTestDb();
  const s = makeStore(db, { domains: ["layla-boutique.com"] });
  expect(resolveStore(db, "layla-boutique.com")?.id).toBe(s.id);
});

test("ignores port and www", () => {
  const db = makeTestDb();
  const s = makeStore(db, { domains: ["layla-boutique.com"] });
  expect(resolveStore(db, "www.layla-boutique.com:8080")?.id).toBe(s.id);
  expect(resolveStore(db, "LAYLA-boutique.com")?.id).toBe(s.id);
});

test("falls back to slug.localhost", () => {
  const db = makeTestDb();
  const s = makeStore(db, { slug: "demo" });
  expect(resolveStore(db, "demo.localhost:3000")?.id).toBe(s.id);
  expect(resolveStore(db, "other.localhost")).toBeNull();
});

test("unknown host returns 404 page", async () => {
  const db = makeTestDb();
  makeStore(db, { slug: "demo" });
  const app = createApp(db);
  const res = await request(app, "/", {}, "nope.com");
  expect(res.status).toBe(404);
});

test("static assets are served and paths outside public/ are refused", async () => {
  const db = makeTestDb();
  makeStore(db, { slug: "demo" });
  const app = createApp(db);
  expect((await request(app, "/assets/app.css")).status).toBe(200);
  expect((await request(app, "/assets/..%2Fsrc%2Fserver.ts")).status).toBe(404);
  expect((await request(app, "/assets/..%5Csrc%5Cserver.ts")).status).toBe(404);
});

test("isInsideDir works with Windows paths (spaces, backslashes, drive letters)", async () => {
  const { isInsideDir } = await import("../src/server");
  const win = (await import("node:path")).win32;
  const dir = "C:\\Users\\Gold Tech\\OneDrive\\Desktop\\website for sell\\uploads";
  expect(isInsideDir(dir, "2/abc-800.webp", win)).toBe(true);
  expect(isInsideDir(dir, "2\\abc-800.webp", win)).toBe(true);
  expect(isInsideDir(dir, "../src/server.ts", win)).toBe(false);
  expect(isInsideDir(dir, "..\\..\\x", win)).toBe(false);
  expect(isInsideDir(dir, "C:\\Windows\\win.ini", win)).toBe(false);
  expect(isInsideDir("/srv/app/uploads", "2/a.webp")).toBe(true);
  expect(isInsideDir("/srv/app/uploads", "../a.webp")).toBe(false);
});
