import { test, expect } from "bun:test";
import { mkdtempSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import { openDb } from "../src/db/index";
import { verifyPassword } from "../src/auth/password";
import { createApp } from "../src/server";
import { request } from "./helpers";

test("the hosted start-up sets the operator, shop address and panel logins from private settings", async () => {
  const dir = mkdtempSync(join(tmpdir(), "boot-"));
  const dbPath = join(dir, "store.db");
  const db = openDb(dbPath);
  db.query("INSERT INTO stores (slug, name, default_locale, theme_json, settings_json) VALUES ('alhafiri', 'Al Hafiri', 'ar', '{}', '{}')").run();
  db.close();
  const env = { ...process.env, DB_PATH: dbPath, OPERATOR_EMAIL: "me@op.local", OPERATOR_PASSWORD: "operator-secret-1",
    SHOP_DOMAINS: "alhafiri=al-hafiri-shop.up.railway.app",
    PANEL_LOGINS: "alhafiri:owner@alhafiri.local:full:owner-secret-1; alhafiri:staff@alhafiri.local:staff:staff:secret-2" };
  const run = () => Bun.spawnSync(["bun", "src/seed/boot.ts"], { env, cwd: join(import.meta.dir, "..") });
  const out = run();
  expect(out.exitCode).toBe(0);
  run(); // running it twice is fine
  const db2 = openDb(dbPath);
  const u = (e: string) => db2.query("SELECT role, access, store_id, password_hash FROM users WHERE email = ?").get(e) as any;
  expect(u("me@op.local").role).toBe("operator");
  expect(await verifyPassword("operator-secret-1", u("me@op.local").password_hash)).toBe(true);
  expect(u("owner@alhafiri.local").access).toBe("full");
  expect(u("staff@alhafiri.local").access).toBe("staff");
  expect(await verifyPassword("staff:secret-2", u("staff@alhafiri.local").password_hash)).toBe(true);
  expect(db2.query("SELECT domain FROM store_domains").all()).toEqual([{ domain: "al-hafiri-shop.up.railway.app" }]);
  expect((await request(createApp(db2), "/healthz", {}, "anything.example")).status).toBe(200);
});
