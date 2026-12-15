// Owner's visitor log: every shop page someone opened, with time, IP, country, device, browser, source and page.
import { html, raw } from "../../render/html";
import { ta, type AdminKey } from "../../i18n/admin";
import type { Locale } from "../../types";
import { getProductsByIds, productName } from "../../catalog/products";
import { visitLog, visitLogTotals, KEEP_DAYS, type LogFilter, type LogLine } from "../../reports/visit-log";
import { csvResponse } from "../../reports/csv";
import { owner, adminLayout, type AdminCtx } from "./shared";

const PAGE = 200;
const day = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

function filterOf(ctx: AdminCtx): LogFilter {
  const q = ctx.url.searchParams;
  return { from: day(q.get("from")), to: day(q.get("to")), ip: q.get("ip")?.trim().slice(0, 60) || undefined, visitor: q.get("visitor")?.replace(/[^0-9a-f]/g, "").slice(0, 6) || undefined };
}

const flag = (cc: string) => (/^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1a5 + c.charCodeAt(0))) : "");
function countryName(cc: string, l: Locale): string {
  if (!/^[A-Z]{2}$/.test(cc)) return ta(l, "a.vl.unknown");
  if (cc === "PS") return l === "ar" ? "فلسطين" : "Palestine";
  try { return new Intl.DisplayNames([l === "ar" ? "ar" : "en"], { type: "region" }).of(cc) ?? cc; } catch { return cc; }
}
const when = (iso: string, l: Locale, part: "date" | "time") => new Date(iso).toLocaleString(l === "ar" ? "ar-PS-u-nu-latn" : "en-GB",
  part === "date" ? { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Hebron" } : { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Asia/Hebron" });
const srcText = (s: string, l: Locale) => ta(l, `a.r.src_${s}` as AdminKey) || s;
const devText = (d: string, l: Locale) => ta(l, `a.r.dev_${d}` as AdminKey) || d;

function pageText(line: LogLine, names: Map<number, string>, l: Locale): string {
  if (line.productId) return names.get(line.productId) ?? `${ta(l, "a.vl.product")} #${line.productId}`;
  const path = line.path.split("?")[0];
  return ({ "/": ta(l, "a.vl.p_home"), "/store": ta(l, "a.vl.p_store"), "/sales": ta(l, "a.vl.p_sales"), "/about": ta(l, "a.vl.p_about"),
    "/contact": ta(l, "a.vl.p_contact"), "/cart": ta(l, "a.vl.p_cart"), "/checkout": ta(l, "a.vl.p_checkout") } as Record<string, string>)[path] ?? path;
}

function productNames(ctx: AdminCtx, lines: LogLine[]): Map<number, string> {
  const ids = [...new Set(lines.map((x) => x.productId).filter((x): x is number => !!x))];
  return new Map(getProductsByIds(ctx.db, ctx.store.id, ids).map((p) => [p.id, productName(p, ctx.locale)]));
}

