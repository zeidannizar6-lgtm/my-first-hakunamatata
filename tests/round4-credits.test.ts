import { test, expect, beforeEach } from "bun:test";
import { request } from "./helpers";
import { createProduct, getProduct } from "../src/catalog/products";
import { resetLoginLimits } from "../src/auth/ratelimit";
import { setup, input, shop, post, owner, type Env } from "./round4-helpers";

beforeEach(() => resetLoginLimits());
// 100 ₪ spent = 1 credit; 5 credits = 50 ₪ off (the owner's own example)
const RULES = { creditsOn: true, creditEvery: 10000, creditRedeemN: 5, creditRedeemValue: 5000 };
const vid = (env: Env, pid: number) => getProduct(env.db, env.store.id, pid)!.variants[0].id;
const PHONE = "0591112222", FULL = "970591112222";
function checkout(env: Env, pid: number, qty: number, extra: Record<string, string> = {}) {
  return post(env, "/checkout", { items: JSON.stringify([{ variantId: vid(env, pid), qty }]), name: "Lina", phone: PHONE, zone: String(env.zone), address: "Main st", payment: "cod", ...extra }, false);
}
const last = (env: Env) => env.db.query("SELECT * FROM orders ORDER BY id DESC LIMIT 1").get() as any;
const balance = async (env: Env) => {
  const { creditBalance } = await import("../src/orders/credits");
  return creditBalance(env.db, env.store.id, FULL);
};
const setStatus = (env: Env, id: number, status: string) => post(env, `/admin/orders/${id}/status`, { status });

test("credits are earned only when an order is delivered (on the goods, not delivery), once, and taken back if it's cancelled later", async () => {
  const env = await setup(RULES);
  const p = createProduct(env.db, env.store.id, input({ price: 25000, variants: [{ size: "M", color: "", stock: 20 }] }));
  await checkout(env, p, 2); // 500 ₪ of goods + 20 ₪ delivery
  const o = last(env);
  expect(await balance(env)).toBe(0);
  await setStatus(env, o.id, "confirmed");
  expect(await balance(env)).toBe(0);
  await setStatus(env, o.id, "delivered");
  expect(await balance(env)).toBe(5);
  await setStatus(env, o.id, "out_for_delivery"); await setStatus(env, o.id, "delivered");
  expect(await balance(env)).toBe(5);
  await setStatus(env, o.id, "cancelled");
  expect(await balance(env)).toBe(0);
});

test("credits off: nothing is earned, nothing is offered at checkout", async () => {
  const env = await setup();
  const p = createProduct(env.db, env.store.id, input({ price: 50000 }));
  await checkout(env, p, 1);
  await setStatus(env, last(env).id, "delivered");
  expect(await balance(env)).toBe(0);
  expect(await shop(env, "/checkout")).not.toContain('name="useCredits"');
});

test("spending: whole steps only (5 credits = 50 ₪), never more than the goods, saved on the order, refunded if the order is cancelled", async () => {
  const env = await setup(RULES);
  const p = createProduct(env.db, env.store.id, input({ price: 60000, variants: [{ size: "M", color: "", stock: 20 }] }));
  await checkout(env, p, 2); await setStatus(env, last(env).id, "delivered"); // 1200 ₪ → 12 credits
  expect(await balance(env)).toBe(12);
  expect(await shop(env, "/checkout")).toContain('name="useCredits"');
  const cheap = createProduct(env.db, env.store.id, input({ price: 7000 }));
  await checkout(env, cheap, 1, { useCredits: "1" }); // 70 ₪ of goods: only one 50 ₪ step fits
  const o = last(env);
  expect([o.credits_used, o.credit_discount, o.total]).toEqual([5, 5000, 7000 - 5000 + 2000]);
  expect(await balance(env)).toBe(7);
  await setStatus(env, o.id, "cancelled");
  expect(await balance(env)).toBe(12);
  await checkout(env, p, 1, { useCredits: "1" }); // 600 ₪: both full steps (10 credits = 100 ₪)
  expect([last(env).credits_used, last(env).credit_discount]).toEqual([10, 10000]);
  expect(await balance(env)).toBe(2);
});

