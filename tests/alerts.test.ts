import { test, expect, beforeEach } from "bun:test";
import { makeTestDb, makeStore, request } from "./helpers";
import { createApp } from "../src/server";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { createProduct, getProduct } from "../src/catalog/products";
import { createZone } from "../src/orders/zones";
import { alertText, alertShortText, findTelegramChat, sendOrderAlerts, setAlertFetch } from "../src/orders/alerts";
import type { Store } from "../src/types";

type Call = { url: string; init?: RequestInit };
let calls: Call[] = [];
beforeEach(() => { calls = []; setAlertFetch(async (url: any, init?: any) => { calls.push({ url: String(url), init }); return new Response("ok"); }); });

const order = { id: 1, storeId: 1, number: 1042, customerName: "Rami Khoury", phone: "970591234567", zoneId: 1, zoneName: "Beit Jala", address: "Main St 4", notes: "", payment: "cod", status: "new" as const, subtotal: 22000, deliveryFee: 1000, total: 23000, createdAt: "2026-12-08 10:00:00" };
const items = [{ id: 1, orderId: 1, productId: 1, variantId: 1, name: "Leather jacket", size: "L", color: "Black", unitPrice: 22000, qty: 1 }];

function storeWith(settings: Record<string, string>): Store {
  const db = makeTestDb();
  const s = makeStore(db, { slug: "alpha", name: "Alpha" });
  return { ...s, settings: { ...s.settings, ...settings } as any };
}

test("alert text has the order number, customer, items, total and a panel link", () => {
  const txt = alertText(order, items, "https://alpha.ps");
  for (const part of ["#1042", "Rami Khoury", "Leather jacket", "230", "https://alpha.ps/admin/orders/1"]) expect(txt).toContain(part);
});

test("alerts go to Telegram, WhatsApp and a webhook when each is set up", async () => {
  const s = storeWith({ alertTelegramToken: "123:abc", alertTelegramChat: "-100777", alertWhatsappPhone: "+970591112222", alertWhatsappKey: "k9", alertWebhook: "https://hooks.example.com/x" });
  const r = await sendOrderAlerts(s, "New order #1042");
  expect(r.sent).toEqual(["telegram", "whatsapp", "webhook"]);
  const tg = calls.find((c) => c.url.startsWith("https://api.telegram.org/bot123:abc/sendMessage"))!;
  expect(JSON.parse(String(tg.init!.body))).toMatchObject({ chat_id: "-100777", text: "New order #1042" });
  const wa = calls.find((c) => c.url.startsWith("https://api.callmebot.com/whatsapp.php"))!;
  const u = new URL(wa.url);
  expect(u.searchParams.get("phone")).toBe("970591112222");
  expect(u.searchParams.get("apikey")).toBe("k9");
  expect(u.searchParams.get("text")).toBe("New order #1042");
  const hook = calls.find((c) => c.url === "https://hooks.example.com/x")!;
  expect(hook.init!.method).toBe("POST");
});

test("nothing is sent when no alert is set up, and private webhook addresses are refused", async () => {
  expect((await sendOrderAlerts(storeWith({}), "x")).sent).toEqual([]);
  const r = await sendOrderAlerts(storeWith({ alertWebhook: "http://127.0.0.1:8080/steal" }), "x");
  expect(r.sent).toEqual([]);
  expect(calls.length).toBe(0);
});

test("a failing alert service never breaks the order", async () => {
  setAlertFetch(async () => { throw new Error("down"); });
  const r = await sendOrderAlerts(storeWith({ alertTelegramToken: "1:a", alertTelegramChat: "2" }), "x");
  expect(r.sent).toEqual([]);
  expect(r.failed).toEqual(["telegram"]);
});

test("placing an order sends the alert", async () => {
  const db = makeTestDb();
  const s = makeStore(db, { slug: "alpha", name: "Alpha" });
  db.query("UPDATE stores SET settings_json = ? WHERE id = ?").run(JSON.stringify({ ...s.settings, alertTelegramToken: "1:a", alertTelegramChat: "2" }), s.id);
  const z = createZone(db, s.id, { cityAr: "بيت جالا", cityEn: "Beit Jala", fee: 1000 });
  const pid = createProduct(db, s.id, { categoryId: null, nameAr: "جاكيت", nameEn: "Jacket", descAr: "", descEn: "", price: 20000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "", stock: 2 }] });
  const vid = getProduct(db, s.id, pid)!.variants[0].id;
  const fd = new FormData();
  for (const [k, v] of Object.entries({ items: JSON.stringify([{ variantId: vid, qty: 1 }]), name: "Rami", phone: "0591234567", zone: String(z), address: "Main", payment: "cod" })) fd.set(k, v);
  const res = await request(createApp(db), "/checkout", { method: "POST", body: fd }, "alpha.localhost");
  expect(res.status).toBe(303);
  await new Promise((r) => setTimeout(r, 20));
  expect(calls.some((c) => c.url.includes("api.telegram.org") && String(c.init!.body).includes("Rami"))).toBe(true);
});

