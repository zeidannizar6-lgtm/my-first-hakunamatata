import type { Database } from "bun:sqlite";
import { createHmac, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { hashPassword } from "../auth/password";

/**
 * Private preview: a shop that isn't sold yet is hidden behind the one login page.
 * Whoever logs in there with the shop's preview username and password can browse it as a customer.
 */
export function migratePreviewLogins(db: Database): void {
  db.exec(`CREATE TABLE IF NOT EXISTS preview_logins (store_id INTEGER PRIMARY KEY REFERENCES stores(id) ON DELETE CASCADE, username TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL)`);
}

export const cleanUsername = (u: string) => u.trim().toLowerCase().slice(0, 60);
export const validUsername = (u: string) => /^[a-z0-9][a-z0-9._-]{2,59}$/.test(u);

export async function setPreviewLogin(db: Database, storeId: number, username: string, password: string): Promise<void> {
  const u = cleanUsername(username);
  if (!validUsername(u)) throw new Error("The preview username can use letters, numbers, dots and dashes (3 or more).");
  if (password.length < 8) throw new Error("The preview password needs at least 8 characters.");
  const taken = db.query("SELECT store_id FROM preview_logins WHERE username = ?").get(u) as { store_id: number } | null;
  if (taken && taken.store_id !== storeId) throw new Error("Another shop already uses that preview username.");
  db.query("INSERT INTO preview_logins (store_id, username, password_hash) VALUES (?, ?, ?) ON CONFLICT(store_id) DO UPDATE SET username = excluded.username, password_hash = excluded.password_hash")
    .run(storeId, u, await hashPassword(password));
}

export function clearPreviewLogin(db: Database, storeId: number): void {
  db.query("DELETE FROM preview_logins WHERE store_id = ?").run(storeId);
}

export function previewUsername(db: Database, storeId: number): string | null {
  return (db.query("SELECT username FROM preview_logins WHERE store_id = ?").get(storeId) as { username: string } | null)?.username ?? null;
}

export function findPreviewLogin(db: Database, username: string): { storeId: number; hash: string } | null {
  const r = db.query("SELECT store_id, password_hash FROM preview_logins WHERE username = ?").get(cleanUsername(username)) as { store_id: number; password_hash: string } | null;
  return r ? { storeId: r.store_id, hash: r.password_hash } : null;
}

// ---- the pass a visitor carries after logging in (a signed cookie on the shop's own address) ----
const PASS = "shop_pass";
const DAYS = 14;
const secret = () => process.env.APP_SECRET ?? "dev-secret-change-me";
const sign = (v: string) => createHmac("sha256", secret()).update(`preview:${v}`).digest("base64url");

export function passCookie(storeId: number): string {
  const v = `${storeId}.${Date.now() + DAYS * 864e5}`;
  const secure = process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test" ? "" : " Secure;";
  return `${PASS}=${v}.${sign(v)}; HttpOnly;${secure} SameSite=Lax; Path=/; Max-Age=${DAYS * 86400}`;
}

/** The shop this visitor's (valid) preview pass is for, if any. */
export function passStoreId(req: Request): number | null {
  const raw = (req.headers.get("cookie") ?? "").split(/;\s*/).find((c) => c.startsWith(`${PASS}=`))?.slice(PASS.length + 1);
  const id = Number(raw?.split(".")[0]);
  return id > 0 && hasPass(req, id) ? id : null;
}

/**
 * One shared web address for every shop that isn't sold yet (PREVIEW_HOST, e.g. clothes-shops.up.railway.app).
 * Hosts like Railway limit how many addresses one site may have, so unsold shops share this one:
 * the visitor's login decides which shop it shows. A sold shop (no preview lock) uses its own domain.
 */
export function previewHost(): string | null {
  const h = (process.env.PREVIEW_HOST ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/:].*$/, "");
  return h || null;
}

export function hasPass(req: Request, storeId: number): boolean {
  const raw = (req.headers.get("cookie") ?? "").split(/;\s*/).find((c) => c.startsWith(`${PASS}=`))?.slice(PASS.length + 1);
  if (!raw) return false;
  const [id, exp, sig] = raw.split(".");
  if (!id || !exp || !sig || Number(id) !== storeId || Number(exp) < Date.now()) return false;
  const want = Buffer.from(sign(`${id}.${exp}`)), got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

export const isLocked = (db: Database, storeId: number) => !!db.query("SELECT 1 FROM preview_logins WHERE store_id = ?").get(storeId);

/**
 * Preview logins kept outside the code (so they never end up on GitHub):
 *  - the PREVIEW_LOGINS setting: "alhafiri=username:password; other=user:pass"
 *    (or one setting per shop: PREVIEW_LOGINS_CASTELLO="castello=username:password")
 *  - a preview-logins.txt file next to the program: one "shop-slug username password" per line
 */
export async function applyPreviewLogins(db: Database, file = "preview-logins.txt"): Promise<string[]> {
  const rows: [string, string, string][] = [];
  const settings = Object.keys(process.env).filter((k) => k === "PREVIEW_LOGINS" || k.startsWith("PREVIEW_LOGINS_")).sort();
  for (const part of settings.flatMap((k) => (process.env[k] ?? "").split(";"))) {
    const m = part.trim().match(/^([a-z0-9-]+)=([^:\s]+):(.+)$/i);
    if (m) rows.push([m[1], m[2], m[3].trim()]);
  }
  if (existsSync(file)) {
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.trim().match(/^([a-z0-9-]+)\s+(\S+)\s+(\S+)$/i);
      if (m && !line.trim().startsWith("#")) rows.push([m[1], m[2], m[3]]);
    }
  }
  const done: string[] = [];
  for (const [slug, user, pass] of rows) {
    const st = db.query("SELECT id FROM stores WHERE slug = ?").get(slug.toLowerCase()) as { id: number } | null;
    if (!st) { console.error(`Preview login: no shop called "${slug}".`); continue; }
    try { await setPreviewLogin(db, st.id, user, pass); done.push(slug); }
    catch (e) { console.error(`Preview login for ${slug}: ${(e as Error).message}`); }
  }
  return done;
}

/** One-time links that carry a visitor from the login page to the shop's own address (where the pass is set). */
const handovers = new Map<string, { storeId: number; expires: number }>();
export function makeHandover(storeId: number, token: string): void {
  const now = Date.now();
  for (const [k, v] of handovers) if (v.expires < now) handovers.delete(k);
  handovers.set(token, { storeId, expires: now + 60_000 });
}
/** The shop a login link is for, without using it up (the shared preview address needs it to pick the shop). */
export function peekHandover(token: string | null): number | null {
  const h = token ? handovers.get(token) : undefined;
  return h && h.expires > Date.now() ? h.storeId : null;
}
export function useHandover(token: string | null, storeId: number): boolean {
  const h = token ? handovers.get(token) : undefined;
  if (!h) return false;
  handovers.delete(token!);
  return h.storeId === storeId && h.expires > Date.now();
}

/** Where the one login page lives, as seen from this request's address. */
export function loginPageUrl(host: string): string {
  const opHost = process.env.OPERATOR_HOST ?? "admin.localhost";
  const port = host.includes(":") && !opHost.includes(":") && opHost.endsWith("localhost") ? `:${host.split(":")[1]}` : "";
  const proto = opHost.endsWith("localhost") || opHost.includes("localhost:") ? "http" : "https";
  return `${proto}://${opHost}${port}/login`;
}
