import { test, expect } from "bun:test";
import { makeTestDb, makeStore } from "./helpers";
import { createProduct, getProduct } from "../src/catalog/products";
import { createZone } from "../src/orders/zones";
import { seedDemoActivity } from "../src/seed/demo-activity";

function setup() {
  const db = makeTestDb();
  const s = makeStore(db, { slug: "alpha", name: "Alpha" });
  createZone(db, s.id, { cityAr: "بيت لحم", cityEn: "Bethlehem", fee: 1500 });
  const ids = [1, 2, 3].map((i) => createProduct(db, s.id, { categoryId: null, nameAr: `قطعة ${i}`, nameEn: `Piece ${i}`, descAr: "", descEn: "", price: 10000 * i, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "", stock: 5 }] }));
  return { db, s, ids };
}

test("demo activity fills an empty store with orders over the last two weeks, without using up stock", async () => {
  const { db, s, ids } = setup();
  const r = await seedDemoActivity(db, s.id);
  expect(r.orders).toBeGreaterThanOrEqual(10);
  const span = db.query("SELECT julianday(MAX(created_at)) - julianday(MIN(created_at)) d FROM orders WHERE store_id = ?").get(s.id) as any;
  expect(span.d).toBeGreaterThan(7);
  const statuses = (db.query("SELECT DISTINCT status FROM orders WHERE store_id = ?").all(s.id) as any[]).map((x) => x.status);
  expect(statuses).toContain("new");
  expect(statuses).toContain("delivered");
  for (const id of ids) expect(getProduct(db, s.id, id)!.variants[0].stock).toBe(5);
  expect((db.query("SELECT COUNT(*) n FROM messages WHERE store_id = ?").get(s.id) as any).n).toBeGreaterThan(0);
});

test("demo activity does nothing when the store already has orders", async () => {
  const { db, s } = setup();
  await seedDemoActivity(db, s.id);
  const before = (db.query("SELECT COUNT(*) n FROM orders").get() as any).n;
  const r = await seedDemoActivity(db, s.id);
  expect(r.orders).toBe(0);
  expect((db.query("SELECT COUNT(*) n FROM orders").get() as any).n).toBe(before);
});

test("demo activity creates a staff login when asked", async () => {
  const { db, s } = setup();
  await seedDemoActivity(db, s.id, { staffEmail: "staff@alpha.test", staffPassword: "staff-pass-123" });
  const u = db.query("SELECT access, store_id FROM users WHERE email = 'staff@alpha.test'").get() as any;
  expect(u.access).toBe("staff");
  expect(u.store_id).toBe(s.id);
});

test("demo activity adds sample visitor numbers once, even to a store that already has orders", async () => {
  const { db, s } = setup();
  db.query("INSERT INTO orders (store_id, number, customer_name, phone, address, payment, subtotal, delivery_fee, total) VALUES (?, 1001, 'Real', '970599000000', 'x', 'cod', 100, 0, 100)").run(s.id);
  await seedDemoActivity(db, s.id);
  const rows = db.query("SELECT kind, SUM(n) n, MIN(demo) d FROM visit_stats WHERE store_id = ? GROUP BY kind").all(s.id) as any[];
  const by = Object.fromEntries(rows.map((r) => [r.kind, r.n]));
  expect(rows.every((r) => r.d === 1)).toBe(true);
  expect(by.visits).toBeGreaterThan(500);
  expect(by.source).toBe(by.visits);
  expect(by.device).toBe(by.visits);
  expect(by.views).toBeGreaterThan(by.visits);
  const days = (db.query("SELECT COUNT(DISTINCT day) n FROM visit_stats WHERE store_id = ? AND kind = 'visits'").get(s.id) as any).n;
  expect(days).toBe(60);
  await seedDemoActivity(db, s.id);
  expect((db.query("SELECT SUM(n) n FROM visit_stats WHERE store_id = ? AND kind = 'visits'").get(s.id) as any).n).toBe(by.visits);
});

test("cleaning a demo store removes sample visits and keeps real ones", async () => {
  const { db, s } = setup();
  await seedDemoActivity(db, s.id);
  db.query("INSERT INTO visit_stats (store_id, day, kind, key, demo, n) VALUES (?, '2026-12-08', 'visits', 'all', 0, 3)").run(s.id);
  const { cleanDemo } = await import("../src/seed/clean-demo");
  const r = cleanDemo(db, "alpha");
  expect(r.visits).toBeGreaterThan(0);
  expect((db.query("SELECT COUNT(*) n FROM visit_stats WHERE store_id = ? AND demo = 1").get(s.id) as any).n).toBe(0);
  expect((db.query("SELECT SUM(n) n FROM visit_stats WHERE store_id = ? AND demo = 0").get(s.id) as any).n).toBe(3);
});