test("the checkout preview tells the shopper what their credits take off, and nothing else about the number", async () => {
  const env = await setup(RULES);
  const p = createProduct(env.db, env.store.id, input({ price: 60000, variants: [{ size: "M", color: "", stock: 20 }] }));
  await checkout(env, p, 1); await setStatus(env, last(env).id, "delivered");
  const r = await request(env.app, "/cart/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: [{ variantId: vid(env, p), qty: 1 }], phone: PHONE, useCredits: true, locale: "en" }) }, "alpha.localhost");
  const j: any = await r.json();
  expect(j.creditDiscount).toBe(5000);
  expect(JSON.stringify(j)).not.toContain("Lina");
  expect(j.creditBalance).toBeUndefined();
});

test("in-store sales with a phone earn credits; the owner sees each customer's credits and the orders behind them, and can correct them", async () => {
  const env = await setup(RULES);
  const p = createProduct(env.db, env.store.id, input({ price: 30000, variants: [{ size: "M", color: "", stock: 20 }] }));
  await post(env, "/admin/sell", { [`q_${vid(env, p)}`]: "1", phone: PHONE, discount: "0" });
  expect(await balance(env)).toBe(3);
  await checkout(env, p, 1); const online = last(env); await setStatus(env, online.id, "delivered");
  expect(await balance(env)).toBe(6);
  const list = await (await owner(env, "/admin/credits?lang=en")).text();
  expect(list).toContain(`href="/admin/credits/${FULL}"`);
  const page = await (await owner(env, `/admin/credits/${FULL}?lang=en`)).text();
  expect(page).toContain(`/admin/orders/${online.id}`);
  expect(page).toContain("#" + online.number);
  await post(env, `/admin/credits/${FULL}`, { delta: "-2", note: "Gift card mix-up" });
  expect(await balance(env)).toBe(4);
  expect(await (await owner(env, `/admin/credits/${FULL}?lang=en`)).text()).toContain("Gift card mix-up");
  await post(env, `/admin/credits/${FULL}`, { delta: "-50", note: "too much" }); // can't go below zero
  expect(await balance(env)).toBe(4);
  expect(await (await owner(env, "/admin/customers?lang=en")).text()).toContain(">4<");
});

test("the owner sets the rules on the Payments page; nonsense values are refused", async () => {
  const env = await setup();
  await post(env, "/admin/payments", { creditsOn: "1", creditEvery: "50", creditRedeemN: "10", creditRedeemValue: "25", cardDemo: "1", reserveOn: "1", reserveDays: ["2", "7"], reserveMaxPieces: "4" });
  const st = JSON.parse((env.db.query("SELECT settings_json s FROM stores").get() as any).s);
  expect(st).toMatchObject({ creditsOn: true, creditEvery: 5000, creditRedeemN: 10, creditRedeemValue: 2500, cardDemo: true, reserveOn: true, reserveDays: [2, 7], reserveMaxPieces: 4 });
  const bad = await post(env, "/admin/payments", { creditsOn: "1", creditEvery: "0", creditRedeemN: "x", creditRedeemValue: "-3" });
  expect(bad.status).toBe(400);
  const page = await (await owner(env, "/admin/payments?lang=en")).text();
  expect(page).toContain("Every ₪50 spent earns 1 credit");
});

test("a reservation bought in the shop earns credits on what was bought", async () => {
  const env = await setup({ ...RULES, reserveOn: true, reserveDays: [3] });
  const a = createProduct(env.db, env.store.id, input({ price: 20000 }));
  const b = createProduct(env.db, env.store.id, input({ price: 9000 }));
  await post(env, "/checkout", { items: JSON.stringify([{ variantId: vid(env, a), qty: 1 }, { variantId: vid(env, b), qty: 1 }]), name: "Lina", phone: PHONE, payment: "reserve", holdDays: "3" }, false);
  const o = last(env);
  const lines = env.db.query("SELECT id FROM order_items WHERE order_id = ? ORDER BY id").all(o.id) as any[];
  await post(env, `/admin/orders/${o.id}/reserve`, { bought: String(lines[0].id) });
  expect(await balance(env)).toBe(2);
});

test("reservations don't spend credits; a discount code shrinks with what was actually bought", async () => {
  const env = await setup({ ...RULES, reserveOn: true, reserveDays: [3] });
  const { createCode } = await import("../src/orders/codes");
  createCode(env.db, env.store.id, { code: "TEN", percent: 10 });
  const big = createProduct(env.db, env.store.id, input({ price: 60000, variants: [{ size: "M", color: "", stock: 9 }] }));
  await checkout(env, big, 1); await setStatus(env, last(env).id, "delivered"); // 6 credits
  const a = createProduct(env.db, env.store.id, input({ price: 22000 }));
  const b = createProduct(env.db, env.store.id, input({ price: 18000 }));
  await post(env, "/checkout", { items: JSON.stringify([{ variantId: vid(env, a), qty: 1 }, { variantId: vid(env, b), qty: 1 }]), name: "Lina", phone: PHONE, payment: "reserve", holdDays: "3", code: "TEN", useCredits: "1" }, false);
  const o = last(env);
  expect([o.credits_used, o.credit_discount, o.discount]).toEqual([0, 0, 4000]);
  expect(await balance(env)).toBe(6);
  const lines = env.db.query("SELECT id FROM order_items WHERE order_id = ? ORDER BY id").all(o.id) as any[];
  await post(env, `/admin/orders/${o.id}/reserve`, { bought: String(lines[1].id) }); // bought the ₪180 piece
  const done = last(env);
  expect([done.subtotal, done.discount, done.total]).toEqual([18000, 1800, 16200]);
});

test("in-store sale: a phone that isn't a phone is refused (not silently dropped), and the customer keeps their own name in lists", async () => {
  const env = await setup(RULES);
  const p = createProduct(env.db, env.store.id, input({ price: 30000, variants: [{ size: "M", color: "", stock: 20 }] }));
  await checkout(env, p, 1); await setStatus(env, last(env).id, "delivered");
  const bad = await post(env, "/admin/sell", { [`q_${vid(env, p)}`]: "1", phone: "12", discount: "0" });
  expect(bad.status).toBe(400);
  await post(env, "/admin/sell", { [`q_${vid(env, p)}`]: "1", phone: PHONE, discount: "0" });
  const credits = await (await owner(env, "/admin/credits?lang=en")).text();
  expect(credits).toContain(">Lina<");
  expect(credits).not.toContain("In-store sale (");
  const customers = await (await owner(env, "/admin/customers?lang=en")).text();
  expect(customers).toContain(">Lina<");
});

test("staff and other shops' owners can't open or change Payments and Credits", async () => {
  const { createUser, createSession, sessionCookie } = await import("../src/auth/session");
  const { makeStore } = await import("./helpers");
  const env = await setup(RULES);
  const staff = await createUser(env.db, { storeId: env.store.id, email: "s@alpha.ps", password: "staff-horse-1", role: "owner", access: "staff" });
  env.db.query("UPDATE users SET perms = 'orders,sell' WHERE id = ?").run(staff);
  const other = makeStore(env.db, { slug: "beta", name: "Beta" });
  const otherOwner = await createUser(env.db, { storeId: other.id, email: "o@beta.ps", password: "beta-horse-1", role: "owner" });
  for (const uid of [staff, otherOwner]) {
    const s = createSession(env.db, uid); const cookie = sessionCookie(s.id).split(";")[0];
    for (const path of ["/admin/payments", "/admin/credits", `/admin/credits/${FULL}`]) expect([302, 303, 403, 404]).toContain((await request(env.app, path, { headers: { cookie } }, "alpha.localhost")).status);
    for (const [path, f] of [["/admin/payments", { cardDemo: "1" }], [`/admin/credits/${FULL}`, { delta: "50", note: "x" }]] as const) {
      const fd = new FormData(); fd.set("_csrf", s.csrf); for (const [k, v] of Object.entries(f)) fd.set(k, v);
      expect([302, 303, 403, 404]).toContain((await request(env.app, path, { method: "POST", body: fd, headers: { cookie } }, "alpha.localhost")).status);
    }
  }
  expect(await balance(env)).toBe(0);
  expect(JSON.parse((env.db.query("SELECT settings_json s FROM stores WHERE id = ?").get(env.store.id) as any).s).cardDemo).toBeUndefined();
});
