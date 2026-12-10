// Owner's view of every stock change: who, when, what, why.
import { html, raw, type SafeHtml } from "../../render/html";
import { ta } from "../../i18n/admin";
import type { Locale } from "../../types";
import { colorLabel } from "../../catalog/colors";
import { listProducts, productName } from "../../catalog/products";
import { stockHistory, historyPeople, type StockEntry } from "../../catalog/stock-log";
import { owner, adminLayout, fmtDate, type AdminCtx } from "./shared";

const PAGE = 100;

/** Reasons are stored in English; show them in the panel's language. */
export function reasonText(r: string, l: Locale): string {
  if (l !== "ar") return r;
  let m: RegExpMatchArray | null;
  if ((m = r.match(/^Order #(\d+) cancelled$/))) return `إلغاء الطلب #${m[1]}`;
  if ((m = r.match(/^Order #(\d+)$/))) return `طلب #${m[1]}`;
  if ((m = r.match(/^In-store sale #(\d+)$/))) return `بيع في المحل #${m[1]}`;
  if ((m = r.match(/^Copied from (.+)$/))) return `نسخ من ${m[1]}`;
  return ({ "Stock page": "صفحة المخزون", "New product": "قطعة جديدة", "Product edited": "تعديل القطعة", "Product deleted": "حذف القطعة",
    "Product duplicated": "نسخ القطعة", "Size removed": "حذف مقاس", "AI change": "تغيير من مساعد الذكاء الاصطناعي", "Online order": "طلب من المتجر",
    "Imported from the stores folder": "استيراد من مجلد المتاجر", "Demo products": "قطع تجريبية", "Sample orders removed": "حذف الطلبات التجريبية" } as Record<string, string>)[r] ?? r;
}
export function actorText(a: string, l: Locale): string {
  if (l !== "ar") return a;
  if (a.startsWith("Shopper: ")) return `زبون: ${a.slice(9)}`;
  return ({ Shoppers: "الزبائن", "AI assistant": "مساعد الذكاء الاصطناعي", System: "النظام", "Store setup": "إعداد المتجر", "Sample data": "بيانات تجريبية" } as Record<string, string>)[a]
    ?? a.replace(/^Platform operator/, "مدير المنصة");
}

export function historyRows(entries: StockEntry[], l: Locale, withProduct = true): SafeHtml {
  return html`<div class="a-table-wrap"><table class="a-table sh-table"><thead><tr>
    <th>${ta(l, "a.sh.when")}</th>${withProduct ? html`<th>${ta(l, "a.sh.product")}</th>` : ""}<th>${ta(l, "a.sh.size")}</th><th>${ta(l, "a.sh.change")}</th><th>${ta(l, "a.sh.who")}</th><th>${ta(l, "a.sh.why")}</th>
  </tr></thead><tbody>${entries.map((e) => {
    const d = e.after - e.before;
    return html`<tr>
      <td>${fmtDate(e.createdAt, l)}</td>
      ${withProduct ? html`<td>${e.productId ? html`<a href="/admin/products/${e.productId}/edit">${l === "en" && e.productNameEn ? e.productNameEn : e.productName}</a>` : (l === "en" && e.productNameEn ? e.productNameEn : e.productName)}</td>` : ""}
      <td>${[e.size, colorLabel(e.color, l)].filter(Boolean).join(" / ") || "—"}</td>
      <td dir="ltr" class="sh-change"><span class="${d > 0 ? "sh-up" : "sh-down"}">${d > 0 ? "+" : "−"}${Math.abs(d)}</span> <span class="a-muted">${e.before} → ${e.after}</span></td>
      <td>${actorText(e.actor, l)}</td>
      <td>${reasonText(e.reason, l)}</td></tr>`;
  })}</tbody></table></div>`;
}

export const stockHistoryPage = owner((ctx: AdminCtx) => {
  const l = ctx.locale;
  const q = ctx.url.searchParams;
  const day = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(q.get(k) ?? "") ? q.get(k)! : undefined);
  const f = { who: q.get("who") || undefined, productId: Number(q.get("product")) || undefined, from: day("from"), to: day("to") };
  const page = Math.max(0, Number(q.get("page")) || 0);
  const entries = stockHistory(ctx.db, ctx.store.id, { ...f, limit: PAGE + 1, offset: page * PAGE });
  const people = historyPeople(ctx.db, ctx.store.id);
  const products = listProducts(ctx.db, ctx.store.id, {});
  const next = new URLSearchParams(q); next.set("page", String(page + 1));
  const body = html`
  <p class="a-lead">${ta(l, "a.sh.lead")}</p>
  <form class="a-card sh-filters" method="get" action="/admin/stock/history">
    <label class="a-field"><span>${ta(l, "a.sh.who")}</span><select name="who"><option value="">${ta(l, "a.sh.everyone")}</option>${people.map((p) => html`<option value="${p}" ${p === f.who ? raw("selected") : ""}>${actorText(p, l)}</option>`)}</select></label>
    <label class="a-field"><span>${ta(l, "a.sh.product")}</span><select name="product"><option value="">${ta(l, "a.sh.all_products")}</option>${products.map((p) => html`<option value="${p.id}" ${p.id === f.productId ? raw("selected") : ""}>${productName(p, l)}</option>`)}</select></label>
    <label class="a-field"><span>${ta(l, "a.sh.from")}</span><input type="date" name="from" value="${f.from ?? ""}"></label>
    <label class="a-field"><span>${ta(l, "a.sh.to")}</span><input type="date" name="to" value="${f.to ?? ""}"></label>
    <button class="a-btn" type="submit">${ta(l, "a.sh.filter")}</button>
  </form>
  ${entries.length ? html`<section class="a-card">${historyRows(entries.slice(0, PAGE), l)}
    ${entries.length > PAGE ? html`<p><a class="a-btn a-ghost" href="/admin/stock/history?${next.toString()}">${ta(l, "a.sh.more")}</a></p>` : ""}</section>`
    : html`<p class="a-card a-muted">${ta(l, "a.sh.empty")}</p>`}`;
  return adminLayout(ctx, { title: ta(l, "a.sh.title"), body, active: "/admin/stock" });
});
