import { notifyGiftCard } from "../../orders/alerts";
// Gift cards in the shop: choose a design and amount, write a message, and pay (demo card = active at once,
// in the shop = the owner activates it). Each card has a private page to share; anyone can check a balance.
import { html, raw, type SafeHtml } from "../../render/html";
import type { ShopRules, GiftTile } from "../../stores/rules";
import type { Locale } from "../../types";
import { t } from "../../i18n/index";
import { formatMoney } from "../../catalog/pricing";
import { giftCard3d } from "../../render/giftcard";
import { createGiftCard, getGiftCard, giftByCode, giftByToken, cleanCode, usable, isExpired, setGiftStatus, GIFT_DESIGNS, type GiftDesign } from "../../orders/giftcards";
import { normalizePhone, waLink } from "../../orders/whatsapp";
import { localInputToIso, isoToLocalInput } from "../../catalog/time";
import { readForm, redirect, str, json, type Ctx } from "../context";
import { notFound, page, pageHero } from "./common";
import { bankPage } from "./pay-demo";

type Values = Record<string, string>;

const offered = (s: ShopRules) => (s.giftAmounts?.length ? s.giftAmounts : [10000, 20000, 50000]);
const tileName = (tile: GiftTile, l: Locale) => (l === "en" ? tile.nameEn || tile.nameAr : tile.nameAr || tile.nameEn);

/** The fixed amounts on the buy page: the usual ones plus any shown gift card product's amount. */
function buyable(s: ShopRules): number[] {
  const tiles = (s.giftShelf ?? []).filter((x) => x.on && x.amount).map((x) => x.amount);
  return [...new Set([...offered(s), ...tiles])].sort((a, b) => a - b);
}

/** Gift card "products" the owner put in the shop list, shown like product cards. Empty when gift cards are off. */
export function giftTiles(ctx: Ctx): SafeHtml[] {
  const s = ctx.store.settings, l = ctx.locale;
  if (!s.giftCardsOn) return [];
  const low = Math.min(...offered(s), ...(s.giftCustomMin && s.giftCustomMax ? [s.giftCustomMin] : []));
  return (s.giftShelf ?? []).filter((x) => x.on).map((x) => {
    const name = tileName(x, l) || t(l, "gift.card");
    return html`<a class="card gift-tile" href="/gift-cards?pick=${x.id}" data-reveal>
      <div class="card-media gift-tile-media">
        ${giftCard3d(ctx.store, l, { design: x.design, amount: x.amount || null }, { tile: true })}
        <span class="card-cta" aria-hidden="true">${t(l, "gift.tile_cta")}</span>
      </div>
      <span class="tag"><span class="now">${x.amount ? formatMoney(x.amount, l) : t(l, "gift.from_price", { price: formatMoney(low, l) })}</span></span>
      <h3 class="card-name">${name}</h3>
    </a>`;
  });
}
const expiryFor = (months: number | undefined) => {
  if (!months) return null;
  const d = new Date(); d.setMonth(d.getMonth() + months);
  return localInputToIso(`${isoToLocalInput(d.toISOString()).slice(0, 10)}T23:59`);
};

