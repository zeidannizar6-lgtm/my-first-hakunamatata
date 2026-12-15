import { migrateGiftCards } from "../orders/giftcards";
import { migratePreviewLogins } from "../stores/preview-lock";
import { migrateCredits } from "../orders/credits";
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SCHEMA = readFileSync(join(import.meta.dir, "schema.sql"), "utf8");

export function openDb(path: string): Database {
  const db = new Database(path, { create: true });
  db.exec("PRAGMA foreign_keys = ON;");
  if (path !== ":memory:") db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
  db.exec(SCHEMA);
  migrate(db);
  oneTimeChanges(db);
  return db;
}

/** Changes asked for once, by name, applied a single time to the shops that exist. Each one touches only the
 *  settings it names, so everything else a shop has saved (in its panel or the operator's) stays as it is. */
function oneTimeChanges(db: Database): void {
  db.exec("CREATE TABLE IF NOT EXISTS one_time_changes (name TEXT PRIMARY KEY, at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now')))");
  const run = (name: string, fn: () => void) => {
    if (db.query("SELECT 1 FROM one_time_changes WHERE name = ?").get(name)) return;
    db.transaction(() => { fn(); db.query("INSERT INTO one_time_changes (name) VALUES (?)").run(name); })();
  };
  // 15 Dec 2026: no seasonal style and no 3D carousel in any shop.
  run("2026-12-15-no-season-no-ring", () => {
    for (const r of db.query("SELECT id, settings_json s, theme_json t FROM stores").all() as { id: number; s: string; t: string }[]) {
      const st = JSON.parse(r.s || "{}"), th = JSON.parse(r.t || "{}");
      st.season = "";
      if (Array.isArray(th.fx3d)) th.fx3d = th.fx3d.filter((x: string) => x !== "ring");
      db.query("UPDATE stores SET settings_json = ?, theme_json = ? WHERE id = ?").run(JSON.stringify(st), JSON.stringify(th), r.id);
    }
  });
}

