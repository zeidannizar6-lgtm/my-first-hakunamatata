import { normalizePhone } from "../../orders/whatsapp";
import { isStaff } from "../../auth/guards";
// In-store sale: pick pieces at the counter; stock comes off and the sale is recorded as a paid, delivered order.
import { html, raw } from "../../render/html";
import { ta } from "../../i18n/admin";
import { colorLabel } from "../../catalog/colors";
import { listProducts, productName } from "../../catalog/products";
import { recordStoreSale } from "../../orders/checkout";
import { actorLabel } from "../../catalog/stock-log";
import { money } from "../../reports/format";
import { redirect } from "../context";
import { allowed, adminLayout, csrfField, fstr, type AdminCtx } from "./shared";

function sellView(ctx: AdminCtx, state: { error?: string; qty?: Map<number, number>; status?: number } = {}): Response {
  const l = ctx.locale;
  const products = listProducts(ctx.db, ctx.store.id, {}).filter((p) => p.variants.some((v) => v.stock > 0));
  const ok = ctx.url.searchParams.get("ok");
  const body = html`
  <p class="a-lead">${ta(l, "a.sell.lead")}</p>
  <form method="post" action="/admin/sell" class="a-form sell" data-sell>
    ${csrfField(ctx)}
    <label class="a-field sell-search"><span>${ta(l, "a.sell.search")}</span><input type="search" data-sell-search autocomplete="off"></label>
    <div class="sell-list">${products.map((p) => html`<section class="a-card sell-item" data-name="${(p.nameAr + " " + p.nameEn).toLowerCase()}">
      <div class="sell-head">${p.images[0] ? html`<img src="/uploads/${p.images[0].pathBase}-400.webp" alt="" width="48" height="60" loading="lazy">` : ""}<strong>${productName(p, l)}</strong></div>
      <div class="sell-rows">${p.variants.filter((v) => v.stock > 0).map((v) => html`<label class="sell-row">
        <span>${[v.size, colorLabel(v.color, l)].filter(Boolean).join(" / ") || "—"} <small class="a-muted">${v.stock} ${ta(l, "a.sell.left")}</small></span>
        <span class="a-muted" dir="ltr">${money(p.price)}</span>
        <input type="number" name="q_${v.id}" min="0" max="${v.stock}" value="${state.qty?.get(v.id) ?? 0}" inputmode="numeric" data-price="${p.price}" aria-label="${productName(p, l)} ${v.size} ${v.color}">
      </label>`)}</div>
    </section>`)}</div>
    <div class="a-card sell-total a-sticky">
      <label class="a-field"><span>${ta(l, "a.sell.discount")}</span><input name="discount" inputmode="decimal" dir="ltr" placeholder="0" data-sell-discount></label>
      <label class="a-field"><span>${ta(l, "a.sell.note")}</span><input name="note" maxlength="300"></label>
      ${ctx.store.settings.creditsOn ? html`<label class="a-field"><span>${ta(l, "a.sell.phone")}</span><input name="phone" type="tel" inputmode="tel" dir="ltr" maxlength="30" placeholder="059…"><small class="a-muted">${ta(l, "a.sell.phone_help")}</small></label>` : ""}
      <p class="sell-sum">${ta(l, "a.sell.total")}: <strong dir="ltr" data-sell-sum>₪0</strong></p>
      <button class="a-btn" type="submit">${ta(l, "a.sell.done")}</button>
    </div>
  </form>`;
  return adminLayout(ctx, { title: ta(l, "a.nav.sell"), body, active: "/admin/sell", status: state.status, error: state.error,
    flash: ok ? ta(l, "a.sell.ok", { n: ok }) : null });
}

export const sellPage = allowed("sell", (ctx) => sellView(ctx));

export const sellSubmit = allowed("sell", (ctx) => {
  const l = ctx.locale;
  const qty = new Map<number, number>();
  for (const [k, v] of ctx.form?.entries() ?? []) {
    if (typeof v !== "string") continue;
    let m = /^q_(\d+)$/.exec(k);
    if (m) { const n = parseInt(v, 10); if (n > 0) qty.set(Number(m[1]), (qty.get(Number(m[1])) ?? 0) + n); continue; }
    if (k === "item" && (m = /^(\d+):(\d+)$/.exec(v))) qty.set(Number(m[1]), (qty.get(Number(m[1])) ?? 0) + Number(m[2]));
  }
  if (!qty.size) return sellView(ctx, { error: ta(l, "a.sell.none"), status: 400 });
  const phoneRaw = fstr(ctx.form, "phone", 30);
  if (phoneRaw && !normalizePhone(phoneRaw)) return sellView(ctx, { error: ta(l, "a.sell.bad_phone"), qty, status: 400 });
  const discount = Math.round((Number(fstr(ctx.form, "discount", 20).replace(/[^\d.]/g, "")) || 0) * 100);
  if (discount && isStaff(ctx.session)) {
    const subtotal = [...qty].reduce((s, [vid, q]) => s + q * ((ctx.db.query("SELECT p.price FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id = ? AND p.store_id = ?").get(vid, ctx.store.id) as any)?.price ?? 0), 0);
    if (discount > subtotal * 0.1) return sellView(ctx, { error: ta(l, "a.sell.staff_discount"), qty, status: 400 });
  }
  const r = recordStoreSale(ctx.db, ctx.store.id, { items: [...qty].map(([variantId, q]) => ({ variantId, qty: q })), discount, note: fstr(ctx.form, "note", 300), seller: actorLabel(ctx.session), phone: fstr(ctx.form, "phone", 30) });
  if (!r.ok) {
    if (r.error === "out_of_stock") {
      const row = ctx.db.query("SELECT p.name_ar, p.name_en FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id = ?").get(r.variantId!) as any;
      return sellView(ctx, { error: ta(l, "a.sell.out", { name: (l === "en" && row?.name_en) || row?.name_ar || "", n: r.left ?? 0 }), qty, status: 400 });
    }
    return sellView(ctx, { error: ta(l, "a.sell.none"), qty, status: 400 });
  }
  return redirect(`/admin/sell?ok=${r.order.number}`);
});
void raw;
