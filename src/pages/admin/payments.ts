// Owner pages for round 4's money rules: how shoppers can pay (demo card, reserve to try) and credits.
import { html, raw } from "../../render/html";
import { ta } from "../../i18n/admin";
import { formatMoney } from "../../catalog/pricing";
import { cleanRules, RESERVE_DAY_CHOICES } from "../../stores/rules";
import { adjustCredits, creditBalance, creditCustomers, creditHistory, creditsActive, pendingByPhone, pendingCredits } from "../../orders/credits";
import { normalizePhone } from "../../orders/whatsapp";
import { actorLabel } from "../../catalog/stock-log";
import { redirect } from "../context";
import { adminLayout, adminNotFound, csrfField, fmtDate, fstr, owner, type AdminCtx } from "./shared";

const shekels = (agorot: number | undefined) => (agorot ? String(agorot / 100) : "");
const toAgorot = (s: string) => (/^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : NaN);

function paymentsView(ctx: AdminCtx, state: { error?: string; status?: number } = {}): Response {
  const l = ctx.locale;
  const r = ctx.store.settings;
  const days = r.reserveDays ?? [2, 3];
  const example = creditsActive(r) ? ta(l, "a.pay.example", { every: formatMoney(r.creditEvery!, l), n: r.creditRedeemN!, value: formatMoney(r.creditRedeemValue!, l) }) : "";
  const body = html`
  <form method="post" action="/admin/payments" class="a-form">${csrfField(ctx)}
    <section class="a-card"><h2>${ta(l, "a.pay.cod")}</h2><p class="a-muted">${ta(l, "a.pay.cod_help")}</p></section>
    <section class="a-card"><h2>${ta(l, "a.pay.card")}</h2>
      <label class="a-check"><input type="checkbox" name="cardDemo" value="1" ${r.cardDemo ? raw("checked") : ""}> ${ta(l, "a.pay.card_on")}</label>
      <p class="a-muted">${ta(l, "a.pay.card_help")}</p></section>
    <section class="a-card"><h2>${ta(l, "a.pay.reserve")}</h2>
      <label class="a-check"><input type="checkbox" name="reserveOn" value="1" ${r.reserveOn ? raw("checked") : ""}> ${ta(l, "a.pay.reserve_on")}</label>
      <fieldset class="a-opts"><legend>${ta(l, "a.pay.reserve_days")}</legend>
        ${RESERVE_DAY_CHOICES.map((d) => html`<label class="a-check"><input type="checkbox" name="reserveDays" value="${d}" ${days.includes(d) ? raw("checked") : ""}> ${ta(l, "a.pay.days", { n: d })}</label>`)}</fieldset>
      <label class="a-field a-narrow"><span>${ta(l, "a.pay.reserve_max")}</span><input type="number" name="reserveMaxPieces" min="1" max="10" value="${r.reserveMaxPieces ?? 3}"></label>
      <p class="a-muted">${ta(l, "a.pay.reserve_help")}</p></section>
    <section class="a-card" id="credits"><h2>${ta(l, "a.pay.credits")}</h2>
      <label class="a-check"><input type="checkbox" name="creditsOn" value="1" ${r.creditsOn ? raw("checked") : ""}> ${ta(l, "a.pay.credits_on")}</label>
      <div class="a-grid3">
        <label class="a-field"><span>${ta(l, "a.pay.every")}</span><span class="a-money"><b>₪</b><input name="creditEvery" inputmode="decimal" dir="ltr" value="${shekels(r.creditEvery) || "100"}"></span></label>
        <label class="a-field"><span>${ta(l, "a.pay.redeem_n")}</span><input name="creditRedeemN" inputmode="numeric" dir="ltr" value="${r.creditRedeemN ?? 5}"></label>
        <label class="a-field"><span>${ta(l, "a.pay.redeem_value")}</span><span class="a-money"><b>₪</b><input name="creditRedeemValue" inputmode="decimal" dir="ltr" value="${shekels(r.creditRedeemValue) || "50"}"></span></label>
      </div>
      ${example ? html`<p class="a-example">${example}</p>` : ""}
      <p class="a-muted">${ta(l, "a.pay.credits_help")}</p>
      ${r.creditsOn ? html`<p><a class="a-btn a-ghost" href="/admin/credits">${ta(l, "a.nav.credits")}</a></p>` : ""}
    </section>
    <div class="a-actions a-sticky"><button class="a-btn" type="submit">${ta(l, "a.save")}</button></div>
  </form>`;
  return adminLayout(ctx, { title: ta(l, "a.nav.payments"), body, active: "/admin/payments", status: state.status, error: state.error, flash: ctx.url.searchParams.get("ok") ? ta(l, "a.saved") : null });
}

