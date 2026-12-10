import { creditsActive, creditBalance, creditOffer, creditsFor } from "../../orders/credits";
import { normalizePhone } from "../../orders/whatsapp";
import { SHOP_TZ } from "../../catalog/time";
import { storeAddress } from "../../render/layout";
import { html, raw, type SafeHtml } from "../../render/html";
import { t } from "../../i18n/index";
import { formatMoney, effectivePrice } from "../../catalog/pricing";
import { imageUrl } from "../../catalog/images";
import {
  cleanItems, loadStoreVariant, placeOrder, getOrderByNumber, getOrderItems, checkOrderToken, orderToken, orderWhatsAppText,
  type PlaceOrderError,
} from "../../orders/checkout";
import { listZones, zoneName, getZone } from "../../orders/zones";
import { paymentMethods, getPaymentMethod } from "../../orders/payment";
import { waLink } from "../../orders/whatsapp";
import { icons } from "../../render/icons";
import { notifyNewOrder } from "../../orders/alerts";
import { colorLabel } from "../../catalog/colors";
import { findValidCode, discountFor } from "../../orders/codes";
import { notFound, page } from "./common";
import { json, readForm, redirect, str, type Ctx } from "../context";
import type { Locale } from "../../types";

type PreviewLine = {
  variantId: number; qty: number; maxQty: number; available: boolean; name: string; size: string; color: string;
  image: string | null; url: string; unitPrice: number; lineTotal: number; lineTotalText: string;
};

export function buildPreview(ctx: Ctx, rawItems: unknown, l: Locale) {
  const items = cleanItems(Array.isArray(rawItems) ? rawItems.slice(0, 50) : []) ?? [];
  const lines: PreviewLine[] = [];
  for (const it of items) {
    const row = loadStoreVariant(ctx.db, ctx.store.id, it.variantId);
    if (!row) continue;
    const img = ctx.db.query("SELECT path_base FROM images WHERE product_id = ? ORDER BY sort, id LIMIT 1").get(row.pid) as any;
    const unit = effectivePrice({ price: row.price, oldPrice: row.old_price, saleEndsAt: row.sale_ends_at });
    const qty = Math.min(it.qty, Math.max(row.stock, 0));
    lines.push({
      variantId: row.vid, qty: row.stock > 0 ? qty : it.qty, maxQty: Math.min(row.stock, 20), available: row.stock > 0,
      name: l === "en" ? row.name_en || row.name_ar : row.name_ar || row.name_en, size: row.size, color: colorLabel(row.color, l),
      image: img ? imageUrl(img.path_base, 400) : null, url: `/store/${row.pid}`,
      unitPrice: unit, lineTotal: row.stock > 0 ? unit * qty : 0, lineTotalText: formatMoney(unit * (row.stock > 0 ? qty : it.qty), l),
    });
  }
  const subtotal = lines.reduce((s, x) => s + x.lineTotal, 0);
  return { lines, subtotal, subtotalText: formatMoney(subtotal, l), count: lines.reduce((s, x) => s + (x.available ? x.qty : 0), 0) };
}

// a shop answers at most 120 credit lookups a minute, so nobody can sweep through phone numbers
const lookups = new Map<number, { minute: number; n: number }>();
function lookupAllowed(storeId: number): boolean {
  const minute = Math.floor(Date.now() / 60000);
  const c = lookups.get(storeId);
  if (!c || c.minute !== minute) { lookups.set(storeId, { minute, n: 1 }); return true; }
  return ++c.n <= 120;
}

export async function cartPreview(ctx: Ctx): Promise<Response> {
  let body: any = {};
  try { body = await ctx.req.json(); } catch {}
  const l: Locale = body?.locale === "en" ? "en" : body?.locale === "ar" ? "ar" : ctx.locale;
  const pv = buildPreview(ctx, body?.items, l);
  const typed = typeof body?.code === "string" ? body.code.slice(0, 40) : "";
  const code = typed ? findValidCode(ctx.db, ctx.store.id, typed) : null;
  const discount = discountFor(pv.subtotal, code);
  // credits: only what they take off, never the balance or anything else about the number
  let creditDiscount = 0;
  const phone = body?.useCredits && typeof body?.phone === "string" ? normalizePhone(body.phone.slice(0, 30)) : null;
  if (phone && creditsActive(ctx.store.settings) && lookupAllowed(ctx.store.id)) {
    creditDiscount = creditOffer(ctx.store.settings, creditBalance(ctx.db, ctx.store.id, phone), pv.subtotal - discount).value;
  }
  return json({ ...pv, discount, discountText: discount ? `−${formatMoney(discount, l)}` : "", codeOk: typed ? !!code : null, percent: code?.percent ?? 0,
    creditDiscount, creditText: creditDiscount ? `−${formatMoney(creditDiscount, l)}` : "" });
}

