import { lastLogId } from "../catalog/stock-log";
// Fills a store with believable recent activity (orders, messages) so the
// control panel isn't empty when you show it to a client. Local demos only.
//   bun src/seed/demo-activity.ts <store-slug>      (skips stores that already have orders)
import type { Database } from "bun:sqlite";
import { placeOrder } from "../orders/checkout";
import { listZones } from "../orders/zones";
import { createUser } from "../auth/session";

const NAMES = ["محمد عيسى", "Rami Khoury", "أحمد سعادة", "George Qumsieh", "خليل عبيد", "Elias Salameh", "يوسف حداد", "Tony Nasser", "سامر زبون", "Fadi Hazboun", "عيسى قسيس", "Nader Awwad", "مالك الأطرش", "Jad Saca", "سليمان ثلجية", "Michel Banoura"];
export const DEMO_ADDRESS = "Demo address";
export const DEMO_CODE = "WELCOME10";
export const DEMO_MESSAGES = [
  ["Rami Khoury", "0599123456", "Do you have the leather jacket in XL? I can pass by on Saturday."],
  ["أحمد سعادة", "0568765432", "مرحبا، هل يوجد توصيل لرام الله؟ وكم السعر؟"],
  ["Elias Salameh", "0597001122", "Can you shorten trousers the same day?"],
];

export async function seedDemoActivity(db: Database, storeId: number, opts: { staffEmail?: string; staffPassword?: string } = {}): Promise<{ orders: number }> {
  if (opts.staffEmail && opts.staffPassword && !db.query("SELECT id FROM users WHERE email = ?").get(opts.staffEmail.toLowerCase())) {
    await createUser(db, { storeId, email: opts.staffEmail, password: opts.staffPassword, role: "owner", access: "staff" });
  }
  // A sample discount code and "Complete the look" pairs, so those features show in a demo.
  if (!(db.query("SELECT 1 FROM discount_codes WHERE store_id = ?").get(storeId))) {
    db.query("INSERT INTO discount_codes (store_id, code, percent) VALUES (?, ?, 10)").run(storeId, DEMO_CODE);
  }
  const ids = (db.query("SELECT id, pairs FROM products WHERE store_id = ? AND visible = 1 ORDER BY sort, created_at DESC, id DESC").all(storeId) as any[]);
  if (ids.length >= 3 && ids.every((r) => r.pairs === "[]")) {
    ids.forEach((r, i) => db.query("UPDATE products SET pairs = ? WHERE id = ?").run(JSON.stringify([ids[(i + 1) % ids.length].id, ids[(i + 2) % ids.length].id]), r.id));
  }
  seedDemoVisits(db, storeId);
  if ((db.query("SELECT COUNT(*) n FROM orders WHERE store_id = ?").get(storeId) as any).n > 0) return { orders: 0 };
  const zones = listZones(db, storeId);
  const variants = db.query(
    "SELECT v.id, v.stock FROM variants v JOIN products p ON p.id = v.product_id WHERE p.store_id = ? AND p.visible = 1 AND v.stock > 0 ORDER BY v.id",
  ).all(storeId) as { id: number; stock: number }[];
  if (!zones.length || !variants.length) return { orders: 0 };

  // deterministic "random" so every demo looks the same
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const plan: { daysAgo: number; status: string }[] = [];
  for (let d = 13; d >= 0; d--) {
    const count = d === 0 ? 2 : Math.floor(rnd() * 3);
    for (let i = 0; i < count; i++) {
      const status = d <= 0 ? "new" : d <= 1 ? (i ? "new" : "confirmed") : d <= 3 ? "out_for_delivery" : rnd() < 0.08 ? "cancelled" : "delivered";
      plan.push({ daysAgo: d, status });
    }
  }
  let made = 0;
  for (const [i, p] of plan.entries()) {
    const picks = [variants[Math.floor(rnd() * variants.length)]];
    if (rnd() < 0.35) picks.push(variants[Math.floor(rnd() * variants.length)]);
    const items = [...new Map(picks.map((v) => [v.id, { variantId: v.id, qty: 1 }])).values()];
    const zone = zones[Math.floor(rnd() * zones.length)];
    const mark = lastLogId(db);
    const res = placeOrder(db, storeId, {
      items, name: NAMES[i % NAMES.length], phone: `059${String(1000000 + Math.floor(rnd() * 8999999)).slice(0, 7)}`,
      zoneId: zone.id, address: DEMO_ADDRESS, notes: "", payment: "cod",
    });
    if (!res.ok) continue;
    // give the stock back: these are demo orders
    for (const it of items) db.query("UPDATE variants SET stock = stock + ? WHERE id = ?").run(it.qty, it.variantId);
    db.query("DELETE FROM stock_log WHERE id > ? AND store_id = ?").run(mark, storeId); // sample sales aren't real stock moves
    const minutes = Math.floor(rnd() * 600) + 9 * 60;
    db.query("UPDATE orders SET status = ?, created_at = datetime('now', ?, ?) WHERE id = ?")
      .run(p.status, `-${p.daysAgo} days`, `-${p.daysAgo === 0 ? Math.floor(rnd() * 180) : minutes} minutes`, res.order.id);
    made++;
  }
  for (const [name, phone, body] of DEMO_MESSAGES) db.query("INSERT INTO messages (store_id, name, phone, body) VALUES (?, ?, ?, ?)").run(storeId, name, phone, body);
  return { orders: made };
}

