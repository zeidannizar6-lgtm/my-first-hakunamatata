// Settings-driven setup for a hosted server (Railway etc.), run before the server starts.
// Everything comes from private settings (environment variables), never from the code on GitHub:
//   OPERATOR_EMAIL / OPERATOR_PASSWORD   your operator login (created, or its password reset)
//   SHOP_DOMAINS   "alhafiri=al-hafiri-shop.up.railway.app; other=shop.example.com"
//   PANEL_LOGINS   "alhafiri:owner@alhafiri.local:full:PASSWORD; alhafiri:staff@alhafiri.local:staff:PASSWORD"
// Each can also be split per shop: SHOP_DOMAINS_CASTELLO, PANEL_LOGINS_CASTELLO, PREVIEW_LOGINS_CASTELLO.
import { join, dirname } from "node:path";
import { mkdirSync } from "node:fs";
import { openDb } from "../db/index";
import { createUser } from "../auth/session";
import { hashPassword } from "../auth/password";

const dbPath = process.env.DB_PATH ?? join(import.meta.dir, "..", "..", "data", "store.db");
mkdirSync(dirname(dbPath), { recursive: true });
const db = openDb(dbPath);
const list = (v: string | undefined) => (v ?? "").split(";").map((x) => x.trim()).filter(Boolean);
/** NAME plus every NAME_<SHOP> setting (e.g. PANEL_LOGINS_CASTELLO), so each new shop gets its own settings
 *  and adding one never means retyping (or overwriting) another shop's passwords. */
const allOf = (name: string) => Object.keys(process.env).filter((k) => k === name || k.startsWith(name + "_")).sort().flatMap((k) => list(process.env[k]));
const storeId = (slug: string) => (db.query("SELECT id FROM stores WHERE slug = ?").get(slug.toLowerCase()) as { id: number } | null)?.id ?? null;

async function upsertUser(sid: number | null, email: string, password: string, role: "operator" | "owner", access: "full" | "staff") {
  email = email.toLowerCase();
  const u = db.query("SELECT id, store_id, role FROM users WHERE email = ?").get(email) as { id: number; store_id: number | null; role: string } | null;
  if (u && (u.role !== role || u.store_id !== sid)) { console.error(`Login ${email} already belongs to another account; skipped.`); return; }
  if (u) db.query("UPDATE users SET password_hash = ?, access = ? WHERE id = ?").run(await hashPassword(password), access, u.id);
  else await createUser(db, { storeId: sid, email, password, role, access });
  console.log(`Login ready: ${email} (${role === "operator" ? "operator" : access === "staff" ? "staff" : "owner"})`);
}

const opEmail = process.env.OPERATOR_EMAIL, opPass = process.env.OPERATOR_PASSWORD;
if (opEmail && opPass) {
  if (opPass.length < 10) console.error("OPERATOR_PASSWORD needs at least 10 characters; operator login not set.");
  else await upsertUser(null, opEmail, opPass, "operator", "full");
}

for (const part of allOf("SHOP_DOMAINS")) {
  const [slug, domain] = part.split("=").map((x) => x?.trim().toLowerCase());
  const sid = slug ? storeId(slug) : null;
  if (!sid || !domain) { console.error(`SHOP_DOMAINS: can't use "${part}".`); continue; }
  const owner = db.query("SELECT store_id FROM store_domains WHERE domain = ?").get(domain) as { store_id: number } | null;
  if (owner && owner.store_id !== sid) { console.error(`SHOP_DOMAINS: ${domain} belongs to another shop.`); continue; }
  // the hosted address goes first, so links from the login page lead there
  const others = (db.query("SELECT domain FROM store_domains WHERE store_id = ? AND domain != ?").all(sid, domain) as { domain: string }[]).map((r) => r.domain);
  db.query("DELETE FROM store_domains WHERE store_id = ?").run(sid);
  for (const d of [domain, ...others]) db.query("INSERT INTO store_domains (domain, store_id) VALUES (?, ?)").run(d, sid);
  console.log(`Shop address: ${slug} → https://${domain}`);
}

for (const part of allOf("PANEL_LOGINS")) {
  const m = part.match(/^([a-z0-9-]+):([^:\s]+@[^:\s]+):(full|staff):(.{8,})$/i);
  const sid = m ? storeId(m[1]) : null;
  if (!m || !sid) { console.error(`PANEL_LOGINS: can't use an entry for "${part.split(":").slice(0, 2).join(":")}".`); continue; }
  await upsertUser(sid, m[2], m[4], "owner", m[3].toLowerCase() as "full" | "staff");
}
db.close();