/** Where the order is now: placed, confirmed, on the way, delivered (or cancelled). */
function track(status: string, l: Locale): SafeHtml {
  if (status === "cancelled") return html`<p class="track-cancelled" role="status">${t(l, "track.cancelled")}</p>`;
  const stages = ["new", "confirmed", "out_for_delivery", "delivered"];
  const at = Math.max(0, stages.indexOf(status));
  return html`<ol class="track" aria-label="${t(l, "track.title")}">${stages.map((s, i) => html`<li class="${i < at ? "done" : i === at ? "now" : ""}" ${i === at ? raw('aria-current="step"') : ""}><span class="track-dot">${i <= at ? icons.check(14) : ""}</span>${t(l, `track.${s}` as any)}</li>`)}</ol>`;
}

/** The three real stages of buying: bag, details, done. */
function steps(l: Locale, current: 1 | 2 | 3): SafeHtml {
  const names = [t(l, "cart.title"), t(l, "checkout.title"), t(l, "order.done")];
  return html`<ol class="wrap steps" aria-label="${t(l, "checkout.steps")}">${names.map((n, i) => html`<li class="${i + 1 < current ? "done" : i + 1 === current ? "now" : ""}" ${i + 1 === current ? html`aria-current="step"` : ""}><span>${i + 1}</span>${n}</li>`)}</ol>`;
}

export function cartPage(ctx: Ctx): Response {
  const l = ctx.locale;
  return page(ctx, t(l, "cart.title"), "", html`
    ${steps(l, 1)}
    <div class="wrap page-title compact"><h1>${t(l, "cart.title")}</h1></div>
    <section class="wrap cart-page"><div class="cart-body" data-cart-body aria-live="polite"></div></section>`);
}

function summaryBox(ctx: Ctx, preview: ReturnType<typeof buildPreview> | null, fee: number | null): SafeHtml {
  const l = ctx.locale;
  return html`<aside class="summary-box" data-checkout-summary>
    <h2>${t(l, "checkout.summary")}</h2>
    <div data-summary-lines>${preview ? preview.lines.filter((x) => x.available).map((x) => html`<div class="sum-line"><span>${x.name} ×${x.qty}</span><span>${x.lineTotalText}</span></div>`) : html`<div class="sk-lines" aria-hidden="true"><span class="sk sk-line"></span><span class="sk sk-line"></span></div>`}</div>
    <div class="sum-line"><span>${t(l, "cart.subtotal")}</span><span data-subtotal>${preview ? preview.subtotalText : ""}</span></div>
    <div class="sum-line discount" data-discount-line hidden><span>${t(l, "checkout.discount")}</span><span data-discount></span></div>
    <div class="sum-line discount" data-credit-line hidden><span>${t(l, "credits.title")}</span><span data-credit></span></div>
    <div class="sum-line"><span>${t(l, "checkout.delivery")}</span><span data-fee>${fee != null ? formatMoney(fee, l) : "—"}</span></div>
    <div class="sum-line total"><span>${t(l, "checkout.total")}</span><span data-total>${preview && fee != null ? formatMoney(preview.subtotal + fee, l) : preview ? preview.subtotalText : ""}</span></div>
  </aside>`;
}

