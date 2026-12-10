// Owner pages for gift cards: make, edit, turn off/on, correct balances, see each card's history.
import { html, raw } from "../../render/html";
import { ta } from "../../i18n/admin";
import { formatMoney } from "../../catalog/pricing";
import { giftCard3d, giftAssets } from "../../render/giftcard";
import { adjustGift, createGiftCard, getGiftCard, giftHistory, isExpired, listGiftCards, setGiftStatus, updateGiftCard, GIFT_DESIGNS, type GiftCard, type GiftDesign } from "../../orders/giftcards";
import { cleanRules, type GiftTile } from "../../stores/rules";
import { localInputToIso, isoToLocalInput } from "../../catalog/time";
import { actorLabel } from "../../catalog/stock-log";
import { waLink } from "../../orders/whatsapp";
import { t } from "../../i18n/index";
import { redirect } from "../context";
import { adminLayout, adminNotFound, csrfField, fmtDate, fstr, owner, type AdminCtx } from "./shared";

const toAgorot = (s: string) => (/^\d+(\.\d{1,2})?$/.test(s.trim()) ? Math.round(Number(s) * 100) : NaN);
const dateToIso = (d: string) => (/^\d{4}-\d\d-\d\d$/.test(d) ? localInputToIso(`${d}T23:59`) : null);
const pickDesign = (d: string): GiftDesign => ((GIFT_DESIGNS as readonly string[]).includes(d) ? (d as GiftDesign) : "brand");

function statusPill(c: GiftCard, l: "ar" | "en") {
  if (c.status === "pending") return html`<span class="a-pill a-pill-warn">${ta(l, "a.g.pending")}</span>`;
  if (c.status === "disabled") return html`<span class="a-pill">${ta(l, "a.g.off")}</span>`;
  if (isExpired(c)) return html`<span class="a-pill">${ta(l, "a.g.expired")}</span>`;
  if (c.balance === 0) return html`<span class="a-pill">${ta(l, "a.g.used")}</span>`;
  return html`<span class="a-pill a-pill-ok">${ta(l, "a.g.active")}</span>`;
}

const designPicker = (l: "ar" | "en", cur: GiftDesign) => html`<fieldset class="a-opts"><legend>${ta(l, "a.g.design")}</legend><div class="g-picks">${GIFT_DESIGNS.map((d) => html`<label class="g-pick"><input type="radio" name="design" value="${d}" ${d === cur ? raw("checked") : ""}><span class="gift-swatch" data-design="${d}" aria-hidden="true"></span>${t(l, `gift.d_${d}` as any)}</label>`)}</div></fieldset>`;

// ---- gift card "products": tiles in the shop list that open the buy page with a design and amount picked ----
const shelfOf = (ctx: AdminCtx): GiftTile[] => ctx.store.settings.giftShelf ?? [];
const saveShelf = (ctx: AdminCtx, shelf: GiftTile[]) =>
  ctx.db.query("UPDATE stores SET settings_json = json_set(COALESCE(settings_json, '{}'), '$.giftShelf', json(?)) WHERE id = ?").run(JSON.stringify(cleanRules({ giftShelf: shelf }).giftShelf ?? []), ctx.store.id);
const newTileId = () => Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, "") || "t" + Date.now().toString(36);

function tileFields(ctx: AdminCtx, x?: GiftTile) {
  const l = ctx.locale;
  return html`<div class="a-grid3">
      <label class="a-field"><span>${ta(l, "a.g.tile_name_ar")}</span><input name="nameAr" maxlength="40" dir="rtl" value="${x?.nameAr ?? ""}" placeholder="بطاقة هدية العيد"></label>
      <label class="a-field"><span>${ta(l, "a.g.tile_name_en")}</span><input name="nameEn" maxlength="40" dir="ltr" value="${x?.nameEn ?? ""}" placeholder="Eid gift card"></label>
      <label class="a-field"><span>${ta(l, "a.g.amount")}</span><span class="a-money"><b>₪</b><input name="amount" inputmode="decimal" dir="ltr" value="${x?.amount ? x.amount / 100 : ""}"></span><small class="a-muted">${ta(l, "a.g.tile_amount_help")}</small></label>
    </div>
    ${designPicker(l, x?.design ?? "brand")}`;
}