/**
 * Sixty days of believable visitor numbers (marked demo = 1, removed by clean-demo.ts), so the
 * Visitors part of Reports has something to show in a demo. Runs once per store.
 */
export function seedDemoVisits(db: Database, storeId: number): number {
  if (db.query("SELECT 1 FROM visit_stats WHERE store_id = ? LIMIT 1").get(storeId)) return 0;
  const products = (db.query("SELECT id FROM products WHERE store_id = ? AND visible = 1 ORDER BY sort, created_at DESC, id DESC LIMIT 12").all(storeId) as any[]).map((r) => String(r.id));
  let seed = 11;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const split = (total: number, shares: [string, number][]) => {
    let left = total;
    return shares.map(([key, share], i) => { const n = i === shares.length - 1 ? left : Math.round(total * share); left -= n; return [key, Math.max(0, n)] as [string, number]; });
  };
  const ins = db.query("INSERT INTO visit_stats (store_id, day, kind, key, demo, n) VALUES (?, ?, ?, ?, 1, ?) ON CONFLICT (store_id, day, kind, key, demo) DO UPDATE SET n = n + excluded.n");
  let total = 0;
  db.transaction(() => {
    for (let back = 59; back >= 0; back--) {
      const day = new Date(Date.now() + 2 * 3600_000 - back * 86_400_000).toISOString().slice(0, 10);
      const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
      const visits = Math.round((dow === 4 || dow === 5 ? 46 : 30) * (0.8 + rnd() * 0.5) * (1 + (59 - back) / 160));
      total += visits;
      ins.run(storeId, day, "visits", "all", visits);
      for (const [k, n] of split(visits, [["instagram", 0.46], ["direct", 0.24], ["whatsapp", 0.12], ["google", 0.1], ["facebook", 0.06], ["other", 0.02]])) if (n) ins.run(storeId, day, "source", k, n);
      for (const [k, n] of split(visits, [["phone", 0.78], ["computer", 0.17], ["tablet", 0.05]])) if (n) ins.run(storeId, day, "device", k, n);
      for (const [k, f] of [["home", 0.7], ["store", 0.95], ["product", 1.7], ["sales", 0.3], ["about", 0.1], ["contact", 0.12], ["cart", 0.25], ["checkout", 0.08]] as const) {
        const n = Math.round(visits * f * (0.85 + rnd() * 0.3));
        if (n) ins.run(storeId, day, "views", k, n);
      }
      products.forEach((id, i) => { const n = Math.round((visits * 1.7 * (products.length - i)) / ((products.length * (products.length + 1)) / 2)); if (n) ins.run(storeId, day, "product", id, n); });
    }
  })();
  return total;
}

if (import.meta.main) {
  const { openDb } = await import("../db/index");
  const { join } = await import("node:path");
  const slug = process.argv[2];
  const db = openDb(process.env.DB_PATH ?? join(import.meta.dir, "..", "..", "data", "store.db"));
  const store = db.query("SELECT id FROM stores WHERE slug = ?").get(slug ?? "") as any;
  if (!store) { console.log(`No store called "${slug}"`); process.exit(0); }
  const email = `staff@${slug}.local`, password = "staff-pass-123";
  const r = await seedDemoActivity(db, store.id, { staffEmail: email, staffPassword: password });
  await Bun.write(join(import.meta.dir, "..", "..", "stores", slug, "staff-login.txt"), `Staff (simple panel) login for ${slug}\nAddress: http://${slug}.localhost:3000/admin\nEmail: ${email}\nPassword: ${password}\n`);
  console.log(r.orders ? `Added ${r.orders} demo orders to ${slug}.` : `${slug} already has orders; left them alone.`);
}