function checkoutBody(ctx: Ctx, state: { error?: PlaceOrderError; values?: Record<string, string>; items?: string; preview?: ReturnType<typeof buildPreview> }) {
  const l = ctx.locale;
  const zones = listZones(ctx.db, ctx.store.id);
  const v = state.values ?? {};
  const zoneId = Number(v.zone) || null;
  const fee = zoneId ? getZone(ctx.db, ctx.store.id, zoneId)?.fee ?? null : null;
  const invalid = (cond: boolean) => (cond ? raw('aria-invalid="true"') : "");
  const e = state.error;
  const methods = paymentMethods(ctx.store);
  const rules = ctx.store.settings;
  const days = rules.reserveDays ?? [];
  const chosen = methods.some((m) => m.id === v.payment) ? v.payment : "cod";
  const payFailed = ctx.url.searchParams.get("pay") === "failed";
  return html`
  ${steps(l, 2)}
  <div class="wrap page-title compact"><h1>${t(l, "checkout.title")}</h1></div>
  <section class="wrap checkout">
    <form class="stack" method="post" action="/checkout" data-checkout-form novalidate>
      ${payFailed && !e ? html`<p class="form-error" role="alert">${t(l, "checkout.pay_failed")}</p>` : ""}
      ${e ? html`<p class="form-error" role="alert">${t(l, `checkout.err.${e}` as any)} ${e === "out_of_stock" || e === "invalid_item" || e === "empty" ? html`<a class="link" href="/cart">${t(l, "cart.title")}</a>` : ""}</p>` : ""}
      <input type="hidden" name="items" value="${state.items ?? "[]"}">
      <div class="field"><label for="f-name">${t(l, "checkout.name")}</label><input class="input" id="f-name" name="name" required maxlength="80" autocomplete="name" value="${v.name ?? ""}" ${invalid(e === "missing" && !v.name)}></div>
      <div class="field"><label for="f-phone">${t(l, "checkout.phone")}</label><input class="input" id="f-phone" name="phone" type="tel" inputmode="tel" required maxlength="30" autocomplete="tel" dir="ltr" value="${v.phone ?? ""}" aria-describedby="f-phone-help" ${invalid(e === "invalid_phone")}><p class="help" id="f-phone-help">${t(l, "checkout.phone_help")}</p></div>
      <div class="delivery-only" data-delivery-only ${chosen === "reserve" ? raw("hidden") : ""}>
      <div class="field"><label for="f-zone">${t(l, "checkout.city")}</label>
        <select class="input" id="f-zone" name="zone" required data-zone ${invalid(e === "invalid_zone")}>
          <option value="">${t(l, "checkout.choose_city")}</option>
          ${zones.map((z) => html`<option value="${z.id}" data-fee="${z.fee}" data-fee-text="${formatMoney(z.fee, l)}" ${zoneId === z.id ? raw("selected") : ""}>${zoneName(z, l)} — ${formatMoney(z.fee, l)}</option>`)}
        </select></div>
      <div class="field"><label for="f-address">${t(l, "checkout.address")}</label><input class="input" id="f-address" name="address" required maxlength="300" autocomplete="street-address" aria-describedby="f-address-help" value="${v.address ?? ""}" ${invalid(e === "missing" && !v.address)}><p class="help" id="f-address-help">${t(l, "checkout.address_help")}</p></div>
      </div>
      <div class="field code-field"><label for="f-code">${t(l, "checkout.code")}</label>
        <div class="code-row"><input class="input" id="f-code" name="code" maxlength="30" autocomplete="off" dir="ltr" value="${v.code ?? ""}" ${invalid(e === "bad_code")} data-code><button class="btn btn-ghost" type="button" data-apply-code>${t(l, "checkout.apply")}</button></div>
        <p class="help" data-code-msg aria-live="polite"></p></div>
      ${rules.giftCardsOn ? html`<div class="field gift-field"><label for="f-gift">${t(l, "gift.code_label")}</label><input id="f-gift" class="input" name="giftCode" value="${v.giftCode ?? ""}" dir="ltr" autocomplete="off" autocapitalize="characters" placeholder="XXXX-XXXX-XXXX" maxlength="20" ${invalid(e === "bad_gift")}><p class="help">${t(l, "gift.code_help")}</p></div>` : ""}
      ${creditsActive(rules) ? html`<label class="pay-opt credit-opt"><input type="checkbox" name="useCredits" value="1" data-use-credits ${v.useCredits === "1" ? raw("checked") : ""}><span><strong>${t(l, "credits.use")}</strong><p>${t(l, "credits.use_help", { n: rules.creditRedeemN!, value: formatMoney(rules.creditRedeemValue!, l) })}</p><p class="ok" data-credit-msg aria-live="polite"></p></span></label>` : ""}
      <div class="field"><label for="f-notes">${t(l, "checkout.notes")}</label><textarea class="input" id="f-notes" name="notes" maxlength="500">${v.notes ?? ""}</textarea></div>
      <fieldset class="field plain"><legend class="label">${t(l, "checkout.payment")}</legend>
        ${methods.map((m) => html`<label class="pay-opt"><input type="radio" name="payment" value="${m.id}" data-pay ${chosen === m.id ? raw("checked") : ""}><span><strong>${m.label(l)}</strong><p>${m.help(l)}</p></span></label>
        ${m.id === "reserve" ? html`<div class="hold-days" data-hold-days ${chosen === "reserve" ? "" : raw("hidden")}><p class="label">${t(l, "checkout.hold_q")}</p><div class="opt-row">${days.map((d, i) => html`<label><input type="radio" name="holdDays" value="${d}" ${String(d) === (v.holdDays ?? String(days[0])) || (!v.holdDays && i === 0) ? raw("checked") : ""}><span class="chip">${t(l, "checkout.hold_days", { n: d })}</span></label>`)}</div>
          <p class="help">${t(l, "checkout.hold_help", { n: rules.reserveMaxPieces ?? 3 })}</p></div>` : ""}`)}
      </fieldset>
      <button class="btn btn-block" type="submit">${t(l, "checkout.place")}</button>
      <p class="help checkout-terms">${t(l, "checkout.terms_pre")} <a class="link" href="/returns" target="_blank">${t(l, "returns.title")}</a></p>
    </form>
    ${summaryBox(ctx, state.preview ?? null, fee)}
  </section>`;
}