function shelfSection(ctx: AdminCtx) {
  const l = ctx.locale, s = ctx.store.settings;
  const shelf = shelfOf(ctx);
  return html`<section class="a-card" id="in-shop"><h2>${ta(l, "a.g.shelf")}</h2>
    <p class="a-muted">${ta(l, "a.g.shelf_help")}</p>
    ${!s.giftCardsOn && shelf.length ? html`<p class="a-muted">${ta(l, "a.g.shelf_off")}</p>` : ""}
    ${shelf.length ? html`<ul class="g-shelf">${shelf.map((x) => html`<li class="g-shelf-item">
      <span class="gift-swatch" data-design="${x.design}" aria-hidden="true"></span>
      <span class="g-shelf-text"><strong dir="auto">${(l === "en" ? x.nameEn || x.nameAr : x.nameAr || x.nameEn) || t(l, "gift.card")}</strong>
        <small class="a-muted">${x.amount ? formatMoney(x.amount, l) : ta(l, "a.g.tile_any")}</small></span>
      ${x.on ? html`<span class="a-pill a-pill-ok">${ta(l, "a.g.tile_shown")}</span>` : html`<span class="a-pill">${ta(l, "a.g.tile_hidden")}</span>`}
      <form method="post" action="/admin/gift-cards/shelf/${x.id}" class="g-shelf-actions">${csrfField(ctx)}
        <button class="a-btn a-sm ${x.on ? "a-ghost" : ""}" name="action" value="${x.on ? "hide" : "show"}">${ta(l, x.on ? "a.g.tile_hide" : "a.g.tile_show")}</button>
        <button class="a-btn a-sm a-ghost" name="action" value="delete">${ta(l, "a.g.tile_delete")}</button>
      </form>
      <details class="g-shelf-edit"><summary>${ta(l, "a.g.tile_edit")}</summary>
        <form method="post" action="/admin/gift-cards/shelf/${x.id}" class="a-form">${csrfField(ctx)}<input type="hidden" name="action" value="save">${tileFields(ctx, x)}
          <div class="a-actions"><button class="a-btn" type="submit">${ta(l, "a.save")}</button></div></form>
      </details></li>`)}</ul>` : ""}
    ${shelf.length < 12 ? html`<details ${shelf.length ? "" : raw("open")}><summary class="a-btn a-ghost">${ta(l, "a.g.tile_add")}</summary>
      <form method="post" action="/admin/gift-cards/shelf" class="a-form">${csrfField(ctx)}${tileFields(ctx)}
        <div class="a-actions"><button class="a-btn" type="submit">${ta(l, "a.g.tile_add_btn")}</button></div></form></details>` : ""}
  </section>`;
}

function readTile(ctx: AdminCtx, id: string, on: boolean): GiftTile | null {
  const f = ctx.form;
  const rawAmount = fstr(f, "amount", 12).trim();
  const amount = rawAmount ? toAgorot(rawAmount) : 0;
  if (!Number.isFinite(amount) || (amount !== 0 && (amount < 100 || amount > 10_000_000))) return null;
  return { id, nameAr: fstr(f, "nameAr", 40).trim(), nameEn: fstr(f, "nameEn", 40).trim(), design: pickDesign(fstr(f, "design", 12)), amount, on };
}

export const giftShelfAdd = owner((ctx) => {
  const shelf = shelfOf(ctx);
  const tile = readTile(ctx, newTileId(), true);
  if (!tile || shelf.length >= 12) return listView(ctx, { error: ta(ctx.locale, "a.g.bad_amount"), status: 400 });
  saveShelf(ctx, [...shelf, tile]);
  return redirect("/admin/gift-cards?ok=saved#in-shop");
});

