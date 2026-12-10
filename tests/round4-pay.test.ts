import { test, expect, beforeEach } from "bun:test";
import { request } from "./helpers";
import { createProduct, getProduct } from "../src/catalog/products";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { resetLoginLimits } from "../src/auth/ratelimit";
import { setup, input, shop, post, owner, type Env } from "./round4-helpers";

beforeEach(() => resetLoginLimits());
const stock = (env: Env, pid: number) => getProduct(env.db, env.store.id, pid)!.variants[0].stock;
const vid = (env: Env, pid: number) => getProduct(env.db, env.store.id, pid)!.variants[0].id;
function checkout(env: Env, items: { variantId: number; qty: number }[], extra: Record<string, string> = {}) {
  return post(env, "/checkout", { items: JSON.stringify(items), name: "Lina", phone: "0591112222", zone: String(env.zone), address: "Main st", notes: "", ...extra }, false);
}
const lastOrder = (env: Env) => env.db.query("SELECT * FROM orders ORDER BY id DESC LIMIT 1").get() as any;

// ---------- demo bank ----------
test("card payment is refused unless the shop turned on the demo bank, and the checkout only offers what's on", async () => {
  const env = await setup();
  const p = createProduct(env.db, env.store.id, input());
  expect(await shop(env, "/checkout")).not.toContain('value="card"');
  const r = await checkout(env, [{ variantId: vid(env, p), qty: 1 }], { payment: "card" });
  expect(r.status).toBe(400);
  expect(lastOrder(env)).toBeNull();
  expect(stock(env, p)).toBe(5);
});

test("demo bank: order waits for payment, the test page takes no card details, approve marks it 'paid (demo)' once and only then alerts", async () => {
  const env = await setup({ cardDemo: true });
  const p = createProduct(env.db, env.store.id, input());
  expect(await shop(env, "/checkout")).toContain('value="card"');
  const r = await checkout(env, [{ variantId: vid(env, p), qty: 2 }], { payment: "card" });
  expect(r.status).toBe(303);
  const go = r.headers.get("location")!;
  expect(go).toMatch(/^\/pay\/demo\/\d+\?t=/);
  const o = lastOrder(env);
  expect([o.payment, o.pay_state]).toEqual(["card", "pending"]);
  expect(stock(env, p)).toBe(3);
  const bank = await shop(env, go);
  expect(bank).toContain("Demo Bank");
  expect(bank).toContain("No real money");
  expect(bank).toContain("noindex");
  expect(bank).not.toMatch(/name="(card|number|cvc|cvv|expiry|pan)"/i);
  const token = new URL(go, "http://x").searchParams.get("t")!;
  const ok = await post(env, `/pay/demo/${o.number}`, { t: token, result: "approve" }, false);
  expect(ok.headers.get("location")).toMatch(new RegExp(`^/order/${o.number}\\?t=`));
  expect(lastOrder(env).pay_state).toBe("paid_demo");
  await post(env, `/pay/demo/${o.number}`, { t: token, result: "decline" }, false); // too late: stays paid
  expect(lastOrder(env).pay_state).toBe("paid_demo");
  expect(lastOrder(env).status).toBe("new");
  expect(await (await owner(env, `/admin/orders/${o.id}?lang=en`)).text()).toContain("Paid (demo)");
  expect((await post(env, `/pay/demo/${o.number}`, { t: "wrong", result: "approve" }, false)).status).toBe(404);
});

test("demo bank: decline cancels the order and gives the stock back; abandoned payments are cancelled after 30 minutes", async () => {
  const env = await setup({ cardDemo: true });
  const p = createProduct(env.db, env.store.id, input());
  const r = await checkout(env, [{ variantId: vid(env, p), qty: 2 }], { payment: "card" });
  const token = new URL(r.headers.get("location")!, "http://x").searchParams.get("t")!;
  const no = await post(env, `/pay/demo/${lastOrder(env).number}`, { t: token, result: "decline" }, false);
  expect(no.headers.get("location")).toBe("/checkout?pay=failed");
  expect([lastOrder(env).status, lastOrder(env).pay_state]).toEqual(["cancelled", "failed"]);
  expect(stock(env, p)).toBe(5);
  expect(await shop(env, "/checkout?pay=failed&lang=en")).toContain("go through");
  await checkout(env, [{ variantId: vid(env, p), qty: 1 }], { payment: "card" });
  env.db.query("UPDATE orders SET created_at = datetime('now', '-31 minutes') WHERE id = ?").run(lastOrder(env).id);
  await shop(env, `/store/${p}`);
  expect(lastOrder(env).status).toBe("cancelled");
  expect(stock(env, p)).toBe(5);
});

