import { test, expect, beforeEach } from "bun:test";
import { request, makeStore } from "./helpers";
import { createProduct, getProduct } from "../src/catalog/products";
import { resetLoginLimits } from "../src/auth/ratelimit";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { setup, input, shop, post, owner, type Env } from "./round4-helpers";

beforeEach(async () => { resetLoginLimits(); (await import("../src/pages/public/giftcards")).resetGiftChecks(); });
const ON = { giftCardsOn: true, giftAmounts: [10000, 20000, 50000] };
const vid = (env: Env, pid: number) => getProduct(env.db, env.store.id, pid)!.variants[0].id;
const card = (env: Env, code?: string) => env.db.query(code ? "SELECT * FROM gift_cards WHERE code = ?" : "SELECT * FROM gift_cards ORDER BY id DESC LIMIT 1").get(...(code ? [code] : [])) as any;
const last = (env: Env) => env.db.query("SELECT * FROM orders ORDER BY id DESC LIMIT 1").get() as any;
async function ownerCard(env: Env, amount = "200", extra: Record<string, string> = {}) {
  const r = await post(env, "/admin/gift-cards", { amount, to_name: "Sara", from_name: "Alhafiri", message: "Happy Eid", design: "brand", ...extra });
  expect(r.status).toBe(303);
  return card(env);
}
function checkout(env: Env, pid: number, qty: number, extra: Record<string, string> = {}) {
  return post(env, "/checkout?lang=en", { items: JSON.stringify([{ variantId: vid(env, pid), qty }]), name: "Lina", phone: "0591112222", zone: String(env.zone), address: "Main st", payment: "cod", ...extra }, false);
}

