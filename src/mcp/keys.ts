import type { Database } from "bun:sqlite";
import { createHash, timingSafeEqual } from "node:crypto";
import { randomToken } from "../auth/session";
import type { Store } from "../types";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** Creates a key and returns it once. Only a prefix and a hash are stored. */
export function createKey(db: Database, storeId: number): string {
  const slug = (db.query("SELECT slug FROM stores WHERE id = ?").get(storeId) as any).slug;
  const key = `sk_${slug}_${randomToken(24)}`;
  db.query("INSERT INTO ai_keys (store_id, prefix, key_hash) VALUES (?, ?, ?)").run(storeId, key.slice(0, slug.length + 8), sha(key));
  return key;
}

export function verifyKey(db: Database, store: Store, key: string | null): boolean {
  if (!key || key.length > 200) return false;
  const h = sha(key);
  const row = db.query("SELECT key_hash FROM ai_keys WHERE key_hash = ? AND store_id = ? AND revoked_at IS NULL").get(h, store.id) as any;
  return !!row && timingSafeEqual(Buffer.from(row.key_hash), Buffer.from(h));
}

export function revokeKey(db: Database, storeId: number, keyId: number): boolean {
  return db.query("UPDATE ai_keys SET revoked_at = datetime('now') WHERE id = ? AND store_id = ? AND revoked_at IS NULL").run(keyId, storeId).changes > 0;
}

export function listKeys(db: Database, storeId: number): { id: number; prefix: string; createdAt: string; revokedAt: string | null }[] {
  return (db.query("SELECT id, prefix, created_at, revoked_at FROM ai_keys WHERE store_id = ? ORDER BY id DESC").all(storeId) as any[]).map((r) => ({
    id: r.id, prefix: r.prefix, createdAt: r.created_at, revokedAt: r.revoked_at,
  }));
}
