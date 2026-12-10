// "My credits": a shopper types the phone number they order with and sees their credits (counts only:
// no name, address or orders), plus the credits still on the way from orders that haven't arrived yet.
import { html } from "../../render/html";
import { t } from "../../i18n/index";
import { formatMoney } from "../../catalog/pricing";
import { icons } from "../../render/icons";
import { creditsActive, creditBalance, pendingCredits, creditOffer, creditLookupAllowed } from "../../orders/credits";
import { normalizePhone } from "../../orders/whatsapp";
import { readForm, str, type Ctx } from "../context";
import { notFound, page, pageHero } from "./common";

type Result = { balance: number; pending: number } | { error: "bad_phone" | "slow" };

function creditsView(ctx: Ctx, phoneTyped = "", result?: Result, status = 200): Response {
  const l = ctx.locale, r = ctx.store.settings;
  const value = (n: number) => formatMoney(n, l);
  let out = html``;
  if (result && "error" in result) out = html`<p class="form-error" role="alert">${t(l, `credits.${result.error}`)}</p>`;
  else if (result) {
    const { balance, pending } = result;
    const off = creditOffer(r, balance, Number.MAX_SAFE_INTEGER).value;
    out = html`<div class="credit-result" role="status">
      ${balance > 0 ? html`<p class="credit-big">${icons.spark(22)} <strong>${t(l, "credits.you_have", { n: balance })}</strong></p>
        <p>${off ? t(l, "credits.worth", { value: value(off) }) : t(l, "credits.need_more", { n: r.creditRedeemN!, value: value(r.creditRedeemValue!) })}</p>` : ""}
      ${pending > 0 ? html`<p class="credit-way"><strong>${t(l, "credits.on_way", { n: pending })}</strong> · ${t(l, "credits.on_way_help")}</p>` : ""}
      ${balance <= 0 && pending <= 0 ? html`<p>${t(l, "credits.none_number")}</p>` : ""}
    </div>`;
  }
  const body = html`
  ${pageHero(ctx, { title: t(l, "credits.mine"), subtitle: t(l, "credits.page_sub"), crumbs: [["/credits", t(l, "credits.mine")]], tone: "plain" })}
  <section class="wrap section tight credit-page">
    <form method="post" action="/credits" class="balance-form">
      <label class="sr-only" for="cr-phone">${t(l, "checkout.phone")}</label>
      <input id="cr-phone" class="input" name="phone" type="tel" inputmode="tel" dir="ltr" autocomplete="tel" required maxlength="30" value="${phoneTyped}" placeholder="05X XXX XXXX">
      <button class="btn" type="submit">${t(l, "credits.check")}</button>
    </form>
    <div aria-live="polite">${out}</div>
    <p class="help">${t(l, "credits.how", { every: value(r.creditEvery!), n: r.creditRedeemN!, value: value(r.creditRedeemValue!) })}</p>
  </section>`;
  return page(ctx, t(l, "credits.mine"), t(l, "credits.page_sub"), body, { status });
}

export function creditsPage(ctx: Ctx): Response {
  if (!creditsActive(ctx.store.settings)) return notFound(ctx);
  return creditsView(ctx);
}

export async function creditsLookup(ctx: Ctx): Promise<Response> {
  if (!creditsActive(ctx.store.settings)) return notFound(ctx);
  const form = await readForm(ctx.req);
  const typed = form ? str(form, "phone", 30).trim() : "";
  const phone = normalizePhone(typed);
  if (!phone) return creditsView(ctx, typed, { error: "bad_phone" }, 400);
  if (!creditLookupAllowed(ctx.store.id)) return creditsView(ctx, typed, { error: "slow" }, 429);
  return creditsView(ctx, typed, { balance: creditBalance(ctx.db, ctx.store.id, phone), pending: pendingCredits(ctx.db, ctx.store.id, phone, ctx.store.settings) });
}