function giftPage(ctx: Ctx, state: { error?: string; values?: Values; status?: number } = {}): Response {
  const l = ctx.locale, s = ctx.store.settings;
  const tile = state.values ? undefined : (s.giftShelf ?? []).find((x) => x.on && x.id === ctx.url.searchParams.get("pick"));
  const v: Values = state.values ?? (tile ? { design: tile.design, ...(tile.amount ? { amount: String(tile.amount) } : {}) } : {});
  const amounts = buyable(s);
  const custom = s.giftCustomMin && s.giftCustomMax;
  const chosen = v.amount ?? String(amounts[Math.min(1, amounts.length - 1)]);
  const design = (GIFT_DESIGNS as readonly string[]).includes(v.design ?? "") ? (v.design as GiftDesign) : "brand";
  const body = html`
  ${pageHero(ctx, { title: t(l, "gift.title"), subtitle: t(l, "gift.subtitle"), crumbs: [["/gift-cards", t(l, "gift.title")]], tone: "plain" })}
  <section class="wrap section gift-shop">
    <div class="gift-stage">${giftCard3d(ctx.store, l, { design, amount: Number(chosen) || amounts[0], toName: v.to_name, fromName: v.from_name, message: v.message }, { live: true, flip: true })}</div>
    <form method="post" action="/gift-cards" class="gift-form" novalidate>
      ${state.error ? html`<p class="form-error" role="alert">${t(l, `gift.err.${state.error}` as any)}</p>` : ""}
      <fieldset class="field plain"><legend class="label">${t(l, "gift.design")}</legend>
        <div class="gift-designs">${GIFT_DESIGNS.map((d) => html`<label class="gift-design"><input type="radio" name="design" value="${d}" data-g-design ${d === design ? raw("checked") : ""}><span class="gift-swatch" data-design="${d}" aria-hidden="true"></span><span>${t(l, `gift.d_${d}` as any)}</span></label>`)}</div>
      </fieldset>
      <fieldset class="field plain"><legend class="label">${t(l, "gift.amount")}</legend>
        <div class="opt-row">${amounts.map((a) => html`<label><input type="radio" name="amount" value="${a}" data-g-amount-pick data-text="${formatMoney(a, l)}" ${String(a) === chosen ? raw("checked") : ""}><span class="chip">${formatMoney(a, l)}</span></label>`)}
          ${custom ? html`<label><input type="radio" name="amount" value="custom" data-g-amount-pick ${chosen === "custom" ? raw("checked") : ""}><span class="chip">${t(l, "gift.other")}</span></label>` : ""}</div>
        ${custom ? html`<label class="gift-custom"><span class="sr-only">${t(l, "gift.other")}</span><span class="cur">₪</span><input class="input" name="custom" inputmode="numeric" dir="ltr" value="${v.custom ?? ""}" data-g-custom placeholder="${s.giftCustomMin! / 100}–${s.giftCustomMax! / 100}"></label>` : ""}
      </fieldset>
      <div class="grid2">
        <div class="field"><label for="g-to">${t(l, "gift.to_name")}</label><input id="g-to" class="input" name="to_name" maxlength="40" value="${v.to_name ?? ""}" data-g-input="to"></div>
        <div class="field"><label for="g-from">${t(l, "gift.from_name")}</label><input id="g-from" class="input" name="from_name" maxlength="40" value="${v.from_name ?? ""}" data-g-input="from"></div>
      </div>
      <div class="field"><label for="g-msg">${t(l, "gift.message")}</label><textarea id="g-msg" class="input" name="message" rows="2" maxlength="200" data-g-input="msg">${v.message ?? ""}</textarea></div>
      <div class="grid2">
        <div class="field"><label for="g-bn">${t(l, "gift.buyer_name")}</label><input id="g-bn" class="input" name="buyer_name" required maxlength="60" autocomplete="name" value="${v.buyer_name ?? ""}"></div>
        <div class="field"><label for="g-bp">${t(l, "checkout.phone")}</label><input id="g-bp" class="input" name="buyer_phone" required type="tel" inputmode="tel" dir="ltr" autocomplete="tel" value="${v.buyer_phone ?? ""}"></div>
      </div>
      <fieldset class="field plain"><legend class="label">${t(l, "checkout.payment")}</legend>
        ${s.cardDemo ? html`<label class="pay-opt"><input type="radio" name="payment" value="card" ${v.payment !== "shop" ? raw("checked") : ""}><span><strong>${t(l, "payment.card")}</strong><p>${t(l, "gift.card_help")}</p></span></label>` : ""}
        <label class="pay-opt"><input type="radio" name="payment" value="shop" ${!s.cardDemo || v.payment === "shop" ? raw("checked") : ""}><span><strong>${t(l, "gift.pay_shop")}</strong><p>${t(l, "gift.pay_shop_help")}</p></span></label>
      </fieldset>
      <button class="btn btn-block" type="submit">${t(l, "gift.buy")}</button>
      <p class="help">${s.giftMonths ? t(l, "gift.valid_months", { n: s.giftMonths }) : t(l, "gift.valid_always")}</p>
    </form>
  </section>
  <section class="wrap section tight gift-balance" id="balance">
    <h2>${t(l, "gift.balance_title")}</h2>
    <form class="balance-form" data-gift-balance data-left="${t(l, "gift.left_short")}" data-bad="${t(l, "gift.bad_code")}" data-slow="${t(l, "gift.slow")}"><label class="sr-only" for="g-code">${t(l, "gift.code_label")}</label><input id="g-code" class="input" name="code" dir="ltr" placeholder="XXXX-XXXX-XXXX" maxlength="20" autocomplete="off" autocapitalize="characters"><button class="btn btn-ghost" type="submit">${t(l, "gift.check")}</button></form>
    <p class="balance-out" data-balance-out aria-live="polite"></p>
  </section>`;
  return page(ctx, t(l, "gift.title"), t(l, "gift.subtitle"), body, { status: state.status });
}

