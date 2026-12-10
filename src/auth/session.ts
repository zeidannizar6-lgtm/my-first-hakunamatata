import type { Database } from "bun:sqlite";
import type { User } from "../types";
import { hashPassword } from "./password";

const COOKIE = "sid";
const TTL_MS = 14 * 24 * 60 * 60 * 1000;

export function randomToken(bytes = 32): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString("base64url");
}

export async function createUser(
  db: Database,
  u: { storeId: number | null; email: string; password: string; role: "owner" | "operator"; access?: "full" | "staff" },
): Promise<number> {
  const hash = await hashPassword(u.password);
  const row = db
    .query("INSERT INTO users (store_id, email, password_hash, role, access) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .get(u.storeId, u.email.trim().toLowerCase(), hash, u.role, u.access === "staff" ? "staff" : "full") as { id: number };
  return row.id;
}

export function createSession(
  db: Database,
  userId: number,
  opts: { impersonatedStoreId?: number } = {},
): { id: string; csrf: string } {
  const id = randomToken();
  const csrf = randomToken();
  db.query("INSERT INTO sessions (id, user_id, csrf, impersonated, store_id, expires_at) VALUES (?, ?, ?, ?, ?, ?)").run(
    id,
    userId,
    csrf,
    opts.impersonatedStoreId ? 1 : 0,
    opts.impersonatedStoreId ?? null,
    Date.now() + TTL_MS,
  );
  return { id, csrf };
}

export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

export type SessionInfo = { id: string; user: User; csrf: string; impersonatedStoreId: number | null };

export function getSession(db: Database, req: Request): SessionInfo | null {
  const sid = readCookie(req, COOKIE);
  if (!sid) return null;
  const r = db
    .query(
      `SELECT s.id sid, s.csrf, s.expires_at, s.impersonated, s.store_id imp_store, u.id, u.store_id, u.email, u.role, u.access, u.perms
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`,
    )
    .get(sid) as any;
  if (!r) return null;
  if (r.expires_at < Date.now()) {
    db.query("DELETE FROM sessions WHERE id = ?").run(sid);
    return null;
  }
  return {
    id: r.sid,
    csrf: r.csrf,
    impersonatedStoreId: r.impersonated ? r.imp_store : null,
    user: { id: r.id, storeId: r.store_id, email: r.email, role: r.role, access: r.access === "staff" ? "staff" : "full", perms: String(r.perms ?? "").split(",").filter(Boolean) },
  };
}

export function destroySession(db: Database, id: string): void {
  db.query("DELETE FROM sessions WHERE id = ?").run(id);
}

export function sessionCookie(id: string): string {
  const secure = process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test" ? "" : " Secure;";
  return `${COOKIE}=${id}; HttpOnly;${secure} SameSite=Lax; Path=/; Max-Age=${TTL_MS / 1000}`;
}

export function clearSessionCookie(): string {
  return `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}