// ---------- reserve to try ----------
test("reserve to try: off by default; when on, no address or delivery fee, held for the chosen days, limits on pieces and open reservations", async () => {
  const off = await setup();
  const p0 = createProduct(off.db, off.store.id, input());
  expect((await checkout(off, [{ variantId: vid(off, p0), qty: 1 }], { payment: "reserve", holdDays: "3" })).status).toBe(400);

  const env = await setup({ reserveOn: true, reserveDays: [2, 3], reserveMaxPieces: 3 });
  const p = createProduct(env.db, env.store.id, input());
  const page = await shop(env, "/checkout");
  expect(page).toContain('value="reserve"');
  expect(page).toContain('name="holdDays" value="3"');
  expect(page).not.toContain('name="holdDays" value="7"');
  expect((await checkout(env, [{ variantId: vid(env, p), qty: 1 }], { payment: "reserve", holdDays: "7" })).status).toBe(400);
  expect((await checkout(env, [{ variantId: vid(env, p), qty: 4 }], { payment: "reserve", holdDays: "3" })).status).toBe(400);
  const r = await checkout(env, [{ variantId: vid(env, p), qty: 2 }], { payment: "reserve", holdDays: "3", zone: "", address: "" });
  expect(r.status).toBe(303);
  const o = lastOrder(env);
  expect([o.kind, o.payment, o.delivery_fee, o.total, o.zone_id]).toEqual(["reserve", "reserve", 0, 20000, null]);
  const days = (Date.parse(o.hold_until) - Date.now()) / 86400000;
  expect(days).toBeGreaterThan(2.9); expect(days).toBeLessThan(4);
  expect(stock(env, p)).toBe(3);
  const conf = await shop(env, r.headers.get("location")!);
  expect(conf).toContain("Reserved for you");
  expect(conf).not.toContain('class="track"');
  expect((await checkout(env, [{ variantId: vid(env, p), qty: 1 }], { payment: "reserve", holdDays: "2" })).status).toBe(400); // one open reservation per phone
});

test("reserve to try: the owner records what was bought (some, all or none); unbought pieces go back to stock; expired holds release themselves", async () => {
  const env = await setup({ reserveOn: true, reserveDays: [2, 3, 7], reserveMaxPieces: 5 });
  const a = createProduct(env.db, env.store.id, input({ nameEn: "Coat", nameAr: "معطف" }));
  const b = createProduct(env.db, env.store.id, input({ nameEn: "Scarf", nameAr: "شال", price: 3000 }));
  await checkout(env, [{ variantId: vid(env, a), qty: 1 }, { variantId: vid(env, b), qty: 1 }], { payment: "reserve", holdDays: "2" });
  const o = lastOrder(env);
  const lines = env.db.query("SELECT id, name FROM order_items WHERE order_id = ? ORDER BY id").all(o.id) as any[];
  const detail = await (await owner(env, `/admin/orders/${o.id}?lang=en`)).text();
  expect(detail).toContain(`action="/admin/orders/${o.id}/reserve"`);
  await post(env, `/admin/orders/${o.id}/reserve`, { bought: String(lines[0].id) });
  const done = lastOrder(env);
  expect([done.status, done.subtotal, done.total]).toEqual(["delivered", 10000, 10000]);
  expect(done.notes).toContain("شال");
  expect((env.db.query("SELECT COUNT(*) n FROM order_items WHERE order_id = ?").get(o.id) as any).n).toBe(1);
  expect([stock(env, a), stock(env, b)]).toEqual([4, 5]);

  await post(env, "/checkout", { items: JSON.stringify([{ variantId: vid(env, b), qty: 1 }]), name: "Sami", phone: "0593334444", payment: "reserve", holdDays: "2" }, false);
  const none = lastOrder(env);
  await post(env, `/admin/orders/${none.id}/reserve`, {});
  expect(lastOrder(env).status).toBe("cancelled");
  expect(stock(env, b)).toBe(5);

  await post(env, "/checkout", { items: JSON.stringify([{ variantId: vid(env, b), qty: 1 }]), name: "Rami", phone: "0595556666", payment: "reserve", holdDays: "2" }, false);
  env.db.query("UPDATE orders SET hold_until = ? WHERE id = ?").run(new Date(Date.now() - 60000).toISOString(), lastOrder(env).id);
  await owner(env, "/admin/orders?lang=en");
  expect(lastOrder(env).status).toBe("cancelled");
  expect(stock(env, b)).toBe(5);
});

