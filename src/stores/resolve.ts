import type { Database } from "bun:sqlite";
import { DEFAULT_SETTINGS, DEFAULT_THEME, type Store } from "../types";
import { sanitizeTheme } from "../render/theme";

type StoreRow = {
  id: number;
  slug: string;
  name: string;
  default_locale: string;
  theme_json: string;
  settings_json: string;
  status?: string;
  plan?: string;
  paid_until?: string | null;
  page_limit?: number;
};

function parse<T>(json: string, fallback: T): T {
  try {
    return { ...fallback, ...JSON.parse(json) };
  } catch {
    return { ...fallback };
  }
}

export function rowToStore(r: StoreRow): Store {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    defaultLocale: r.default_locale === "en" ? "en" : "ar",
    theme: sanitizeTheme(parse(r.theme_json, DEFAULT_THEME)),
    settings: parse(r.settings_json, DEFAULT_SETTINGS),
    status: r.status === "paused" ? "paused" : "live",
    plan: r.plan ?? "free",
    paidUntil: r.paid_until ?? null,
    pageLimit: r.page_limit ?? 10,
  };
}

export function normalizeHost(host: string): string {
  let h = host.trim().toLowerCase();
  h = h.replace(/:\d+$/, "");
  if (h.startsWith("www.")) h = h.slice(4);
  return h;
}

export function getStoreById(db: Database, id: number): Store | null {
  const r = db.query("SELECT * FROM stores WHERE id = ?").get(id) as StoreRow | null;
  return r ? rowToStore(r) : null;
}

export function resolveStore(db: Database, host: string): Store | null {
  const h = normalizeHost(host);
  if (!h) return null;
  const byDomain = db
    .query("SELECT s.* FROM stores s JOIN store_domains d ON d.store_id = s.id WHERE d.domain = ?")
    .get(h) as StoreRow | null;
  if (byDomain) return rowToStore(byDomain);
  const m = h.match(/^([a-z0-9-]+)\.localhost$/);
  if (m) {
    const r = db.query("SELECT * FROM stores WHERE slug = ?").get(m[1]) as StoreRow | null;
    if (r) return rowToStore(r);
  }
  return null;
}
