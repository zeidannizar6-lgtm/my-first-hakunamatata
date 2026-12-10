import type { GiftCard } from "./giftcards";
// Tells the store owner about a new order the moment it's placed.
// Channels (each optional, set in Settings → Order alerts):
//   Telegram bot (official, free) · WhatsApp through CallMeBot (free for personal use; gets only the order
//   number, total and link, never customer details, because the text travels inside a third party's web address)
//   · any webhook (Make, Zapier, n8n…)
import type { Store } from "../types";
import type { Order, OrderItem } from "./checkout";
import { formatMoney } from "../catalog/pricing";
import { isPrivateHost } from "../mcp/tools";

type FetchFn = (url: string | URL, init?: RequestInit) => Promise<Response>;
let doFetch: FetchFn = (url, init) => fetch(url, init);
/** Tests swap the network out. */
export function setAlertFetch(fn: FetchFn): void { doFetch = fn; }

const alertHead = (o: Order) => o.kind === "reserve"
  ? `🧥 New reservation #${o.number} — ${formatMoney(o.total, "en")}`
  : `🛍 New order #${o.number} — ${formatMoney(o.total, "en")}${o.payState === "paid_demo" ? " · paid (demo)" : ""}`;

export function alertText(order: Order, items: OrderItem[], origin: string): string {
  const lines = items.map((i) => `• ${i.name}${i.size || i.color ? ` (${[i.size, i.color].filter(Boolean).join(" / ")})` : ""} ×${i.qty}`);
  return [
    alertHead(order),
    ...lines,
    `${order.customerName} · +${order.phone}`,
    order.kind === "reserve" ? `Comes to try in the shop · held until ${new Date(order.holdUntil ?? "").toLocaleString("en-GB", { timeZone: "Asia/Hebron", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : `${order.zoneName} · ${order.address}`,
    ...(order.payState === "paid_demo" ? ["Paid by card (DEMO bank, no real money)"] : []),
    `${origin}/admin/orders/${order.id}`,
  ].join("\n");
}

/** No customer name, phone or address: for channels where the text passes through a third party. */
export function alertShortText(order: Order, origin: string): string {
  return `${alertHead(order)}\n${origin}/admin/orders/${order.id}`;
}

/** After the owner sends any message to their new bot, this finds the chat to send alerts to. */
export async function findTelegramChat(token: string): Promise<string | null> {
  if (!/^[\w:-]+$/.test(token)) return null;
  try {
    const r = await doFetch(`https://api.telegram.org/bot${token}/getUpdates`, { signal: AbortSignal.timeout(8000) });
    const j: any = await r.json();
    const updates: any[] = Array.isArray(j?.result) ? j.result : [];
    for (let i = updates.length - 1; i >= 0; i--) {
      const id = updates[i]?.message?.chat?.id ?? updates[i]?.my_chat_member?.chat?.id;
      if (id != null) return String(id);
    }
    return null;
  } catch {
    return null;
  }
}

export type AlertSettings = { alertTelegramToken?: string; alertTelegramChat?: string; alertWhatsappPhone?: string; alertWhatsappKey?: string; alertWebhook?: string };

function safeWebhook(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || isPrivateHost(u.hostname)) return null;
    return u.href;
  } catch { return null; }
}

async function attempt(name: string, job: () => Promise<Response>, sent: string[], failed: string[]) {
  try {
    const r = await job();
    (r.ok ? sent : failed).push(name);
  } catch { failed.push(name); }
}

export async function sendOrderAlerts(store: Store, message: string | { full: string; short: string }): Promise<{ sent: string[]; failed: string[] }> {
  const text = typeof message === "string" ? message : message.full;
  const short = typeof message === "string" ? message : message.short;
  const s = store.settings as Store["settings"] & AlertSettings;
  const sent: string[] = [], failed: string[] = [];
  const timeout = () => AbortSignal.timeout(8000);
  if (s.alertTelegramToken && s.alertTelegramChat && /^[\w:-]+$/.test(s.alertTelegramToken)) {
    await attempt("telegram", () => doFetch(`https://api.telegram.org/bot${s.alertTelegramToken}/sendMessage`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: s.alertTelegramChat, text }), signal: timeout(),
    }), sent, failed);
  }
  const phone = (s.alertWhatsappPhone ?? "").replace(/\D/g, "");
  if (phone && s.alertWhatsappKey) {
    const u = new URL("https://api.callmebot.com/whatsapp.php");
    u.searchParams.set("phone", phone); u.searchParams.set("text", short); u.searchParams.set("apikey", s.alertWhatsappKey);
    await attempt("whatsapp", () => doFetch(u.toString(), { signal: timeout() }), sent, failed);
  }
  const hook = s.alertWebhook ? safeWebhook(s.alertWebhook) : null;
  if (hook) {
    await attempt("webhook", () => doFetch(hook, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ store: store.slug, text }), signal: timeout(),
    }), sent, failed);
  }
  return { sent, failed };
}

/** Fire and forget: an alert service being down must never slow down or break checkout. */
export function notifyNewOrder(store: Store, order: Order, items: OrderItem[], origin: string): void {
  sendOrderAlerts(store, { full: alertText(order, items, origin), short: alertShortText(order, origin) }).catch(() => {});
}

/** A shopper bought a gift card and will pay at the shop: the owner should activate it once paid. */
export function giftAlertText(c: GiftCard, origin: string): string {
  return [
    `🎁 New gift card ${formatMoney(c.initial, "en")} — ${c.paidVia === "card" ? "paid (demo)" : "waiting for payment at the shop"}`,
    `${c.buyerName} · +${c.buyerPhone}${c.toName ? ` · for ${c.toName}` : ""}`,
    `${origin}/admin/gift-cards/${c.id}`,
  ].join("\n");
}
export function notifyGiftCard(store: Store, c: GiftCard, origin: string): void {
  const text = giftAlertText(c, origin);
  sendOrderAlerts(store, { full: text, short: text }).catch(() => {});
}