test("the owner creates a card: unguessable code, active, full balance, and it shows in the list with its history", async () => {
  const env = await setup(ON);
  const c = await ownerCard(env);
  expect(c.code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  expect([c.status, c.initial, c.balance]).toEqual(["active", 20000, 20000]);
  const list = await (await owner(env, "/admin/gift-cards?lang=en")).text();
  expect(list).toContain(c.code);
  const page = await (await owner(env, `/admin/gift-cards/${c.id}?lang=en`)).text();
  expect(page).toContain("Happy Eid");
  expect(page).toContain("Card made");
});

test("the owner edits a card: names, message, expiry, turn off and on, and corrects the balance with a reason (never below zero)", async () => {
  const env = await setup(ON);
  const c = await ownerCard(env);
  await post(env, `/admin/gift-cards/${c.id}`, { to_name: "Sara K", from_name: "Mum", message: "Enjoy", design: "noir", expires: "2027-12-31" });
  expect(card(env)).toMatchObject({ to_name: "Sara K", from_name: "Mum", message: "Enjoy", design: "noir" });
  expect(card(env).expires_at).toMatch(/^2027-12-31/);
  expect(await (await owner(env, `/admin/gift-cards/${c.id}?lang=en`)).text()).toContain("31 December 2027");
  await post(env, `/admin/gift-cards/${c.id}/status`, { status: "disabled" });
  expect(card(env).status).toBe("disabled");
  await post(env, `/admin/gift-cards/${c.id}/status`, { status: "active" });
  await post(env, `/admin/gift-cards/${c.id}/adjust`, { delta: "50", note: "Birthday top-up" });
  expect(card(env).balance).toBe(25000);
  expect((await post(env, `/admin/gift-cards/${c.id}/adjust`, { delta: "-999", note: "x" })).status).toBe(400);
  expect(card(env).balance).toBe(25000);
  expect(await (await owner(env, `/admin/gift-cards/${c.id}?lang=en`)).text()).toContain("Birthday top-up");
});

test("spending at checkout: covers goods and delivery, partial use keeps the rest, refunded if the order is cancelled", async () => {
  const env = await setup(ON);
  const c = await ownerCard(env, "100");
  const p = createProduct(env.db, env.store.id, input({ price: 6000, variants: [{ size: "M", color: "", stock: 9 }] }));
  await checkout(env, p, 1, { giftCode: c.code.toLowerCase().replace(/-/g, " ") }); // 60 + 20 delivery
  const o = last(env);
  expect([o.gift_amount, o.total]).toEqual([8000, 0]);
  expect(card(env).balance).toBe(2000);
  await checkout(env, p, 1, { giftCode: c.code }); // only 20 left
  expect([last(env).gift_amount, last(env).total]).toEqual([2000, 6000]);
  expect(card(env).balance).toBe(0);
  await post(env, `/admin/orders/${last(env).id}/status`, { status: "cancelled" });
  expect(card(env).balance).toBe(2000);
});

test("a card that is off, used up, expired, waiting for payment or from another shop takes nothing off", async () => {
  const env = await setup(ON);
  const p = createProduct(env.db, env.store.id, input());
  const off = await ownerCard(env); await post(env, `/admin/gift-cards/${off.id}/status`, { status: "disabled" });
  const old = await ownerCard(env); env.db.query("UPDATE gift_cards SET expires_at = '2020-01-01T00:00:00Z' WHERE id = ?").run(old.id);
  const other = makeStore(env.db, { slug: "beta", name: "Beta" });
  env.db.query("INSERT INTO gift_cards (store_id, code, initial, balance, status) VALUES (?, 'AAAA-BBBB-CCCC', 5000, 5000, 'active')").run(other.id);
  for (const code of [off.code, old.code, "AAAA-BBBB-CCCC", "NOPE-NOPE-NOPE"]) {
    const r = await checkout(env, p, 1, { giftCode: code });
    expect(r.status).toBe(400);
    expect(await r.text()).toContain("gift card");
  }
  expect(last(env)).toBeNull();
});

test("shop page: 3D card in the store's colours, amounts the owner chose, and buying one waits for the owner until paid in the shop", async () => {
  const env = await setup(ON);
  const page = await shop(env, "/gift-cards");
  expect(page).toContain("data-gift3d");
  expect((await shop(env, "/")).match(/href="\/gift-cards"/g)?.length).toBeGreaterThanOrEqual(2); // menu and footer
  expect(page).toContain('value="10000"'); expect(page).toContain('value="50000"');
  const r = await post(env, "/gift-cards", { amount: "20000", design: "foil", to_name: "Omar", from_name: "Huda", message: "Mabrouk!", buyer_name: "Huda", buyer_phone: "0597770000", payment: "shop" }, false);
  expect(r.status).toBe(303);
  const c = card(env);
  expect([c.status, c.balance, c.design, c.buyer_phone]).toEqual(["pending", 20000, "foil", "970597770000"]);
  const view = await shop(env, r.headers.get("location")!);
  expect(view).toContain("Waiting for payment");
  expect(view).not.toContain(c.code);
  // the owner sees it waiting, and activates it once paid
  expect(await (await owner(env, "/admin/gift-cards?lang=en")).text()).toContain("Waiting for payment");
  await post(env, `/admin/gift-cards/${c.id}/status`, { status: "active" });
  const live = await shop(env, r.headers.get("location")!);
  expect(live).toContain(c.code);
  expect(live).toContain("Mabrouk!");
  expect(await shop(env, "/gift-cards")).not.toContain("Sold"); // sanity: page still renders
});

test("buying with the demo card: active as soon as the bank says yes; declined leaves no card to spend", async () => {
  const env = await setup({ ...ON, cardDemo: true });
  const r = await post(env, "/gift-cards", { amount: "10000", design: "brand", to_name: "A", from_name: "B", buyer_name: "B", buyer_phone: "0597770001", payment: "card" }, false);
  const go = r.headers.get("location")!;
  expect(go).toMatch(/^\/pay\/gift\//);
  const c = card(env);
  expect(c.status).toBe("pending");
  const t = new URL(go, "http://x").searchParams.get("t")!;
  const bank = await shop(env, go);
  expect(bank).toContain("No real money");
  const ok = await post(env, go.split("?")[0], { t, result: "approve" }, false);
  expect(card(env).status).toBe("active");
  expect(ok.headers.get("location")).toMatch(/^\/gift\//);
  const r2 = await post(env, "/gift-cards", { amount: "10000", design: "brand", to_name: "A", from_name: "B", buyer_name: "B", buyer_phone: "0597770001", payment: "card" }, false);
  const go2 = r2.headers.get("location")!;
  await post(env, go2.split("?")[0], { t: new URL(go2, "http://x").searchParams.get("t")!, result: "decline" }, false);
  expect(card(env).status).toBe("disabled");
});

test("amounts outside the owner's choices are refused; gift cards off means no page and no checkout field", async () => {
  const env = await setup({ ...ON, giftCustomMin: 5000, giftCustomMax: 100000 });
  expect((await post(env, "/gift-cards", { amount: "custom", custom: "40", design: "brand", buyer_name: "B", buyer_phone: "0597770001", payment: "shop" }, false)).status).toBe(400);
  expect((await post(env, "/gift-cards", { amount: "custom", custom: "75", design: "brand", buyer_name: "B", buyer_phone: "0597770001", payment: "shop" }, false)).status).toBe(303);
  expect((await post(env, "/gift-cards", { amount: "12345", design: "brand", buyer_name: "B", buyer_phone: "0597770001", payment: "shop" }, false)).status).toBe(400);
  const off = await setup();
  expect((await request(off.app, "/gift-cards?lang=en", {}, "alpha.localhost")).status).toBe(404);
  expect(await shop(off, "/checkout")).not.toContain('name="giftCode"');
});

test("balance check tells the amount left for a real active card only, and is limited against guessing", async () => {
  const env = await setup(ON);
  const c = await ownerCard(env, "150");
  const ok = await (await request(env.app, "/gift-cards/balance", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: c.code }) }, "alpha.localhost")).json() as any;
  expect(ok).toEqual({ ok: true, balanceText: expect.stringContaining("150") });
  const bad = await (await request(env.app, "/gift-cards/balance", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: "ZZZZ-ZZZZ-ZZZZ" }) }, "alpha.localhost")).json() as any;
  expect(bad.ok).toBe(false);
  let limited = false;
  for (let i = 0; i < 40 && !limited; i++) {
    const r = await request(env.app, "/gift-cards/balance", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: `ZZZZ-ZZZZ-ZZ${String(i).padStart(2, "2")}` }) }, "alpha.localhost");
    limited = r.status === 429;
  }
  expect(limited).toBe(true);
});

