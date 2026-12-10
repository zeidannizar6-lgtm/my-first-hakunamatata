import { test, expect, beforeEach } from "bun:test";
import { createProduct, getProduct } from "../src/catalog/products";
import { resetLoginLimits } from "../src/auth/ratelimit";
import { cleanRules } from "../src/stores/rules";
import { pendingCredits, creditBalance } from "../src/orders/credits";
import { setup, input, shop, post, owner, type Env } from "./round4-helpers";
import { request } from "./helpers";
import { orderToken } from "../src/orders/checkout";

beforeEach(async () => { resetLoginLimits(); (await import("../src/pages/public/giftcards")).resetGiftChecks(); (await import("../src/orders/credits")).resetCreditLookups(); });

const CREDITS = { creditsOn: true, creditEvery: 10000, creditRedeemN: 5, creditRedeemValue: 5000 };
const vid = (env: Env, pid: number) => getProduct(env.db, env.store.id, pid)!.variants[0].id;
const last = (env: Env) => env.db.query("SELECT * FROM orders ORDER BY id DESC LIMIT 1").get() as any;
function checkout(env: Env, pid: number, qty: number, extra: Record<string, string> = {}) {
  return post(env, "/checkout?lang=en", { items: JSON.stringify([{ variantId: vid(env, pid), qty }]), name: "Lina", phone: "0591112222", zone: String(env.zone), address: "Main st", payment: "cod", ...extra }, false);
}
const lookup = (env: Env, phone: string) => post(env, "/credits?lang=en", { phone }, false);

test("credits on the way: an order that hasn't arrived shows its credits as coming, and they move to the balance once delivered", async () => {
  const env = await setup(CREDITS);
  const p = createProduct(env.db, env.store.id, input({ price: 27000, variants: [{ size: "M", color: "", stock: 9 }] }));
  await checkout(env, p, 2); // 540 → 5 credits
  const o = last(env);
  expect(creditBalance(env.db, env.store.id, o.phone)).toBe(0);
  expect(pendingCredits(env.db, env.store.id, o.phone, CREDITS)).toBe(5);
  // the confirmation page tells the shopper what this order will earn
  const conf = await shop(env, `/order/${o.number}?t=${orderToken(o.id)}`);
  expect(conf).toContain("This order will earn 5 credits");
  // the shopper looks up their number
  const before = await (await lookup(env, "059-111-2222")).text();
  expect(before).toContain("5 credits on the way");
  // delivered: now usable
  await post(env, `/admin/orders/${o.id}/status`, { status: "delivered" });
  expect(creditBalance(env.db, env.store.id, o.phone)).toBe(5);
  expect(pendingCredits(env.db, env.store.id, o.phone, CREDITS)).toBe(0);
  const after = await (await lookup(env, "0591112222")).text();
  expect(after).toContain("You have 5 credits");
  expect(after).toContain("₪50"); // worth: 5 credits take ₪50 off
});

test("cancelled orders and unpaid card orders never show credits on the way", async () => {
  const env = await setup({ ...CREDITS, cardDemo: true });
  const p = createProduct(env.db, env.store.id, input({ price: 30000, variants: [{ size: "M", color: "", stock: 9 }] }));
  await checkout(env, p, 1);
  await post(env, `/admin/orders/${last(env).id}/status`, { status: "cancelled" });
  await checkout(env, p, 1, { payment: "card" }); // waiting for the bank
  expect(pendingCredits(env.db, env.store.id, "970591112222", CREDITS)).toBe(0);
});

test("the shop's 'My credits' page: in the menu when credits are on, counts only (no names or orders), and missing when credits are off", async () => {
  const env = await setup(CREDITS);
  const p = createProduct(env.db, env.store.id, input({ price: 20000 }));
  await checkout(env, p, 1);
  expect(await shop(env, "/")).toContain('href="/credits"');
  const r = await (await lookup(env, "0591112222")).text();
  expect(r).toContain("2 credits on the way");
  expect(r).not.toContain("Lina");
  expect(r).not.toContain("Main st");
  expect(await (await lookup(env, "0599999999")).text()).toContain("No credits on this number yet");
  expect((await lookup(env, "12")).status).toBe(400);
  const off = await setup({});
  expect((await request(off.app, "/credits?lang=en", {}, "alpha.localhost")).status).toBe(404);
  expect(await shop(off, "/")).not.toContain('href="/credits"');
});

test("the 'My credits' lookup is rate limited per shop so nobody can sweep phone numbers", async () => {
  const env = await setup(CREDITS);
  let last = 200;
  for (let i = 0; i < 40; i++) last = (await lookup(env, `05911100${String(i).padStart(2, "0")}`)).status;
  expect(last).toBe(429);
});

test("the owner's Credits page lists numbers with credits on the way, before any are earned", async () => {
  const env = await setup(CREDITS);
  const p = createProduct(env.db, env.store.id, input({ price: 30000 }));
  await checkout(env, p, 1);
  const page = await (await owner(env, "/admin/credits?lang=en")).text();
  expect(page).toContain("970591112222");
  expect(page).toContain("On the way");
  const person = await (await owner(env, "/admin/credits/970591112222?lang=en")).text();
  expect(person).toContain("3 on the way");
});

// ---- gift cards as products in the shop ----
const GIFT = { giftCardsOn: true, giftAmounts: [10000, 20000, 50000] };