export const giftShelfChange = owner((ctx) => {
  const shelf = shelfOf(ctx);
  const id = String(ctx.params.id ?? "");
  const cur = shelf.find((x) => x.id === id);
  if (!cur) return adminNotFound(ctx);
  const action = fstr(ctx.form, "action", 10);
  let next = shelf;
  if (action === "delete") next = shelf.filter((x) => x.id !== id);
  else if (action === "hide" || action === "show") next = shelf.map((x) => (x.id === id ? { ...x, on: action === "show" } : x));
  else if (action === "save") {
    const tile = readTile(ctx, id, cur.on);
    if (!tile) return listView(ctx, { error: ta(ctx.locale, "a.g.bad_amount"), status: 400 });
    next = shelf.map((x) => (x.id === id ? tile : x));
  }
  saveShelf(ctx, next);
  return redirect("/admin/gift-cards?ok=saved#in-shop");
});

function listView(ctx: AdminCtx, state: { error?: string; status?: number } = {}): Response {
  const l = ctx.locale, s = ctx.store.settings;
  const cards = listGiftCards(ctx.db, ctx.store.id);
  const months = s.giftMonths ?? 12;
  const def = new Date(); def.setMonth(def.getMonth() + months);
  const body = html`${giftAssets()}
  <p class="a-lead">${ta(l, "a.g.lead")}</p>
  ${s.giftCardsOn ? html`<p><a class="a-btn a-ghost" href="/gift-cards" target="_blank" rel="noopener">${ta(l, "a.g.see_page")}</a></p>` : html`<p class="a-card a-muted">${ta(l, "a.g.off_note")}</p>`}
  <div class="a-card a-table-card">${cards.length ? html`<table class="a-table"><thead><tr><th>${ta(l, "a.g.code")}</th><th>${ta(l, "a.g.for")}</th><th class="a-num">${ta(l, "a.g.balance")}</th><th>${ta(l, "a.g.status")}</th><th>${ta(l, "a.g.made")}</th></tr></thead>
    <tbody>${cards.map((c) => html`<tr><td><a href="/admin/gift-cards/${c.id}" dir="ltr">${c.code}</a></td><td dir="auto">${c.toName || "—"}${c.buyerName ? html`<br><small class="a-muted">${ta(l, "a.g.bought_by", { name: c.buyerName })}</small>` : ""}</td>
      <td class="a-num">${formatMoney(c.balance, l)} <small class="a-muted">/ ${formatMoney(c.initial, l)}</small></td><td>${statusPill(c, l)}${c.status === "pending" ? html`<form method="post" action="/admin/gift-cards/${c.id}/status" class="g-paid-form">${csrfField(ctx)}<input type="hidden" name="back" value="list"><button class="a-btn a-sm" name="status" value="active">${ta(l, "a.g.mark_paid")}</button></form>` : ""}</td><td>${fmtDate(c.createdAt, l)}</td></tr>`)}</tbody></table>`
    : html`<p class="a-muted r-empty">${ta(l, "a.g.none")}</p>`}</div>
  <details class="a-card" ${cards.length ? "" : raw("open")}><summary><h2 class="a-inline">${ta(l, "a.g.new")}</h2></summary>
    <form method="post" action="/admin/gift-cards" class="a-form">${csrfField(ctx)}
      <div class="a-grid3">
        <label class="a-field"><span>${ta(l, "a.g.amount")}</span><span class="a-money"><b>₪</b><input name="amount" inputmode="decimal" dir="ltr" required></span></label>
        <label class="a-field"><span>${ta(l, "a.g.to")}</span><input name="to_name" maxlength="40"></label>
        <label class="a-field"><span>${ta(l, "a.g.from")}</span><input name="from_name" maxlength="40" value="${ctx.store.name}"></label>
      </div>
      <label class="a-field"><span>${ta(l, "a.g.message")}</span><input name="message" maxlength="200"></label>
      ${designPicker(l, "brand")}
      <label class="a-field a-narrow"><span>${ta(l, "a.g.expires")}</span><input type="date" name="expires" value="${months ? isoToLocalInput(def.toISOString()).slice(0, 10) : ""}"></label>
      <div class="a-actions"><button class="a-btn" type="submit">${ta(l, "a.g.create")}</button></div>
    </form></details>
  ${shelfSection(ctx)}
  <section class="a-card"><h2>${ta(l, "a.g.settings")}</h2>
    <form method="post" action="/admin/gift-cards/settings" class="a-form">${csrfField(ctx)}
      <label class="a-check"><input type="checkbox" name="giftCardsOn" value="1" ${s.giftCardsOn ? raw("checked") : ""}> ${ta(l, "a.g.on")}</label>
      <label class="a-field"><span>${ta(l, "a.g.amounts")}</span><input name="giftAmounts" dir="ltr" value="${(s.giftAmounts ?? [10000, 20000, 50000]).map((a) => a / 100).join(", ")}"><small class="a-muted">${ta(l, "a.g.amounts_help")}</small></label>
      <div class="a-grid3">
        <label class="a-field"><span>${ta(l, "a.g.custom_min")}</span><span class="a-money"><b>₪</b><input name="giftCustomMin" inputmode="decimal" dir="ltr" value="${s.giftCustomMin ? s.giftCustomMin / 100 : ""}"></span></label>
        <label class="a-field"><span>${ta(l, "a.g.custom_max")}</span><span class="a-money"><b>₪</b><input name="giftCustomMax" inputmode="decimal" dir="ltr" value="${s.giftCustomMax ? s.giftCustomMax / 100 : ""}"></span></label>
        <label class="a-field"><span>${ta(l, "a.g.months")}</span><input name="giftMonths" inputmode="numeric" dir="ltr" value="${s.giftMonths ?? 12}"></label>
      </div>
      <label class="a-check"><input type="checkbox" name="giftHideMenu" value="1" ${s.giftHideMenu ? raw("checked") : ""}> ${ta(l, "a.g.hide_menu")}</label>
      <small class="a-muted">${ta(l, "a.g.settings_help")}</small>
      <div class="a-actions"><button class="a-btn a-ghost" type="submit">${ta(l, "a.save")}</button></div>
    </form></section>`;
  return adminLayout(ctx, { title: ta(l, "a.nav.gift_cards"), body, active: "/admin/gift-cards", status: state.status, error: state.error, flash: ctx.url.searchParams.get("ok") ? ta(l, "a.saved") : null });
}

