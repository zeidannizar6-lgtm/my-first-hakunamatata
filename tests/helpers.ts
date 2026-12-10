import type { Database } from "bun:sqlite";
import { openDb } from "../src/db/index";
import { createApp } from "../src/server";
import type { Store } from "../src/types";
import { getStoreById } from "../src/stores/resolve";

export function makeTestDb(): Database {
  return openDb(":memory:");
}

let counter = 0;
export function makeStore(
  db: Database,
  overrides: { slug?: string; name?: string; domains?: string[]; defaultLocale?: "ar" | "en" } = {},
): Store {
  counter++;
  const slug = overrides.slug ?? `store${counter}`;
  const name = overrides.name ?? `Store ${counter}`;
  const row = db
    .query("INSERT INTO stores (slug, name, default_locale, theme_json, settings_json) VALUES (?, ?, ?, '{}', '{}') RETURNING id")
    .get(slug, name, overrides.defaultLocale ?? "ar") as { id: number };
  for (const d of overrides.domains ?? []) {
    db.query("INSERT INTO store_domains (domain, store_id) VALUES (?, ?)").run(d, row.id);
  }
  return getStoreById(db, row.id)!;
}

export type App = ReturnType<typeof createApp>;

export function request(app: App, path: string, init: RequestInit = {}, host = "demo.localhost"): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("host", host);
  return app.fetch(new Request(`http://${host}${path}`, { ...init, headers }));
}