test("the panel pulse reports new orders and unread messages to the owner only", async () => {
  const db = makeTestDb();
  const s = makeStore(db, { slug: "alpha", name: "Alpha" });
  const uid = await createUser(db, { storeId: s.id, email: "o@a.ps", password: "long-password", role: "owner" });
  const sess = createSession(db, uid);
  db.query("INSERT INTO messages (store_id, name, phone, body) VALUES (?, 'a', '1', 'hi')").run(s.id);
  const app = createApp(db);
  const res = await request(app, "/admin/api/pulse", { headers: { cookie: sessionCookie(sess.id).split(";")[0] } }, "alpha.localhost");
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ newOrders: 0, unread: 1 });
  expect((await request(app, "/admin/api/pulse", {}, "alpha.localhost")).status).not.toBe(200);
});

test("owner saves alert settings and can send a test alert", async () => {
  const db = makeTestDb();
  const s = makeStore(db, { slug: "alpha", name: "Alpha" });
  const uid = await createUser(db, { storeId: s.id, email: "o@a.ps", password: "long-password", role: "owner" });
  const sess = createSession(db, uid);
  const cookie = sessionCookie(sess.id).split(";")[0];
  const app = createApp(db);
  const fd = new FormData();
  fd.set("_csrf", sess.csrf); fd.set("alertTelegramToken", "9:z"); fd.set("alertTelegramChat", "55");
  const r = await request(app, "/admin/settings/alerts", { method: "POST", body: fd, headers: { cookie } }, "alpha.localhost");
  expect([302, 303]).toContain(r.status);
  const t = new FormData(); t.set("_csrf", sess.csrf);
  const r2 = await request(app, "/admin/settings/test-alert", { method: "POST", body: t, headers: { cookie } }, "alpha.localhost");
  expect(r2.headers.get("location")).toContain("alert=sent");
  expect(calls.some((c) => c.url.includes("bot9:z"))).toBe(true);
});

test("the WhatsApp (CallMeBot) alert carries no customer details; Telegram gets the full order", async () => {
  const s = storeWith({ alertTelegramToken: "1:a", alertTelegramChat: "2", alertWhatsappPhone: "+970591112222", alertWhatsappKey: "k" });
  const full = alertText(order, items, "https://alpha.ps");
  const short = alertShortText(order, "https://alpha.ps");
  await sendOrderAlerts(s, { full, short });
  const wa = new URL(calls.find((c) => c.url.includes("callmebot"))!.url).searchParams.get("text")!;
  expect(wa).toContain("#1042");
  expect(wa).toContain("https://alpha.ps/admin/orders/1");
  for (const secret of ["Rami", "970591234567", "Main St"]) expect(wa).not.toContain(secret);
  const tg = JSON.parse(String(calls.find((c) => c.url.includes("telegram"))!.init!.body)).text;
  expect(tg).toContain("Rami Khoury");
});

test("the panel finds the Telegram chat by itself once the owner has messaged the bot", async () => {
  setAlertFetch(async (url: any, init?: any) => {
    calls.push({ url: String(url), init });
    if (String(url).endsWith("/getUpdates")) return new Response(JSON.stringify({ ok: true, result: [{ message: { chat: { id: 111 } } }, { message: { chat: { id: 987654 } } }] }));
    return new Response("ok");
  });
  expect(await findTelegramChat("5:tok")).toBe("987654");
  setAlertFetch(async () => new Response(JSON.stringify({ ok: true, result: [] })));
  expect(await findTelegramChat("5:tok")).toBeNull();
  expect(await findTelegramChat("bad token!")).toBeNull();
});

test("saving a bot token without a chat id fills the chat id in", async () => {
  setAlertFetch(async (url: any) => String(url).endsWith("/getUpdates") ? new Response(JSON.stringify({ ok: true, result: [{ message: { chat: { id: 4242 } } }] })) : new Response("ok"));
  const db = makeTestDb();
  const s = makeStore(db, { slug: "alpha", name: "Alpha" });
  const uid = await createUser(db, { storeId: s.id, email: "o@a.ps", password: "long-password", role: "owner" });
  const sess = createSession(db, uid);
  const fd = new FormData(); fd.set("_csrf", sess.csrf); fd.set("alertTelegramToken", "7:abc"); fd.set("alertTelegramChat", "");
  await request(createApp(db), "/admin/settings/alerts", { method: "POST", body: fd, headers: { cookie: sessionCookie(sess.id).split(";")[0] } }, "alpha.localhost");
  const saved = JSON.parse((db.query("SELECT settings_json FROM stores WHERE id = ?").get(s.id) as any).settings_json);
  expect(saved.alertTelegramChat).toBe("4242");
});
