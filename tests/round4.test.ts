import { test, expect, beforeEach } from "bun:test";
import { resetLoginLimits } from "../src/auth/ratelimit";
import { createProduct, getProduct } from "../src/catalog/products";
import { setup, input, shop, post } from "./round4-helpers";

beforeEach(() => resetLoginLimits());

test("return policy: a sensible default page, editable by the owner, linked from the footer, every piece and checkout", async () => {
  const env = await setup();
  const p = createProduct(env.db, env.store.id, input());
  const page = await shop(env, "/returns");
  expect(page).toContain("Return policy");
  expect(page).toMatch(/days/);
  await post(env, "/admin/pages", { returns_policy_en: "Exchange within 3 days with the receipt.\n\n- Sale items: exchange only", returns_policy_ar: "تبديل خلال 3 أيام مع الفاتورة." });
  const edited = await shop(env, "/returns");
  expect(edited).toContain("Exchange within 3 days with the receipt.");
  expect(edited).toContain("<li>Sale items: exchange only</li>");
  expect(await shop(env, "/returns?lang=ar")).toContain("تبديل خلال 3 أيام");
  for (const path of ["/", `/store/${p}`, "/checkout"]) expect(await shop(env, path)).toContain('href="/returns"');
});

test("an unpaid card order and an open reservation don't count as sales anywhere (best sellers, reports, customers, verified buyer); a finished reservation does", async () => {
  const { placeOrder } = await import("../src/orders/checkout");
  const { bestSellers } = await import("../src/catalog/products");
  const { salesTotals, customerList } = await import("../src/reports/sales");
  const { addReview } = await import("../src/catalog/reviews");
  const env = await setup();
  const p = createProduct(env.db, env.store.id, input());
  const vid = getProduct(env.db, env.store.id, p)!.variants[0].id;
  const place = () => { const r = placeOrder(env.db, env.store.id, { items: [{ variantId: vid, qty: 2 }], name: "Lina", phone: "0591112222", zoneId: env.zone, address: "a", notes: "", payment: "cod" }); if (!r.ok) throw new Error(r.error); return r.order; };
  const card = place(); env.db.query("UPDATE orders SET pay_state = 'pending' WHERE id = ?").run(card.id);
  const resv = place(); env.db.query("UPDATE orders SET kind = 'reserve' WHERE id = ?").run(resv.id);
  const today = new Date().toISOString().slice(0, 10);
  const range = { from: "2000-01-01", to: "2100-01-01" };
  expect(bestSellers(env.db, env.store.id)).toEqual([]);
  expect(salesTotals(env.db, env.store.id, range as any).orders).toBe(0);
  expect(customerList(env.db, env.store.id, {})).toEqual([]);
  const rid = addReview(env.db, env.store.id, p, { name: "L", rating: 5, body: "x", phone: "970591112222", approve: true });
  expect((env.db.query("SELECT verified FROM reviews WHERE id = ?").get(rid) as any).verified).toBe(0);
  env.db.query("UPDATE orders SET status = 'delivered' WHERE id = ?").run(resv.id);
  expect(bestSellers(env.db, env.store.id).length).toBe(1);
  expect(salesTotals(env.db, env.store.id, range as any).orders).toBe(1);
  void today;
});