test("cleanRules keeps good gift tiles and drops broken ones", () => {
  const r = cleanRules({ giftShelf: [
    { id: "eid200", nameAr: "بطاقة العيد", nameEn: "Eid card", design: "festive", amount: 20000, on: true },
    { id: "any", nameAr: "", nameEn: "Any amount", design: "brand", amount: 0, on: false },
    { id: "bad", nameAr: "x", design: "nope", amount: 20000, on: true },
    { id: "<script>", nameAr: "x", nameEn: "", design: "brand", amount: 1, on: true },
    "junk",
  ], giftHideMenu: true });
  expect(r.giftShelf).toEqual([
    { id: "eid200", nameAr: "بطاقة العيد", nameEn: "Eid card", design: "festive", amount: 20000, on: true },
    { id: "any", nameAr: "", nameEn: "Any amount", design: "brand", amount: 0, on: false },
    { id: "bad", nameAr: "x", nameEn: "", design: "brand", amount: 20000, on: true },
  ]);
  expect(r.giftHideMenu).toBe(true);
});

test("the owner adds a gift card product: it shows in the shop list like a product and opens the gift card page ready to buy", async () => {
  const env = await setup(GIFT);
  createProduct(env.db, env.store.id, input({ nameEn: "Linen dress" }));
  const r = await post(env, "/admin/gift-cards/shelf", { nameAr: "بطاقة العيد", nameEn: "Eid gift card", design: "festive", amount: "250" });
  expect(r.status).toBe(303);
  const tile = (env.db.query("SELECT settings_json s FROM stores WHERE id = ?").get(env.store.id) as any);
  const shelf = JSON.parse(tile.s).giftShelf;
  expect(shelf).toHaveLength(1);
  const id = shelf[0].id;
  const list = await shop(env, "/store");
  expect(list).toContain("Eid gift card");
  expect(list).toContain(`href="/gift-cards?pick=${id}"`);
  expect(list).toContain("Linen dress");
  expect(list).toContain("₪250");
  // filtered or searched lists show products only
  expect(await shop(env, "/store?q=linen")).not.toContain("Eid gift card");
  // the gift card page opens with that design and amount picked
  const g = await shop(env, `/gift-cards?pick=${id}`);
  expect(g).toMatch(/value="25000"[^>]*checked/);
  expect(g).toMatch(/value="festive"[^>]*checked/);
  // and ₪250 can be bought even though it isn't one of the usual amounts
  const buy = await post(env, "/gift-cards?lang=en", { amount: "25000", design: "festive", buyer_name: "Rami", buyer_phone: "0591234567", payment: "shop" }, false);
  expect(buy.status).toBe(303);
  expect((env.db.query("SELECT initial FROM gift_cards ORDER BY id DESC LIMIT 1").get() as any).initial).toBe(25000);
});

test("the owner hides, shows, edits and removes a gift card product, and can hide the menu link", async () => {
  const env = await setup(GIFT);
  await post(env, "/admin/gift-cards/shelf", { nameAr: "", nameEn: "Any amount card", design: "brand", amount: "" });
  const id = JSON.parse((env.db.query("SELECT settings_json s FROM stores").get() as any).s).giftShelf[0].id;
  expect(await shop(env, "/store")).toContain("Any amount card");
  expect(await shop(env, "/store")).toContain("From ₪100"); // lowest usual amount
  await post(env, `/admin/gift-cards/shelf/${id}`, { action: "hide" });
  expect(await shop(env, "/store")).not.toContain("Any amount card");
  await post(env, `/admin/gift-cards/shelf/${id}`, { action: "show" });
  await post(env, `/admin/gift-cards/shelf/${id}`, { action: "save", nameAr: "", nameEn: "Golden card", design: "foil", amount: "500" });
  const s = await shop(env, "/store");
  expect(s).toContain("Golden card");
  expect(s).not.toContain("Any amount card");
  await post(env, `/admin/gift-cards/shelf/${id}`, { action: "delete" });
  expect(await shop(env, "/store")).not.toContain("Golden card");
  // a ₪250 tile that was removed can't be bought at that amount any more
  expect((await post(env, "/gift-cards?lang=en", { amount: "50000", design: "brand", buyer_name: "R", buyer_phone: "0591234567", payment: "shop" }, false)).status).toBe(303);
  expect((await post(env, "/gift-cards?lang=en", { amount: "25000", design: "brand", buyer_name: "R", buyer_phone: "0591234567", payment: "shop" }, false)).status).toBe(400);
  // menu link on/off
  expect(await shop(env, "/")).toContain('href="/gift-cards"');
  await post(env, "/admin/gift-cards/settings", { giftCardsOn: "1", giftAmounts: "100, 200, 500", giftMonths: "12", giftHideMenu: "1" });
  expect(await shop(env, "/")).not.toContain('href="/gift-cards"');
  // turned off entirely: no tiles in the shop
  await post(env, "/admin/gift-cards/shelf", { nameAr: "", nameEn: "Back again", design: "brand", amount: "200" });
  await post(env, "/admin/gift-cards/settings", { giftAmounts: "100, 200, 500", giftMonths: "12" });
  expect(await shop(env, "/store")).not.toContain("Back again");
});

test("an empty shop with a gift card product shows the tile, not the 'no products' message", async () => {
  const env = await setup(GIFT);
  await post(env, "/admin/gift-cards/shelf", { nameAr: "", nameEn: "Eid card", design: "festive", amount: "200" });
  const s = await shop(env, "/store");
  expect(s).toContain("Eid card");
  expect(s).not.toContain("New pieces are on their way");
});