export function checkoutPage(ctx: Ctx): Response {
  return page(ctx, t(ctx.locale, "checkout.title"), "", checkoutBody(ctx, {}));
}

export async function checkoutSubmit(ctx: Ctx): Promise<Response> {
  const form = await readForm(ctx.req);
  if (!form) return redirect("/checkout");
  const itemsRaw = str(form, "items", 5000);
  let items: unknown = [];
  try { items = JSON.parse(itemsRaw || "[]"); } catch {}
  const values = { name: str(form, "name", 80), phone: str(form, "phone", 30), zone: str(form, "zone", 10), address: str(form, "address", 300), notes: str(form, "notes", 500), code: str(form, "code", 30),
    payment: str(form, "payment", 20) || "cod", holdDays: str(form, "holdDays", 3), useCredits: str(form, "useCredits", 2), giftCode: str(form, "giftCode", 20) };
  const payment = getPaymentMethod(ctx.store, values.payment);
  const cleaned = cleanItems(items) ?? [];
  const result = payment
    ? placeOrder(ctx.db, ctx.store.id, {
      items: cleaned, name: values.name, phone: values.phone, zoneId: Number(values.zone) || null, address: values.address, notes: values.notes,
      payment: payment.id, holdDays: Number(values.holdDays), code: values.code, useCredits: values.useCredits === "1", giftCode: values.giftCode,
    })
    : { ok: false as const, error: "payment" as const };
  if (!result.ok) {
    const preview = buildPreview(ctx, cleaned, ctx.locale);
    return page(ctx, t(ctx.locale, "checkout.title"), "", checkoutBody(ctx, { error: result.error, values, items: itemsRaw, preview }), { status: 400 });
  }
  // card orders alert the owner once the bank says yes (see the demo bank page)
  if (result.order.payState !== "pending") notifyNewOrder(ctx.store, result.order, getOrderItems(ctx.db, result.order.id), ctx.origin);
  const start = result.order.payState === "pending" || payment!.id !== "card" ? await payment!.start(result.order) : {};
  if (start.redirect) return redirect(start.redirect);
  return redirect(`/order/${result.order.number}?t=${orderToken(result.order.id)}`);
}