export const giftList = owner((ctx) => listView(ctx));

export const giftCreate = owner((ctx) => {
  const f = ctx.form;
  const amount = toAgorot(fstr(f, "amount", 12));
  if (!Number.isFinite(amount) || amount < 100 || amount > 10_000_000) return listView(ctx, { error: ta(ctx.locale, "a.g.bad_amount"), status: 400 });
  createGiftCard(ctx.db, ctx.store.id, { amount, design: pickDesign(fstr(f, "design", 12)), toName: fstr(f, "to_name", 40), fromName: fstr(f, "from_name", 40), message: fstr(f, "message", 200),
    status: "active", paidVia: "owner", expiresAt: dateToIso(fstr(f, "expires", 10)), actor: actorLabel(ctx.session) });
  return redirect("/admin/gift-cards?ok=saved");
});

export const giftSettings = owner((ctx) => {
  const f = ctx.form;
  const on = (f?.getAll("giftCardsOn") ?? []).includes("1");
  const amounts = fstr(f, "giftAmounts", 200).split(/[,\s،]+/).filter(Boolean).map(toAgorot);
  const min = fstr(f, "giftCustomMin", 12), max = fstr(f, "giftCustomMax", 12);
  const clean = cleanRules({ giftCardsOn: on, giftAmounts: amounts, giftCustomMin: min ? toAgorot(min) : undefined, giftCustomMax: max ? toAgorot(max) : undefined, giftMonths: Number(fstr(f, "giftMonths", 3) || 0) });
  if (!clean.giftAmounts?.length || amounts.some((a) => !Number.isFinite(a)) || (clean.giftCustomMin && clean.giftCustomMax && clean.giftCustomMin > clean.giftCustomMax)) return listView(ctx, { error: ta(ctx.locale, "a.g.bad_settings"), status: 400 });
  const keep: Record<string, unknown> = { giftHideMenu: (f?.getAll("giftHideMenu") ?? []).includes("1"), giftCardsOn: clean.giftCardsOn, giftAmounts: clean.giftAmounts, giftMonths: clean.giftMonths ?? 0, giftCustomMin: clean.giftCustomMin ?? null, giftCustomMax: clean.giftCustomMax ?? null };
  ctx.db.query("UPDATE stores SET settings_json = json_patch(COALESCE(settings_json, '{}'), ?) WHERE id = ?").run(JSON.stringify(keep), ctx.store.id);
  return redirect("/admin/gift-cards?ok=saved");
});