export const paymentsPage = owner((ctx) => paymentsView(ctx));

export const paymentsSave = owner((ctx) => {
  const f = ctx.form;
  const on = (k: string) => (f?.getAll(k) ?? []).includes("1");
  const creditsOn = on("creditsOn");
  const every = toAgorot(fstr(f, "creditEvery", 12)), n = Number(fstr(f, "creditRedeemN", 6)), value = toAgorot(fstr(f, "creditRedeemValue", 12));
  const wanted = {
    cardDemo: on("cardDemo"), reserveOn: on("reserveOn"),
    reserveDays: (f?.getAll("reserveDays") ?? []).map(Number), reserveMaxPieces: Number(fstr(f, "reserveMaxPieces", 3)) || 3,
    creditsOn, creditEvery: every, creditRedeemN: n, creditRedeemValue: value,
  };
  const clean = cleanRules(wanted);
  if (creditsOn && (clean.creditEvery === undefined || clean.creditRedeemN === undefined || clean.creditRedeemValue === undefined)) {
    return paymentsView(ctx, { error: ta(ctx.locale, "a.pay.bad_credits"), status: 400 });
  }
  if (wanted.reserveOn && !clean.reserveDays?.length) return paymentsView(ctx, { error: ta(ctx.locale, "a.pay.bad_days"), status: 400 });
  const keep: Record<string, unknown> = { cardDemo: clean.cardDemo, reserveOn: clean.reserveOn, creditsOn: clean.creditsOn };
  for (const k of ["reserveDays", "reserveMaxPieces", "creditEvery", "creditRedeemN", "creditRedeemValue"] as const) if (clean[k] !== undefined) keep[k] = clean[k];
  ctx.db.query("UPDATE stores SET settings_json = json_patch(COALESCE(settings_json, '{}'), ?) WHERE id = ?").run(JSON.stringify(keep), ctx.store.id);
  return redirect("/admin/payments?ok=saved");
});

export const creditsPage = owner((ctx) => {
  const l = ctx.locale;
  const pend = pendingByPhone(ctx.db, ctx.store.id, ctx.store.settings);
  const rows = creditCustomers(ctx.db, ctx.store.id);
  for (const [phone, p] of pend) if (!rows.some((r) => r.phone === phone)) rows.push({ phone, name: p.name, balance: 0, earned: 0, spent: 0, last: "" });
  const body = html`
  <p class="a-lead">${ta(l, "a.cr.lead")}</p>
  ${!creditsActive(ctx.store.settings) ? html`<p class="a-card a-muted">${ta(l, "a.cr.off")} <a href="/admin/payments#credits">${ta(l, "a.nav.payments")}</a></p>` : ""}
  <div class="a-card a-table-card">
    ${rows.length ? html`<table class="a-table"><thead><tr><th>${ta(l, "a.c.name")}</th><th>${ta(l, "a.c.phone")}</th><th class="a-num">${ta(l, "a.cr.balance")}</th><th class="a-num">${ta(l, "a.cr.pending")}</th><th class="a-num">${ta(l, "a.cr.earned")}</th><th class="a-num">${ta(l, "a.cr.spent")}</th></tr></thead>
      <tbody>${rows.map((r) => html`<tr><td><a href="/admin/credits/${r.phone}">${r.name || "—"}</a></td><td><bdi dir="ltr">+${r.phone}</bdi></td><td class="a-num"><strong>${r.balance}</strong></td><td class="a-num">${pend.get(r.phone)?.n || "—"}</td><td class="a-num">${r.earned}</td><td class="a-num">${r.spent}</td></tr>`)}</tbody></table>`
      : html`<p class="a-muted r-empty">${ta(l, "a.cr.none")}</p>`}
  </div>`;
  return adminLayout(ctx, { title: ta(l, "a.nav.credits"), body, active: "/admin/credits" });
});

