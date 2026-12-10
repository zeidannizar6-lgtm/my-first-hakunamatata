// Removes the sample orders, sample messages, sample visitor numbers and the demo staff login added by demo-activity.ts.
// Run before handing a store to its owner:   bun src/seed/clean-demo.ts <store-slug>
import type { Database } from "bun:sqlite";
import { DEMO_ADDRESS, DEMO_CODE, DEMO_MESSAGES } from "./demo-activity";

export function cleanDemo(db: Database, slug: string): { orders: number; messages: number; logins: number; visits: number } {
  const store = db.query("SELECT id FROM stores WHERE slug = ?").get(slug) as { id: number } | null;
  if (!store) return { orders: 0, messages: 0, logins: 0, visits: 0 };
  return db.transaction(() => {
    const orders = db.query("DELETE FROM orders WHERE store_id = ? AND address = ?").run(store.id, DEMO_ADDRESS).changes;
    let messages = 0;
    for (const [name, phone, body] of DEMO_MESSAGES) messages += db.query("DELETE FROM messages WHERE store_id = ? AND name = ? AND phone = ? AND body = ?").run(store.id, name, phone, body).changes;
    db.query("DELETE FROM discount_codes WHERE store_id = ? AND code = ? AND uses = 0").run(store.id, DEMO_CODE);
    const logins = db.query("DELETE FROM users WHERE store_id = ? AND access = 'staff' AND email = ?").run(store.id, `staff@${slug}.local`).changes;
    const visits = db.query("DELETE FROM visit_stats WHERE store_id = ? AND demo = 1").run(store.id).changes;
    return { orders, messages, logins, visits };
  })();
}

if (import.meta.main) {
  const { openDb } = await import("../db/index");
  const { join } = await import("node:path");
  const { rmSync } = await import("node:fs");
  const slug = process.argv[2];
  if (!slug) { console.log("Usage: bun src/seed/clean-demo.ts <store-slug>"); process.exit(1); }
  const db = openDb(process.env.DB_PATH ?? join(import.meta.dir, "..", "..", "data", "store.db"));
  const r = cleanDemo(db, slug);
  rmSync(join(import.meta.dir, "..", "..", "stores", slug, "staff-login.txt"), { force: true });
  console.log(`Removed ${r.orders} sample orders, ${r.messages} sample messages, ${r.visits} rows of sample visitor numbers and ${r.logins} demo staff login from ${slug}.`);
}