function cardView(ctx: AdminCtx, c: GiftCard, state: { error?: string; status?: number } = {}): Response {
  const l = ctx.locale;
  const hist = giftHistory(ctx.db, ctx.store.id, c.id);
  const link = `${ctx.origin}/gift/${c.viewToken}`;
  const body = html`
  <div class="g-admin-top">
    <div class="g-admin-card">${giftCard3d(ctx.store, l, { design: c.design, amount: c.initial, toName: c.toName, fromName: c.fromName, message: c.message, code: c.code }, { flip: true })}</div>
    <div>
      <p class="g-admin-code" dir="ltr">${c.code}</p>
      <p>${statusPill(c, l)} ${ta(l, "a.g.left", { amount: formatMoney(c.balance, l), initial: formatMoney(c.initial, l) })}</p>
      ${c.buyerName ? html`<p class="a-muted">${ta(l, "a.g.bought_by", { name: c.buyerName })} · <bdi dir="ltr">+${c.buyerPhone}</bdi> · ${ta(l, c.paidVia === "card" ? "a.g.via_card" : "a.g.via_shop")}</p>` : ""}
      ${c.expiresAt ? html`<p class="a-muted">${ta(l, "a.g.expires_on", { date: new Date(c.expiresAt).toLocaleDateString(l === "ar" ? "ar-PS" : "en-GB", { timeZone: "Asia/Hebron", day: "numeric", month: "long", year: "numeric" }) })}</p>` : ""}
      <div class="a-actions">
        <form method="post" action="/admin/gift-cards/${c.id}/status">${csrfField(ctx)}${c.status === "active"
          ? html`<button class="a-btn a-ghost" name="status" value="disabled">${ta(l, "a.g.turn_off")}</button>`
          : html`<button class="a-btn" name="status" value="active">${ta(l, c.status === "pending" ? "a.g.activate_paid" : "a.g.turn_on")}</button>`}</form>
        <a class="a-btn a-ghost" href="${waLink(c.buyerPhone || "", t(l, "gift.share_text", { shop: ctx.store.name, url: link }))}" target="_blank" rel="noopener">${ta(l, "a.g.send_wa")}</a>
      </div>
    </div>
  </div>
  <section class="a-card"><h2>${ta(l, "a.g.edit")}</h2>
    <form method="post" action="/admin/gift-cards/${c.id}" class="a-form">${csrfField(ctx)}
      <div class="a-grid3">
        <label class="a-field"><span>${ta(l, "a.g.to")}</span><input name="to_name" maxlength="40" value="${c.toName}"></label>
        <label class="a-field"><span>${ta(l, "a.g.from")}</span><input name="from_name" maxlength="40" value="${c.fromName}"></label>
        <label class="a-field"><span>${ta(l, "a.g.expires")}</span><input type="date" name="expires" value="${c.expiresAt ? isoToLocalInput(c.expiresAt).slice(0, 10) : ""}"></label>
      </div>
      <label class="a-field"><span>${ta(l, "a.g.message")}</span><input name="message" maxlength="200" value="${c.message}"></label>
      ${designPicker(l, c.design)}
      <div class="a-actions"><button class="a-btn" type="submit">${ta(l, "a.save")}</button></div>
    </form></section>
  <section class="a-card"><h2>${ta(l, "a.g.adjust")}</h2>
    <form method="post" action="/admin/gift-cards/${c.id}/adjust" class="a-inline-form">${csrfField(ctx)}
      <label class="a-field a-narrow"><span>${ta(l, "a.g.delta")}</span><input name="delta" inputmode="decimal" dir="ltr" placeholder="+50 / -20" required></label>
      <label class="a-field"><span>${ta(l, "a.cr.note")}</span><input name="note" maxlength="200" required></label>
      <button class="a-btn a-ghost" type="submit">${ta(l, "a.save")}</button></form>
    <small class="a-muted">${ta(l, "a.g.adjust_help")}</small></section>
  <div class="a-card a-table-card"><table class="a-table"><thead><tr><th>${ta(l, "a.cr.when")}</th><th>${ta(l, "a.cr.what")}</th><th>${ta(l, "a.cr.order")}</th><th class="a-num">${ta(l, "a.cr.change")}</th></tr></thead>
    <tbody>${hist.map((h) => html`<tr><td>${fmtDate(h.createdAt, l)}</td><td>${ta(l, `a.g.k_${h.kind}` as any)}${h.note ? html` · <span dir="auto">${h.note}</span>` : ""}${h.actor ? html` <span class="a-muted">(${h.actor})</span>` : ""}</td>
      <td>${h.orderId ? html`<a href="/admin/orders/${h.orderId}">#${h.orderNumber}</a>` : "—"}</td><td class="a-num ${h.delta > 0 ? "cr-plus" : "cr-minus"}" dir="ltr">${h.delta > 0 ? "+" : "−"}${formatMoney(Math.abs(h.delta), l)}</td></tr>`)}</tbody></table></div>`;
  return adminLayout(ctx, { title: ta(l, "a.nav.gift_cards"), body, active: "/admin/gift-cards", status: state.status, error: state.error, flash: ctx.url.searchParams.get("ok") ? ta(l, "a.saved") : null });
}