function personView(ctx: AdminCtx, phone: string, state: { error?: string; status?: number } = {}): Response {
  const l = ctx.locale;
  const hist = creditHistory(ctx.db, ctx.store.id, phone);
  const name = (ctx.db.query("SELECT customer_name n FROM orders WHERE store_id = ? AND phone = ? AND payment != 'store' ORDER BY id DESC LIMIT 1").get(ctx.store.id, phone) as any)?.n ?? "";
  const bal = creditBalance(ctx.db, ctx.store.id, phone);
  const coming = pendingCredits(ctx.db, ctx.store.id, phone, ctx.store.settings);
  const body = html`
  <p class="cr-head"><strong>${name || "—"}</strong> · <bdi dir="ltr">+${phone}</bdi> · <a href="/admin/orders?q=${phone}">${ta(l, "a.cr.orders")}</a></p>
  <p class="cr-balance">${ta(l, "a.cr.balance")}: <strong>${bal}</strong>${creditsActive(ctx.store.settings) ? html` <span class="a-muted">(${ta(l, "a.cr.worth", { value: formatMoney(Math.floor(bal / ctx.store.settings.creditRedeemN!) * ctx.store.settings.creditRedeemValue!, l) })})</span>` : ""}${coming ? html` · <span class="cr-way">${ta(l, "a.cr.coming", { n: coming })}</span>` : ""}</p>
  ${coming ? html`<p class="a-muted">${ta(l, "a.cr.coming_help")}</p>` : ""}
  <div class="a-card a-table-card">
    ${hist.length ? html`<table class="a-table"><thead><tr><th>${ta(l, "a.cr.when")}</th><th>${ta(l, "a.cr.what")}</th><th>${ta(l, "a.cr.order")}</th><th class="a-num">${ta(l, "a.cr.change")}</th></tr></thead>
      <tbody>${hist.map((h) => html`<tr><td>${fmtDate(h.createdAt, l)}</td><td>${ta(l, `a.cr.k_${h.kind}` as any)}${h.note ? html` · <span dir="auto">${h.note}</span>` : ""}${h.actor ? html` <span class="a-muted">(${h.actor})</span>` : ""}</td>
        <td>${h.orderId ? html`<a href="/admin/orders/${h.orderId}">#${h.orderNumber}</a>` : "—"}</td><td class="a-num ${h.delta > 0 ? "cr-plus" : "cr-minus"}" dir="ltr">${h.delta > 0 ? "+" : ""}${h.delta}</td></tr>`)}</tbody></table>`
      : html`<p class="a-muted r-empty">${ta(l, "a.cr.none")}</p>`}
  </div>
  <section class="a-card"><h2>${ta(l, "a.cr.adjust")}</h2>
    <form method="post" action="/admin/credits/${phone}" class="a-inline-form">${csrfField(ctx)}
      <label class="a-field a-narrow"><span>${ta(l, "a.cr.delta")}</span><input name="delta" inputmode="numeric" dir="ltr" placeholder="+5 / -5" required></label>
      <label class="a-field"><span>${ta(l, "a.cr.note")}</span><input name="note" maxlength="200" required></label>
      <button class="a-btn a-ghost" type="submit">${ta(l, "a.save")}</button>
    </form>
    <small class="a-muted">${ta(l, "a.cr.adjust_help")}</small></section>`;
  return adminLayout(ctx, { title: ta(l, "a.nav.credits"), body, active: "/admin/credits", status: state.status, error: state.error, flash: ctx.url.searchParams.get("ok") ? ta(l, "a.saved") : null });
}

const phoneParam = (ctx: AdminCtx) => { const p = normalizePhone(String(ctx.params.phone ?? "")); return p && /^\d{11,13}$/.test(p) ? p : null; };

export const creditPerson = owner((ctx) => {
  const phone = phoneParam(ctx);
  return phone ? personView(ctx, phone) : adminNotFound(ctx);
});

export const creditAdjust = owner((ctx) => {
  const phone = phoneParam(ctx);
  if (!phone) return adminNotFound(ctx);
  const delta = Number(fstr(ctx.form, "delta", 8).replace(/^\+/, ""));
  const note = fstr(ctx.form, "note", 200);
  if (!note || !adjustCredits(ctx.db, ctx.store.id, phone, delta, note, actorLabel(ctx.session))) return personView(ctx, phone, { error: ta(ctx.locale, "a.cr.bad_adjust"), status: 400 });
  return redirect(`/admin/credits/${phone}?ok=saved`);
});