export const visitorsPage = owner((ctx: AdminCtx) => {
  const l = ctx.locale;
  const f = filterOf(ctx);
  const page = Math.max(0, Number(ctx.url.searchParams.get("page")) || 0);
  const lines = visitLog(ctx.db, ctx.store.id, { ...f, limit: PAGE + 1, offset: page * PAGE });
  const t = visitLogTotals(ctx.db, ctx.store.id, f);
  const names = productNames(ctx, lines);
  const link = (extra: Record<string, string>) => { const q = new URLSearchParams(ctx.url.searchParams); q.delete("page"); for (const [k, v] of Object.entries(extra)) q.set(k, v); return `/admin/visitors?${q}`; };
  const next = new URLSearchParams(ctx.url.searchParams); next.set("page", String(page + 1));
  const csv = new URLSearchParams(ctx.url.searchParams); csv.delete("page");
  let lastDate = "";
  const body = html`
  <p class="a-lead">${ta(l, "a.vl.lead", { days: KEEP_DAYS })}</p>
  <form class="a-card sh-filters" method="get" action="/admin/visitors">
    <label class="a-field"><span>${ta(l, "a.sh.from")}</span><input type="date" name="from" value="${f.from ?? ""}"></label>
    <label class="a-field"><span>${ta(l, "a.sh.to")}</span><input type="date" name="to" value="${f.to ?? ""}"></label>
    <label class="a-field"><span>${ta(l, "a.vl.ip")}</span><input name="ip" dir="ltr" value="${f.ip ?? ""}"></label>
    ${f.visitor ? html`<input type="hidden" name="visitor" value="${f.visitor}">` : ""}
    <button class="a-btn" type="submit">${ta(l, "a.sh.filter")}</button>
    ${f.from || f.to || f.ip || f.visitor ? html`<a class="a-btn a-ghost" href="/admin/visitors">${ta(l, "a.vl.clear")}</a>` : ""}
    <a class="a-btn a-ghost" href="/admin/visitors.csv?${csv.toString()}">${ta(l, "a.vl.csv")}</a>
  </form>
  ${f.visitor ? html`<p class="a-card">${ta(l, "a.vl.one_visitor", { id: f.visitor })}</p>` : ""}
  <div class="vl-kpis">
    <div class="a-card"><strong>${t.views}</strong><span>${ta(l, "a.vl.k_views")}</span></div>
    <div class="a-card"><strong>${t.visitors}</strong><span>${ta(l, "a.vl.k_visitors")}</span></div>
    <div class="a-card"><strong>${t.ips}</strong><span>${ta(l, "a.vl.k_ips")}</span></div>
  </div>
  ${lines.length ? html`<section class="a-card"><div class="a-table-wrap"><table class="a-table vl-table"><thead><tr>
      <th>${ta(l, "a.vl.time")}</th><th>${ta(l, "a.vl.visitor")}</th><th>${ta(l, "a.vl.ip")}</th><th>${ta(l, "a.vl.country")}</th>
      <th>${ta(l, "a.vl.device")}</th><th>${ta(l, "a.vl.from")}</th><th>${ta(l, "a.vl.page")}</th><th>${ta(l, "a.vl.lang")}</th>
    </tr></thead><tbody>${lines.slice(0, PAGE).map((x) => {
      const d = when(x.at, l, "date");
      const head = d !== lastDate ? html`<tr class="vl-day"><th colspan="8">${d}</th></tr>` : "";
      lastDate = d;
      return html`${head}<tr>
        <td dir="ltr">${when(x.at, l, "time")}</td>
        <td><a class="vl-id" href="${link({ visitor: x.visitor })}" title="${ta(l, "a.vl.see_visitor")}">#${x.visitor}</a>${x.entry ? html` <span class="a-chip">${ta(l, "a.vl.arrived")}</span>` : ""}</td>
        <td dir="ltr"><a href="${link({ ip: x.ip })}">${x.ip}</a></td>
        <td>${flag(x.country)} ${countryName(x.country, l)}</td>
        <td title="${x.ua}">${devText(x.device, l)}<br><span class="a-muted a-small">${x.os} · ${x.browser}</span></td>
        <td>${x.entry ? html`${srcText(x.source, l)}${x.referrer ? html`<br><span class="a-muted a-small" dir="ltr">${x.referrer}</span>` : ""}` : html`<span class="a-muted">${ta(l, "a.vl.inside")}</span>`}</td>
        <td>${x.productId ? html`<a href="/admin/products/${x.productId}/edit">${pageText(x, names, l)}</a>` : pageText(x, names, l)}</td>
        <td dir="ltr">${x.lang || "—"}</td></tr>`;
    })}</tbody></table></div>
    ${lines.length > PAGE ? html`<p><a class="a-btn a-ghost" href="/admin/visitors?${next.toString()}">${ta(l, "a.sh.more")}</a></p>` : ""}</section>`
    : html`<p class="a-card a-muted">${ta(l, "a.vl.empty")}</p>`}
  <style>${raw(`.vl-kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:12px 0}.vl-kpis .a-card{display:flex;flex-direction:column;gap:2px}.vl-kpis strong{font-size:1.6rem}
    .vl-table td{vertical-align:top;white-space:nowrap}.vl-table td:nth-child(7){white-space:normal;min-width:160px}.vl-day th{background:var(--a-soft,#f3f1ee);text-align:start;font-weight:600}.vl-id{font-family:ui-monospace,monospace}
    @media (max-width:640px){.vl-kpis strong{font-size:1.2rem}}`)}</style>`;
  return adminLayout(ctx, { title: ta(l, "a.vl.title"), body, active: "/admin/reports" });
});

export const visitorsCsv = owner((ctx: AdminCtx) => {
  const l = ctx.locale;
  const f = filterOf(ctx);
  const lines = visitLog(ctx.db, ctx.store.id, { ...f, limit: 100_000 });
  const names = productNames(ctx, lines);
  return csvResponse(`visitors${f.from ? `-${f.from}` : ""}${f.to ? `-to-${f.to}` : ""}.csv`, [
    [ta(l, "a.x.date"), ta(l, "a.x.time"), ta(l, "a.vl.visitor"), ta(l, "a.vl.ip"), ta(l, "a.vl.country"), ta(l, "a.vl.device"), "OS", "Browser",
      ta(l, "a.vl.from"), "Referrer", ta(l, "a.vl.page"), ta(l, "a.vl.lang"), "User agent"],
    ...lines.map((x) => [new Date(x.at).toLocaleDateString("en-CA", { timeZone: "Asia/Hebron" }), new Date(x.at).toLocaleTimeString("en-GB", { timeZone: "Asia/Hebron" }),
      x.visitor, x.ip, x.country ? `${countryName(x.country, l)} (${x.country})` : "", devText(x.device, l), x.os, x.browser,
      x.entry ? srcText(x.source, l) : ta(l, "a.vl.inside"), x.referrer, pageText(x, names, l), x.lang, x.ua]),
  ]);
});