/** Small additive migrations for databases created by older versions. */
function migrate(db: Database): void {
  const cols = (table: string) => (db.query(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
  if (!cols("images").includes("color")) db.exec("ALTER TABLE images ADD COLUMN color TEXT NOT NULL DEFAULT ''");
  if (!cols("products").includes("pairs")) db.exec("ALTER TABLE products ADD COLUMN pairs TEXT NOT NULL DEFAULT '[]'");
  if (!cols("stores").includes("status")) db.exec("ALTER TABLE stores ADD COLUMN status TEXT NOT NULL DEFAULT 'live'");
  if (!cols("products").includes("sort")) db.exec("ALTER TABLE products ADD COLUMN sort INTEGER NOT NULL DEFAULT 0");
  db.exec(`CREATE TABLE IF NOT EXISTS restock_requests (id INTEGER PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, size TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now')))`);
  // Daily visitor counts per shop: totals only, nothing about a person. demo = 1 marks sample numbers.
  db.exec(`CREATE TABLE IF NOT EXISTS visit_log (id INTEGER PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE, at TEXT NOT NULL, ip TEXT NOT NULL, country TEXT NOT NULL DEFAULT '', visitor TEXT NOT NULL, path TEXT NOT NULL, product_id INTEGER, entry INTEGER NOT NULL DEFAULT 0, source TEXT NOT NULL, referrer TEXT NOT NULL DEFAULT '', device TEXT NOT NULL, browser TEXT NOT NULL DEFAULT '', os TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL DEFAULT '', ua TEXT NOT NULL DEFAULT '')`);
  db.exec(`CREATE INDEX IF NOT EXISTS visit_log_store_at ON visit_log (store_id, at)`);
  for (const [c, t] of [["screen", "TEXT NOT NULL DEFAULT ''"], ["viewport", "TEXT NOT NULL DEFAULT ''"], ["tz", "TEXT NOT NULL DEFAULT ''"], ["langs", "TEXT NOT NULL DEFAULT ''"],
    ["net", "TEXT NOT NULL DEFAULT ''"], ["touch", "INTEGER"], ["dark", "INTEGER"], ["dur", "INTEGER"], ["scroll", "INTEGER"], ["actions", "TEXT NOT NULL DEFAULT ''"], ["referrer_full", "TEXT NOT NULL DEFAULT ''"]] as const)
    if (!cols("visit_log").includes(c)) db.exec(`ALTER TABLE visit_log ADD COLUMN ${c} ${t}`);
  db.exec(`CREATE TABLE IF NOT EXISTS visit_stats (store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE, day TEXT NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, demo INTEGER NOT NULL DEFAULT 0, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (store_id, day, kind, key, demo))`);
  if (!cols("orders").includes("discount")) db.exec("ALTER TABLE orders ADD COLUMN discount INTEGER NOT NULL DEFAULT 0");
  // round 4: reservations (kind), card payments (pay_state), credits
  for (const [c, def] of [["kind", "TEXT NOT NULL DEFAULT 'delivery'"], ["pay_state", "TEXT NOT NULL DEFAULT ''"], ["hold_until", "TEXT"], ["credits_used", "INTEGER NOT NULL DEFAULT 0"], ["credit_discount", "INTEGER NOT NULL DEFAULT 0"], ["gift_amount", "INTEGER NOT NULL DEFAULT 0"]] as const)
    if (!cols("orders").includes(c)) db.exec(`ALTER TABLE orders ADD COLUMN ${c} ${def}`);
  if (!cols("orders").includes("code")) db.exec("ALTER TABLE orders ADD COLUMN code TEXT NOT NULL DEFAULT ''");
  db.exec(`CREATE TABLE IF NOT EXISTS discount_codes (id INTEGER PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE, code TEXT NOT NULL, percent INTEGER NOT NULL CHECK (percent BETWEEN 1 AND 90), active INTEGER NOT NULL DEFAULT 1, uses INTEGER NOT NULL DEFAULT 0, max_uses INTEGER, ends_at TEXT, UNIQUE (store_id, code))`);
  if (!cols("users").includes("access")) db.exec("ALTER TABLE users ADD COLUMN access TEXT NOT NULL DEFAULT 'full' CHECK (access IN ('full','staff'))");
  migrateStockLog(db);
  migratePreviewLogins(db);
  migrateCredits(db);
  migrateGiftCards(db);
  db.exec(`CREATE TABLE IF NOT EXISTS collections (id INTEGER PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE, slug TEXT NOT NULL, name_ar TEXT NOT NULL DEFAULT '', name_en TEXT NOT NULL DEFAULT '', desc_ar TEXT NOT NULL DEFAULT '', desc_en TEXT NOT NULL DEFAULT '', cover TEXT, on_home INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0, launch_at TEXT, released INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE (store_id, slug))`);
  db.exec(`CREATE TABLE IF NOT EXISTS collection_products (collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, sort INTEGER NOT NULL DEFAULT 0, hold INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (collection_id, product_id))`);
  db.exec(`CREATE TABLE IF NOT EXISTS coming_signups (id INTEGER PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE, collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE, phone TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE (collection_id, phone))`);
  db.exec(`CREATE TABLE IF NOT EXISTS reviews (id INTEGER PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, name TEXT NOT NULL, rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5), body TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', verified INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','hidden')), featured INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`);
  db.exec(`CREATE INDEX IF NOT EXISTS order_items_product ON order_items (product_id, order_id)`);
  db.exec(`CREATE INDEX IF NOT EXISTS reviews_product ON reviews (product_id, status)`);
  db.exec(`CREATE TABLE IF NOT EXISTS site_pages (id INTEGER PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE, slug TEXT NOT NULL, title_ar TEXT NOT NULL DEFAULT '', title_en TEXT NOT NULL DEFAULT '', blocks_json TEXT NOT NULL DEFAULT '[]', in_menu INTEGER NOT NULL DEFAULT 1, in_footer INTEGER NOT NULL DEFAULT 1, visible INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE (store_id, slug))`);
  if (!cols("users").includes("perms")) db.exec("ALTER TABLE users ADD COLUMN perms TEXT NOT NULL DEFAULT ''");
  if (!cols("stores").includes("plan")) db.exec("ALTER TABLE stores ADD COLUMN plan TEXT NOT NULL DEFAULT 'free'");
  if (!cols("stores").includes("paid_until")) db.exec("ALTER TABLE stores ADD COLUMN paid_until TEXT");
  if (!cols("stores").includes("page_limit")) db.exec("ALTER TABLE stores ADD COLUMN page_limit INTEGER NOT NULL DEFAULT 10");
  db.exec(`CREATE TABLE IF NOT EXISTS store_payments (id INTEGER PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE, amount INTEGER NOT NULL DEFAULT 0, period TEXT NOT NULL, paid_until TEXT, note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`);
}

/** Stock history: triggers on variants record every change; stock_actor says who is acting (set by withActor). */
export function migrateStockLog(db: Database): void {
  db.exec(`
CREATE TABLE IF NOT EXISTS stock_actor (id INTEGER PRIMARY KEY CHECK (id = 1), label TEXT, reason TEXT);
INSERT OR IGNORE INTO stock_actor (id) VALUES (1);
CREATE TABLE IF NOT EXISTS stock_log (
  id INTEGER PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  product_id INTEGER, variant_id INTEGER, product_name TEXT NOT NULL DEFAULT '', product_name_en TEXT NOT NULL DEFAULT '',
  size TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT '', before INTEGER NOT NULL, after INTEGER NOT NULL,
  actor TEXT NOT NULL DEFAULT 'System', reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE INDEX IF NOT EXISTS stock_log_store ON stock_log (store_id, id);
CREATE TRIGGER IF NOT EXISTS stock_log_update AFTER UPDATE OF stock ON variants WHEN OLD.stock != NEW.stock BEGIN
  INSERT INTO stock_log (store_id, product_id, variant_id, product_name, product_name_en, size, color, before, after, actor, reason)
  SELECT p.store_id, p.id, NEW.id, p.name_ar, p.name_en, NEW.size, NEW.color, OLD.stock, NEW.stock, COALESCE(a.label, 'System'), COALESCE(a.reason, '')
  FROM products p JOIN stock_actor a ON a.id = 1 WHERE p.id = NEW.product_id;
END;
CREATE TRIGGER IF NOT EXISTS stock_log_insert AFTER INSERT ON variants WHEN NEW.stock > 0 BEGIN
  INSERT INTO stock_log (store_id, product_id, variant_id, product_name, product_name_en, size, color, before, after, actor, reason)
  SELECT p.store_id, p.id, NEW.id, p.name_ar, p.name_en, NEW.size, NEW.color, 0, NEW.stock, COALESCE(a.label, 'System'), COALESCE(a.reason, '')
  FROM products p JOIN stock_actor a ON a.id = 1 WHERE p.id = NEW.product_id;
END;
CREATE TRIGGER IF NOT EXISTS stock_log_delete AFTER DELETE ON variants WHEN OLD.stock > 0 BEGIN
  INSERT INTO stock_log (store_id, product_id, variant_id, product_name, product_name_en, size, color, before, after, actor, reason)
  SELECT p.store_id, p.id, OLD.id, p.name_ar, p.name_en, OLD.size, OLD.color, OLD.stock, 0, COALESCE(a.label, 'System'), COALESCE(NULLIF(a.reason, ''), 'Size removed')
  FROM products p JOIN stock_actor a ON a.id = 1 WHERE p.id = OLD.product_id;
END;`);
}
