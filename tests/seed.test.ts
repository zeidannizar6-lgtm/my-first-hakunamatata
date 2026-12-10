import { test, expect } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeTestDb, request } from "./helpers";
import { createApp } from "../src/server";
import { seedDemo } from "../src/seed/demo";

process.env.UPLOAD_DIR = mkdtempSync(join(tmpdir(), "seed-"));

test("demo store seeds products, sales, zones and an owner", async () => {
  const db = makeTestDb();
  const { password } = await seedDemo(db, { imageWidth: 240 });
  const app = createApp(db);
  const home = await request(app, "/?lang=en", {}, "demo.localhost");
  expect(home.status).toBe(200);
  const store = await (await request(app, "/store?lang=en", {}, "demo.localhost")).text();
  expect((store.match(/class="card /g) ?? []).length).toBeGreaterThanOrEqual(8);
  const sales = await (await request(app, "/sales?lang=en", {}, "demo.localhost")).text();
  expect((sales.match(/class="card /g) ?? []).length).toBe(5);
  expect(password.length).toBeGreaterThanOrEqual(12);
  const fd = new FormData(); fd.set("email", "owner@demo.local"); fd.set("password", password);
  expect((await request(app, "/admin/login", { method: "POST", body: fd }, "demo.localhost")).status).toBe(303);
  expect((db.query("SELECT COUNT(*) n FROM delivery_zones").get() as any).n).toBe(7);
  // seeding twice doesn't duplicate
  await seedDemo(db, { imageWidth: 240 });
  expect((db.query("SELECT COUNT(*) n FROM stores WHERE slug = 'demo'").get() as any).n).toBe(1);
}, 60000);

test("_domain-check answers 200 for known domains and 404 otherwise", async () => {
  const db = makeTestDb();
  await seedDemo(db, { imageWidth: 240, domains: ["maison-layla.test"] });
  const app = createApp(db);
  expect((await request(app, "/_domain-check?domain=maison-layla.test", {}, "localhost")).status).toBe(200);
  expect((await request(app, "/_domain-check?domain=www.maison-layla.test", {}, "localhost")).status).toBe(200);
  expect((await request(app, "/_domain-check?domain=evil.com", {}, "localhost")).status).toBe(404);
}, 60000);