export function giftCardsPage(ctx: Ctx): Response {
  if (!ctx.store.settings.giftCardsOn) return notFound(ctx);
  return giftPage(ctx);
}

export async function giftCardsBuy(ctx: Ctx): Promise<Response> {
  const s = ctx.store.settings;
  if (!s.giftCardsOn) return notFound(ctx);
  const form = await readForm(ctx.req);
  if (!form) return giftPage(ctx, { error: "missing", status: 400 });
  const v: Values = {};
  for (const k of ["amount", "custom", "design", "to_name", "from_name", "message", "buyer_name", "buyer_phone", "payment"]) v[k] = str(form, k, k === "message" ? 200 : 60).trim();
  const amounts = buyable(s);
  let amount = Number(v.amount);
  if (v.amount === "custom") {
    amount = Math.round(Number(v.custom) * 100);
    if (!s.giftCustomMin || !s.giftCustomMax || !Number.isFinite(amount) || amount < s.giftCustomMin || amount > s.giftCustomMax) return giftPage(ctx, { error: "amount", values: v, status: 400 });
  } else if (!amounts.includes(amount)) return giftPage(ctx, { error: "amount", values: v, status: 400 });
  const design = (GIFT_DESIGNS as readonly string[]).includes(v.design) ? (v.design as GiftDesign) : "brand";
  const phone = normalizePhone(v.buyer_phone);
  if (!v.buyer_name || !phone) return giftPage(ctx, { error: "missing", values: v, status: 400 });
  const payment = v.payment === "card" && s.cardDemo ? "card" : "shop";
  const card = createGiftCard(ctx.db, ctx.store.id, { amount, design, toName: v.to_name, fromName: v.from_name, message: v.message, buyerName: v.buyer_name, buyerPhone: phone,
    status: "pending", paidVia: payment, expiresAt: expiryFor(s.giftMonths), actor: `Shopper: ${v.buyer_name}` });
  if (payment === "shop") notifyGiftCard(ctx.store, card, ctx.origin);
  return redirect(payment === "card" ? `/pay/gift/${card.id}?t=${card.viewToken}` : `/gift/${card.viewToken}`);
}