const cardOf = (ctx: AdminCtx) => getGiftCard(ctx.db, ctx.store.id, Number(ctx.params.id));
export const giftDetail = owner((ctx) => { const c = cardOf(ctx); return c ? cardView(ctx, c) : adminNotFound(ctx); });
export const giftSave = owner((ctx) => {
  const c = cardOf(ctx); if (!c) return adminNotFound(ctx);
  const f = ctx.form;
  updateGiftCard(ctx.db, ctx.store.id, c.id, { toName: fstr(f, "to_name", 40), fromName: fstr(f, "from_name", 40), message: fstr(f, "message", 200), design: pickDesign(fstr(f, "design", 12)), expiresAt: dateToIso(fstr(f, "expires", 10)) });
  return redirect(`/admin/gift-cards/${c.id}?ok=saved`);
});
export const giftStatus = owner((ctx) => {
  const c = cardOf(ctx); if (!c) return adminNotFound(ctx);
  const s = fstr(ctx.form, "status", 10);
  if (s === "active" || s === "disabled") setGiftStatus(ctx.db, ctx.store.id, c.id, s);
  const back = fstr(ctx.form, "back", 12);
  return redirect(back === "dashboard" ? "/admin?ok=gift" : back === "list" ? "/admin/gift-cards?ok=saved" : `/admin/gift-cards/${c.id}?ok=saved`);
});
export const giftAdjust = owner((ctx) => {
  const c = cardOf(ctx); if (!c) return adminNotFound(ctx);
  const raw0 = fstr(ctx.form, "delta", 12).replace(/\s/g, "");
  const sign = raw0.startsWith("-") ? -1 : 1;
  const amt = toAgorot(raw0.replace(/^[+-]/, ""));
  const note = fstr(ctx.form, "note", 200);
  if (!note || !Number.isFinite(amt) || !adjustGift(ctx.db, ctx.store.id, c.id, sign * amt, note, actorLabel(ctx.session))) return cardView(ctx, c, { error: ta(ctx.locale, "a.g.bad_adjust"), status: 400 });
  return redirect(`/admin/gift-cards/${c.id}?ok=saved`);
});