test("staff with the orders permission can record a reservation's result, including 'didn't buy'", async () => {
  const env = await setup({ reserveOn: true, reserveDays: [3] });
  const p = createProduct(env.db, env.store.id, input());
  await checkout(env, [{ variantId: vid(env, p), qty: 1 }], { payment: "reserve", holdDays: "3" });
  const staffId = await createUser(env.db, { storeId: env.store.id, email: "s@alpha.ps", password: "staff-horse-1", role: "owner", access: "staff" });
  env.db.query("UPDATE users SET perms = 'orders' WHERE id = ?").run(staffId);
  const s = createSession(env.db, staffId);
  const fd = new FormData(); fd.set("_csrf", s.csrf);
  const r = await request(env.app, `/admin/orders/${lastOrder(env).id}/reserve`, { method: "POST", body: fd, headers: { cookie: sessionCookie(s.id).split(";")[0] } }, "alpha.localhost");
  expect(r.status).toBe(303);
  expect(lastOrder(env).status).toBe("cancelled");
});

test("a reservation can't be sent 'out for delivery' or marked delivered by hand: the 'what did they buy' step decides", async () => {
  const env = await setup({ reserveOn: true, reserveDays: [3] });
  const p = createProduct(env.db, env.store.id, input());
  await checkout(env, [{ variantId: vid(env, p), qty: 1 }], { payment: "reserve", holdDays: "3" });
  const o = lastOrder(env);
  const page = await (await owner(env, `/admin/orders/${o.id}?lang=en`)).text();
  expect(page).not.toContain('value="out_for_delivery"');
  expect(page).not.toContain('name="status" value="delivered"');
  for (const s of ["out_for_delivery", "delivered"]) expect((await post(env, `/admin/orders/${o.id}/status`, { status: s })).status).toBe(400);
  expect(lastOrder(env).status).toBe("new");
});

test("a card order waiting for payment can only be cancelled by hand, and a cancelled one can't be 'paid' afterwards", async () => {
  const { setOrderStatus } = await import("../src/orders/status");
  const env = await setup({ cardDemo: true });
  const p = createProduct(env.db, env.store.id, input());
  const r = await checkout(env, [{ variantId: vid(env, p), qty: 1 }], { payment: "card" });
  const token = new URL(r.headers.get("location")!, "http://x").searchParams.get("t")!;
  const o = lastOrder(env);
  expect(setOrderStatus(env.db, env.store.id, o.id, "confirmed")).not.toBe("ok");
  expect(setOrderStatus(env.db, env.store.id, o.id, "delivered")).not.toBe("ok");
  expect(lastOrder(env).status).toBe("new");
  expect(await (await owner(env, `/admin/orders/${o.id}?lang=en`)).text()).not.toContain('name="status" value="confirmed"');
  expect(setOrderStatus(env.db, env.store.id, o.id, "cancelled")).toBe("ok");
  expect(lastOrder(env).pay_state).toBe("failed");
  await post(env, `/pay/demo/${o.number}`, { t: token, result: "approve" }, false);
  expect([lastOrder(env).status, lastOrder(env).pay_state]).toEqual(["cancelled", "failed"]);
  expect(stock(env, p)).toBe(5);
});

test("the delivery-only rule for reservations holds below the panel too", async () => {
  const { setOrderStatus } = await import("../src/orders/status");
  const env = await setup({ reserveOn: true, reserveDays: [3] });
  const p = createProduct(env.db, env.store.id, input());
  await checkout(env, [{ variantId: vid(env, p), qty: 1 }], { payment: "reserve", holdDays: "3" });
  expect(setOrderStatus(env.db, env.store.id, lastOrder(env).id, "delivered")).not.toBe("ok");
  expect(lastOrder(env).status).toBe("new");
});