/** The card's own page, from the private link the buyer gets: the code shows only once it's paid for. */
export function giftView(ctx: Ctx): Response {
  const l = ctx.locale;
  const c = giftByToken(ctx.db, ctx.store.id, String(ctx.params.token ?? ""));
  if (!c) return notFound(ctx);
  const live = usable(c);
  const url = `${ctx.origin}/gift/${c.viewToken}`;
  const state = c.status === "pending" ? t(l, "gift.state_pending") : c.status === "disabled" ? t(l, "gift.state_off") : isExpired(c) ? t(l, "gift.state_expired") : c.balance === 0 ? t(l, "gift.state_used") : "";
  const body = html`
  <section class="wrap section gift-view">
    <div class="gift-stage">${giftCard3d(ctx.store, l, { design: c.design, amount: c.initial, toName: c.toName, fromName: c.fromName, message: c.message, code: c.status === "active" ? c.code : null }, { flip: true })}</div>
    <div class="gift-view-info">
      <h1>${c.toName ? t(l, "gift.for", { name: c.toName }) : t(l, "gift.card")}</h1>
      ${state ? html`<p class="gift-state">${state}</p>` : ""}
      ${c.status === "pending" ? html`<p>${t(l, "gift.pending_help")}</p>` : ""}
      ${c.status === "active" ? html`<p class="gift-code-big" dir="ltr">${c.code}</p><p>${t(l, "gift.left", { amount: formatMoney(c.balance, l) })}</p>
        ${live ? html`<p class="help">${t(l, "gift.how_to_use")}</p>` : ""}
        <div class="gift-actions"><a class="btn btn-wa" href="${waLink("", t(l, "gift.share_text", { shop: ctx.store.name, url }))}" target="_blank" rel="noopener">${t(l, "gift.share")}</a><a class="btn btn-ghost" href="/store">${t(l, "home.see_all")}</a></div>` : ""}
    </div>
  </section>`;
  const res = page(ctx, t(l, "gift.card"), "", body);
  res.headers.set("x-robots-tag", "noindex");
  res.headers.set("cache-control", "no-store");
  return res;
}

// at most 20 balance checks a minute per shop, so codes can't be guessed by trying
const checks = new Map<number, { minute: number; n: number }>();
const allowCheck = (storeId: number) => {
  const minute = Math.floor(Date.now() / 60000), c = checks.get(storeId);
  if (!c || c.minute !== minute) { checks.set(storeId, { minute, n: 1 }); return true; }
  return ++c.n <= 20;
};
export function resetGiftChecks() { checks.clear(); }

export async function giftBalance(ctx: Ctx): Promise<Response> {
  if (!ctx.store.settings.giftCardsOn) return notFound(ctx);
  if (!allowCheck(ctx.store.id)) return json({ ok: false, error: "slow" }, 429);
  const body = await ctx.req.json().catch(() => null) as any;
  const code = cleanCode(String(body?.code ?? ""));
  const c = code ? giftByCode(ctx.db, ctx.store.id, code) : null;
  if (!c || c.status !== "active") return json({ ok: false });
  return json({ ok: true, balanceText: isExpired(c) ? t(ctx.locale, "gift.state_expired") : formatMoney(c.balance, ctx.locale) });
}

export function giftBankPage(ctx: Ctx): Response {
  const c = getGiftCard(ctx.db, ctx.store.id, Number(ctx.params.id));
  const token = ctx.url.searchParams.get("t") ?? "";
  if (!c || c.viewToken !== token || c.paidVia !== "card") return notFound(ctx);
  if (c.status !== "pending") return redirect(`/gift/${c.viewToken}`);
  return bankPage(ctx, { amount: c.initial, to: t(ctx.locale, "gift.bank_to", { shop: ctx.store.name }), action: `/pay/gift/${c.id}`, token });
}

export async function giftBankAnswer(ctx: Ctx): Promise<Response> {
  const form = await readForm(ctx.req);
  const c = getGiftCard(ctx.db, ctx.store.id, Number(ctx.params.id));
  const token = form ? str(form, "t", 40) : "";
  if (!c || c.viewToken !== token || c.paidVia !== "card") return notFound(ctx);
  const result = form ? str(form, "result", 10) : "";
  // only a card still waiting changes; a declined card is turned off so it can never be spent
  if (c.status === "pending") {
    setGiftStatus(ctx.db, ctx.store.id, c.id, result === "approve" ? "active" : "disabled");
    if (result === "approve") notifyGiftCard(ctx.store, { ...c, status: "active" }, ctx.origin);
  }
  return redirect(result === "approve" || c.status === "active" ? `/gift/${c.viewToken}` : "/gift-cards?pay=failed");
}