export function confirmationPage(ctx: Ctx): Response {
  const l = ctx.locale;
  const number = Number(ctx.params.number);
  const order = Number.isInteger(number) ? getOrderByNumber(ctx.db, ctx.store.id, number) : null;
  const token = ctx.url.searchParams.get("t") ?? "";
  if (!order || !checkOrderToken(order.id, token)) return notFound(ctx);
  const items = getOrderItems(ctx.db, order.id);
  const zone = order.zoneId ? getZone(ctx.db, ctx.store.id, order.zoneId) : null;
  const wa = waLink(ctx.store.settings.whatsapp, orderWhatsAppText(order, items, l));
  const reserved = order.kind === "reserve";
  if (order.payState === "pending") return redirect(`/pay/demo/${order.number}?t=${token}`);
  const until = order.holdUntil ? new Date(order.holdUntil).toLocaleString(l === "ar" ? "ar-PS" : "en-GB", { timeZone: SHOP_TZ, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : "";
  const address = storeAddress(ctx.store, l);
  const hours = l === "en" ? ctx.store.settings.hoursEn || ctx.store.settings.hoursAr : ctx.store.settings.hoursAr || ctx.store.settings.hoursEn;
  return page(ctx, t(l, reserved ? "reserve.title" : "order.title"), "", html`
  ${steps(l, 3)}
  <section class="wrap confirm" data-order-placed>
    ${reserved ? "" : track(order.status, l)}
    <p class="confirm-mark">${icons.check(40)}</p>
    <h1>${t(l, reserved ? "reserve.title" : "order.title")}</h1>
    ${reserved ? html`<div class="reserve-box">
      <p><strong>${t(l, "reserve.until", { when: until })}</strong></p>
      <p>${t(l, "reserve.next")}</p>
      ${address ? html`<p>${icons.pin(16)} ${address}</p>` : ""}${hours ? html`<p class="pre">${icons.clock(16)} ${hours}</p>` : ""}
    </div>` : ""}
    ${order.payState === "paid_demo" ? html`<p class="paid-demo">${icons.check(16)} ${t(l, "order.paid_demo")}</p>` : ""}
    <p>${t(l, "order.number")}</p>
    <p class="num">#${order.number}</p>
    ${reserved ? "" : html`<p>${t(l, "order.next")}</p>`}
    <div class="summary-box">
      ${items.map((i) => html`<div class="sum-line"><span>${i.name}${i.size || i.color ? ` (${[i.size, colorLabel(i.color, l)].filter(Boolean).join(" / ")})` : ""} ×${i.qty}</span><span>${formatMoney(i.unitPrice * i.qty, l)}</span></div>`)}
      ${order.discount ? html`<div class="sum-line discount"><span>${t(l, "checkout.discount")} (${order.code})</span><span>−${formatMoney(order.discount, l)}</span></div>` : ""}
      ${order.giftAmount ? html`<div class="sum-line discount"><span>${t(l, "gift.paid")}</span><span>−${formatMoney(order.giftAmount, l)}</span></div>` : ""}
      ${order.creditDiscount ? html`<div class="sum-line discount"><span>${t(l, "credits.used", { n: order.creditsUsed })}</span><span>−${formatMoney(order.creditDiscount, l)}</span></div>` : ""}
      ${reserved ? "" : html`<div class="sum-line"><span>${t(l, "checkout.delivery")} — ${zone ? zoneName(zone, l) : order.zoneName}</span><span>${formatMoney(order.deliveryFee, l)}</span></div>`}
      <div class="sum-line total"><span>${t(l, "checkout.total")}</span><span>${formatMoney(order.total, l)}</span></div>
    </div>
    <div class="actions">
      ${wa ? html`<a class="btn btn-wa" href="${wa}" target="_blank" rel="noopener">${icons.whatsapp(18)} ${t(l, "order.send_whatsapp")}</a>` : ""}
      <a class="btn btn-ghost" href="/store">${t(l, "cart.continue")}</a>
    </div>
    ${creditsActive(ctx.store.settings) && order.phone ? (() => {
      const n = creditBalance(ctx.db, ctx.store.id, order.phone);
      const earn = reserved || order.status === "delivered" || order.payState === "pending" || order.payState === "failed" ? 0 : creditsFor(ctx.store.settings, order);
      const hint = earn > 0 ? t(l, "credits.will_earn", { n: earn }) : t(l, reserved ? "credits.hint_reserve" : "credits.hint", { every: formatMoney(ctx.store.settings.creditEvery!, l) });
      return html`<p class="credit-note">${icons.spark(16)} <span>${hint}${n > 0 ? html` ${t(l, "credits.have", { n })}` : ""} <a class="link" href="/credits">${t(l, "credits.see")}</a></span></p>`;
    })() : ""}
    <p class="help"><a class="link" href="/returns">${t(l, "returns.title")}</a></p>
  </section>`);
}