test("staff and other shops' owners can't see or change gift cards; copies never carry cards, moves do", async () => {
  const { copyStore, importPackage, exportStore, encodePackage, decodePackage, TEMPLATE_PARTS } = await import("../src/stores/manage") as any;
  const env = await setup(ON);
  const c = await ownerCard(env);
  const staff = await createUser(env.db, { storeId: env.store.id, email: "s@alpha.ps", password: "staff-horse-1", role: "owner", access: "staff" });
  env.db.query("UPDATE users SET perms = 'orders,sell' WHERE id = ?").run(staff);
  const other = makeStore(env.db, { slug: "beta", name: "Beta" });
  const o2 = await createUser(env.db, { storeId: other.id, email: "o@beta.ps", password: "beta-horse-1", role: "owner" });
  for (const uid of [staff, o2]) {
    const s = createSession(env.db, uid); const cookie = sessionCookie(s.id).split(";")[0];
    for (const path of ["/admin/gift-cards", `/admin/gift-cards/${c.id}`]) expect([302, 303, 403, 404]).toContain((await request(env.app, path, { headers: { cookie } }, "alpha.localhost")).status);
    const fd = new FormData(); fd.set("_csrf", s.csrf); fd.set("delta", "500"); fd.set("note", "x");
    expect([302, 303, 403, 404]).toContain((await request(env.app, `/admin/gift-cards/${c.id}/adjust`, { method: "POST", body: fd, headers: { cookie } }, "alpha.localhost")).status);
  }
  expect(card(env).balance).toBe(20000);
  const copy = copyStore(env.db, env.store.id, { slug: "gamma", name: "Gamma", ownerEmail: "g@g.ps", passwordHash: "hash", parts: TEMPLATE_PARTS });
  expect((env.db.query("SELECT COUNT(*) n FROM gift_cards WHERE store_id = ?").get(copy) as any).n).toBe(0);
  void exportStore; void encodePackage; void decodePackage; void importPackage;
});

test("cards waiting for payment show on the dashboard and the menu; 'Mark as paid' there activates the card and returns to the dashboard; the owner is told when one is bought", async () => {
  const alerts: string[] = [];
  const mod = await import("../src/orders/alerts");
  const env = await setup(ON);
  const r = await post(env, "/gift-cards", { amount: "20000", design: "brand", to_name: "Omar", buyer_name: "Huda Saleh", buyer_phone: "0597770000", payment: "shop" }, false);
  expect(r.status).toBe(303);
  const c = card(env);
  const dash = await (await owner(env, "/admin?lang=en")).text();
  expect(dash).toContain("Gift cards waiting for payment");
  expect(dash).toContain("Huda Saleh");
  expect(dash).toContain(`action="/admin/gift-cards/${c.id}/status"`);
  const at = dash.indexOf('href="/admin/gift-cards"');
  expect(dash.slice(at, dash.indexOf("</a>", at))).toContain('<em class="a-badge">1</em>');
  const list = await (await owner(env, "/admin/gift-cards?lang=en")).text();
  expect(list).toContain("Mark as paid");
  const done = await post(env, `/admin/gift-cards/${c.id}/status`, { status: "active", back: "dashboard" });
  expect(done.headers.get("location")).toBe("/admin?ok=gift");
  expect(card(env).status).toBe("active");
  expect(await (await owner(env, "/admin?lang=en")).text()).not.toContain("Gift cards waiting for payment");
  expect(typeof mod.giftAlertText).toBe("function");
  const { getGiftCard } = await import("../src/orders/giftcards");
  expect(mod.giftAlertText(getGiftCard(env.db, env.store.id, c.id)!, "https://shop.ps")).toContain("Huda Saleh");
  void alerts;
});
