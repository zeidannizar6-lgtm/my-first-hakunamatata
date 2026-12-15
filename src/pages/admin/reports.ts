import { creditsActive, creditCustomers } from "../../orders/credits";
// Reports for the shop owner: sales, products, customers and visitors for any period,
// compared with the period before. Charts are plain HTML so they read well in both languages;
// every chart's numbers are also on the page as text or a table.
import { html, raw, type SafeHtml } from "../../render/html";
import { ta, type AdminKey } from "../../i18n/admin";
import { imageUrl } from "../../catalog/images";
import type { Locale } from "../../types";
import type { OrderStatus } from "../../orders/checkout";
import { ORDER_STATUSES } from "../../orders/checkout";
import { change, localToday, resolvePeriod, type Period } from "../../reports/range";
import { busyHours, byCategory, byCode, byColor, byProduct, bySize, byStatus, byZone, customerList, restockWaiting, salesSeries, salesTotals, type Totals } from "../../reports/sales";
import { visitBreakdown, visitTotals } from "../../reports/visits";
import { csvResponse } from "../../reports/csv";
import { day, displayPhone, money, moneyShort, num, rangeLabel, shekels, weekdayNames } from "../../reports/format";
import { LOCAL_OFFSET } from "../../reports/range";
import { adminLayout, owner } from "./shared";
import type { Ctx } from "../context";

const PRESET_KEYS: [string, AdminKey][] = [
  ["today", "a.r.p_today"], ["7d", "a.r.p_7d"], ["30d", "a.r.p_30d"], ["this_month", "a.r.p_this_month"],
  ["last_month", "a.r.p_last_month"], ["90d", "a.r.p_90d"], ["this_year", "a.r.p_this_year"],
];

function periodOf(ctx: Ctx): Period {
  const q = ctx.url.searchParams;
  return resolvePeriod({ preset: q.get("preset"), from: q.get("from"), to: q.get("to") });
}
const periodQuery = (p: Period) => p.preset === "custom" ? `preset=custom&from=${p.range.from}&to=${p.range.to}` : `preset=${p.preset}`;

// ---------- small pieces ----------
type Delta = { cur: number; prev: number; upIsGood?: boolean };

function kpi(l: Locale, label: string, value: string, d: Delta | null, note = ""): SafeHtml {
  let delta: SafeHtml | string = "";
  if (d) {
    const c = change(d.cur, d.prev);
    if (c === "new") delta = html`<p class="r-delta">${ta(l, "a.r.new_since")}</p>`;
    else if (c === 0) delta = html`<p class="r-delta">${ta(l, "a.r.same")}</p>`;
    else if (c !== null) {
      const good = (c > 0) === (d.upIsGood ?? true);
      delta = html`<p class="r-delta ${good ? "good" : "bad"}"><span aria-hidden="true">${c > 0 ? "▲" : "▼"}</span> ${ta(l, c > 0 ? "a.r.up" : "a.r.down", { pct: Math.abs(c) })}</p>`;
    }
  }
  return html`<div class="r-kpi"><p class="r-kpi-label">${label}</p><p class="r-kpi-value">${value}</p>${delta}${note ? html`<p class="r-kpi-note">${note}</p>` : ""}</div>`;
}

/** Rounds up to a tidy axis maximum: 1, 2, 2.5, 5 × 10ⁿ. */
function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v)!;
}

type Col = { key: string; label: string; value: number; tip: string };

/** Single-series columns (sales or visits over time), with a table of the same numbers. */
function columns(l: Locale, cols: Col[], fmt: (v: number) => string, short: (v: number) => string, caption: string, headers: [string, string]): SafeHtml {
  const max = Math.max(0, ...cols.map((c) => c.value));
  const top = niceMax(max);
  const peak = max > 0 ? cols.findIndex((c) => c.value === max) : -1;
  const every = Math.ceil(cols.length / 7);
  return html`<div class="r-cols" style="--n:${cols.length}">
    <div class="r-cols-axis" aria-hidden="true">${[1, 0.5, 0].map((f) => html`<span style="--y:${f}">${short(top * f)}</span>`)}</div>
    <div class="r-cols-plot" data-roving role="group" aria-label="${caption}">
      ${cols.map((c, i) => html`<div class="r-col${c.value ? "" : " zero"}" style="--h:${((c.value / top) * 100).toFixed(2)}%" data-tip="${c.tip}" tabindex="${i === cols.length - 1 ? "0" : "-1"}" aria-label="${c.tip}">
        <span class="r-col-bar"></span>${i === peak ? html`<b class="r-col-peak" aria-hidden="true">${short(c.value)}</b>` : ""}</div>`)}
    </div>
    <div class="r-cols-x" aria-hidden="true">${cols.map((c, i) => {
      const last = cols.length - 1;
      const show = i % every === 0 ? (i === 0 || last - i >= every / 2 || i === last) : i === last && last % every >= every / 2;
      return html`<span class="${show && i % (2 * every) !== 0 ? "minor" : ""}">${show ? c.label : ""}</span>`;
    })}</div>
  </div>
  <details class="r-table"><summary>${ta(l, "a.r.as_table")}</summary>
    <table class="a-table"><thead><tr><th>${headers[0]}</th><th class="a-num">${headers[1]}</th></tr></thead>
    <tbody>${cols.map((c) => html`<tr><td>${c.label}</td><td class="a-num">${fmt(c.value)}</td></tr>`)}</tbody></table>
  </details>`;
}

type Bar = { name: string; value: number; shown: string; tip: string; swatch?: string; image?: string | null };

/** Ranked horizontal bars: name, bar, value. Values are text, so the list is its own table. */
function bars(l: Locale, rows: Bar[], empty: string, stack = false): SafeHtml {
  if (!rows.length) return html`<p class="a-muted r-empty">${empty}</p>`;
  const max = Math.max(...rows.map((r) => r.value), 1);
  return html`<ol class="r-bars${stack ? " r-bars-stack" : ""}">${rows.map((r) => html`<li data-tip="${r.tip}">
    <span class="r-bar-name">${r.image !== undefined ? html`<span class="r-thumb">${r.image ? html`<img src="${imageUrl(r.image, 400)}" alt="" loading="lazy">` : ""}</span>` : ""}${r.swatch ? html`<i class="r-swatch" style="background:${r.swatch}" aria-hidden="true"></i>` : ""}<span>${r.name}</span></span>
    <span class="r-bar-track" aria-hidden="true"><span class="r-bar" style="--w:${Math.max(1, (r.value / max) * 100).toFixed(2)}%"></span></span>
    <span class="r-bar-val">${r.shown}</span></li>`)}</ol>`;
}

function heatmap(l: Locale, g: number[][]): SafeHtml {
  const max = Math.max(0, ...g.flat());
  const names = weekdayNames(l, "short"), long = weekdayNames(l, "long");
  const level = (v: number) => (!v ? 0 : v / max <= 0.25 ? 1 : v / max <= 0.5 ? 2 : v / max <= 0.75 ? 3 : 4);
  const hour = (h: number) => `${String(h).padStart(2, "0")}:00`;
  return html`<div class="r-heat-wrap"><table class="r-heat" data-heat>
    <caption class="visually-hidden">${ta(l, "a.r.busy")}</caption>
    <thead><tr><th scope="col"><span class="visually-hidden">${ta(l, "a.r.day")}</span></th>${Array.from({ length: 24 }, (_, h) => html`<th scope="col"><span class="${h % 3 ? "visually-hidden" : ""}">${String(h).padStart(2, "0")}</span></th>`)}</tr></thead>
    <tbody>${g.map((row, d) => html`<tr><th scope="row">${names[d]}</th>${row.map((v, h) => html`<td class="h${level(v)}" data-tip="${long[d]} ${hour(h)}–${hour((h + 1) % 24)} · ${ta(l, v === 1 ? "a.r.order_one" : "a.r.orders_n", { n: v })}"><span class="r-heat-n">${v || ""}</span></td>`)}</tr>`)}</tbody>
  </table></div>
  <div class="r-heat-foot"><span class="r-legend">${ta(l, "a.r.fewer")} <i class="h1"></i><i class="h2"></i><i class="h3"></i><i class="h4"></i> ${ta(l, "a.r.more")}</span>
    <button type="button" class="a-btn a-ghost a-small" data-heat-numbers aria-pressed="false">${ta(l, "a.r.show_numbers")}</button></div>`;
}

const STATUS_ORDER: OrderStatus[] = ORDER_STATUSES;

/** Plain-language highlights, so the owner gets the story before the charts. */
function highlights(l: Locale, cur: Totals, prev: Totals, top: { name: string; qty: number } | undefined, g: number[][], sources: { key: string; n: number }[], visits: number): string[] {
  const out: string[] = [];
  const c = change(cur.sales, prev.sales);
  if (cur.orders === 0) return [ta(l, "a.r.h_none")];
  if (c === "new") out.push(ta(l, "a.r.h_first", { sales: money(cur.sales) }));
  else if (typeof c === "number" && c !== 0) out.push(ta(l, c > 0 ? "a.r.h_up" : "a.r.h_down", { pct: Math.abs(c), sales: money(cur.sales) }));
  else out.push(ta(l, "a.r.h_flat", { sales: money(cur.sales) }));
  if (top) out.push(ta(l, "a.r.h_top", { name: top.name, n: top.qty }));
  let best = { d: 0, h: 0, v: 0 };
  g.forEach((row, d) => row.forEach((v, h) => { if (v > best.v) best = { d, h, v }; }));
  if (best.v > 1) out.push(ta(l, "a.r.h_busy", { day: weekdayNames(l, "long")[best.d], hour: `${String(best.h).padStart(2, "0")}:00` }));
  if (visits >= 20 && sources[0]) out.push(ta(l, "a.r.h_source", { source: ta(l, `a.r.src_${sources[0].key}` as AdminKey), pct: Math.round((sources[0].n / visits) * 100) }));
  return out;
}

// ---------- page ----------
export const reportsPage = owner((ctx) => {
  const l = ctx.locale;
  const db = ctx.db, id = ctx.store.id;
  const p = periodOf(ctx);
  const r = p.range;
  const cur = salesTotals(db, id, r), prev = salesTotals(db, id, p.prev);
  const series = salesSeries(db, id, r);
  const monthly = series[0]?.key.length === 7;
  const products = byProduct(db, id, r, l, 10);
  const cats = byCategory(db, id, r, l);
  const sizes = bySize(db, id, r), colors = byColor(db, id, r, l);
  const zones = byZone(db, id, r, l), codes = byCode(db, id, r), statuses = byStatus(db, id, r);
  const grid = busyHours(db, id, r);
  const waiting = restockWaiting(db, id, l);
  const vt = visitTotals(db, id, r), vprev = visitTotals(db, id, p.prev);
  const vb = visitBreakdown(db, id, r);
  const samples = !!db.query("SELECT 1 FROM visit_stats WHERE store_id = ? AND demo = 1 AND day BETWEEN ? AND ? LIMIT 1").get(id, r.from, r.to);
  const topCustomers = customerList(db, id, { sort: "spent" }).slice(0, 5);
  const q = periodQuery(p);
  const pieces = (n: number) => ta(l, n === 1 ? "a.r.piece_one" : "a.r.pieces_n", { n: num(n) });
  const orders = (n: number) => ta(l, n === 1 ? "a.r.order_one" : "a.r.orders_n", { n: num(n) });
  const perHundred = (o: number, v: number) => (v ? (Math.round((o / v) * 1000) / 10).toFixed(1).replace(/\.0$/, "") : "0");
  const viewedNames = new Map((db.query(`SELECT id, CASE WHEN ? = 'en' AND name_en != '' THEN name_en ELSE COALESCE(NULLIF(name_ar, ''), name_en) END name FROM products WHERE store_id = ?`).all(l, id) as any[]).map((x) => [String(x.id), x.name]));
  const lines = highlights(l, cur, prev, products[0], grid, vb.sources, vt.visits);

  const body = html`
  <div class="r-filters">
    <nav class="r-presets" aria-label="${ta(l, "a.r.period")}">${PRESET_KEYS.map(([k, key]) => html`<a href="/admin/reports?preset=${k}" ${p.preset === k ? raw('aria-current="true"') : ""}>${ta(l, key)}</a>`)}</nav>
    <form class="r-custom" method="get" action="/admin/reports">
      <input type="hidden" name="preset" value="custom">
      <label><span>${ta(l, "a.r.from")}</span><input type="date" name="from" value="${r.from}" max="${localToday()}" required></label>
      <label><span>${ta(l, "a.r.to")}</span><input type="date" name="to" value="${r.to}" max="${localToday()}" required></label>
      <button class="a-btn a-ghost" type="submit">${ta(l, "a.r.show")}</button>
    </form>
    <details class="r-download"><summary class="a-btn a-ghost">${ta(l, "a.r.download")}</summary>
      <div class="r-download-menu">
        <a href="/admin/reports/orders.csv?${q}" download>${ta(l, "a.r.dl_orders")}</a>
        <a href="/admin/reports/products.csv?${q}" download>${ta(l, "a.r.dl_products")}</a>
        <a href="/admin/reports/customers.csv" download>${ta(l, "a.r.dl_customers")}</a>
        <small>${ta(l, "a.r.dl_help")}</small>
      </div>
    </details>
  </div>
  <p class="r-period"><strong>${rangeLabel(r, l)}</strong> · ${ta(l, "a.r.compared", { range: rangeLabel(p.prev, l) })}</p>

  <section class="a-card r-highlights" aria-labelledby="r-hl"><h2 id="r-hl">${ta(l, "a.r.highlights")}</h2><ul>${lines.map((x) => html`<li>${x}</li>`)}</ul></section>

  <nav class="a-tabs" aria-label="${ta(l, "a.r.title")}"><a href="#r-sales">${ta(l, "a.r.sales_h")}</a><a href="#r-products">${ta(l, "a.r.products_h")}</a><a href="#r-customers">${ta(l, "a.r.customers_h")}</a><a href="#r-visitors">${ta(l, "a.r.visitors_h")}</a></nav>

  <section id="r-sales" class="r-section" aria-labelledby="r-sales-h">
    <h2 class="r-h" id="r-sales-h">${ta(l, "a.r.sales_h")}</h2>
    <div class="r-kpis">
      ${kpi(l, ta(l, "a.r.k_sales"), money(cur.sales), { cur: cur.sales, prev: prev.sales })}
      ${kpi(l, ta(l, "a.r.k_orders"), num(cur.orders), { cur: cur.orders, prev: prev.orders })}
      ${kpi(l, ta(l, "a.r.k_avg"), money(cur.avgOrder), { cur: cur.avgOrder, prev: prev.avgOrder })}
      ${kpi(l, ta(l, "a.r.k_items"), num(cur.items), { cur: cur.items, prev: prev.items })}
      ${kpi(l, ta(l, "a.r.k_cancelled"), num(cur.cancelled), { cur: cur.cancelled, prev: prev.cancelled, upIsGood: false }, cur.cancelled ? ta(l, "a.r.k_cancelled_note", { value: money(cur.cancelledSales) }) : "")}
      ${kpi(l, ta(l, "a.r.k_discounts"), money(cur.discounts), null, cur.codeOrders ? orders(cur.codeOrders) : "")}
    </div>
    <p class="r-def a-muted a-small">${ta(l, "a.r.sales_def")}</p>
    <div class="a-card">
      <div class="a-card-head"><h3>${ta(l, monthly ? "a.r.sales_month" : "a.r.sales_day")}</h3><p class="a-muted">${ta(l, "a.r.prev_total", { total: money(prev.sales) })}</p></div>
      ${columns(l, series.map((s) => ({ key: s.key, label: day(s.key, l, monthly ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" }), value: s.sales, tip: `${day(s.key, l, monthly ? { month: "long", year: "numeric" } : { weekday: "short", day: "numeric", month: "short" })} · ${money(s.sales)} · ${orders(s.orders)}` })),
        money, moneyShort, ta(l, monthly ? "a.r.sales_month" : "a.r.sales_day"), [ta(l, "a.r.day"), ta(l, "a.r.k_sales")])}
    </div>
    <div class="r-grid2">
      <div class="a-card"><h3>${ta(l, "a.r.money_h")}</h3>
        <dl class="r-sum">
          <div><dt>${ta(l, "a.r.m_products")}</dt><dd>${money(cur.products)}</dd></div>
          <div><dt>${ta(l, "a.r.m_discounts")}</dt><dd>− ${money(cur.discounts)}</dd></div>
          <div><dt>${ta(l, "a.r.m_delivery")}</dt><dd>+ ${money(cur.delivery)}</dd></div>
          <div class="r-sum-total"><dt>${ta(l, "a.r.k_sales")}</dt><dd>${money(cur.sales)}</dd></div>
        </dl>
      </div>
      <div class="a-card"><h3>${ta(l, "a.r.status_h")}</h3>
        <ul class="r-status">${STATUS_ORDER.map((s) => html`<li><span class="a-pill s-${s}">${ta(l, `status.${s}` as AdminKey)}</span><strong>${num(statuses[s])}</strong></li>`)}</ul>
        <p class="a-muted a-small">${ta(l, "a.r.status_help")}</p>
      </div>
    </div>
    <div class="a-card"><div class="a-card-head"><h3>${ta(l, "a.r.busy")}</h3><p class="a-muted">${ta(l, "a.r.busy_help")}</p></div>${heatmap(l, grid)}</div>
    <div class="r-grid2">
      <div class="a-card"><h3>${ta(l, "a.r.zones_h")}</h3>${bars(l, zones.map((z) => ({ name: z.zone, value: z.sales, shown: money(z.sales), tip: `${z.zone} · ${money(z.sales)} · ${orders(z.orders)}` })), ta(l, "a.r.none"))}</div>
      <div class="a-card"><h3>${ta(l, "a.r.codes_h")}</h3>
        ${codes.length ? html`<table class="a-table"><thead><tr><th>${ta(l, "a.r.code")}</th><th class="a-num">${ta(l, "a.r.k_orders")}</th><th class="a-num">${ta(l, "a.r.m_discounts")}</th><th class="a-num">${ta(l, "a.r.k_sales")}</th></tr></thead>
          <tbody>${codes.map((c) => html`<tr><td><code dir="ltr">${c.code}</code></td><td class="a-num">${num(c.orders)}</td><td class="a-num">${money(c.discount)}</td><td class="a-num">${money(c.sales)}</td></tr>`)}</tbody></table>` : html`<p class="a-muted r-empty">${ta(l, "a.r.codes_none")}</p>`}
      </div>
    </div>
  </section>

  <section id="r-products" class="r-section" aria-labelledby="r-products-h">
    <h2 class="r-h" id="r-products-h">${ta(l, "a.r.products_h")}</h2>
    <p class="r-def a-muted a-small">${ta(l, "a.r.products_def")}</p>
    <div class="r-grid2">
      <div class="a-card"><h3>${ta(l, "a.r.best_h")}</h3>${bars(l, products.map((x) => ({ name: x.name, value: x.sales, shown: money(x.sales), image: x.image, tip: `${x.name} · ${money(x.sales)} · ${pieces(x.qty)}` })), ta(l, "a.r.none"), true)}</div>
      <div class="a-card"><h3>${ta(l, "a.r.cats_h")}</h3>${bars(l, cats.map((c) => ({ name: c.name || ta(l, "a.r.no_section"), value: c.sales, shown: money(c.sales), tip: `${c.name || ta(l, "a.r.no_section")} · ${money(c.sales)} · ${pieces(c.qty)}` })), ta(l, "a.r.none"))}</div>
    </div>
    <div class="r-grid2">
      <div class="a-card"><h3>${ta(l, "a.r.sizes_h")}</h3>${bars(l, sizes.map((s) => ({ name: s.size || ta(l, "a.r.no_size"), value: s.qty, shown: num(s.qty), tip: `${s.size || ta(l, "a.r.no_size")} · ${pieces(s.qty)}` })), ta(l, "a.r.none"))}</div>
      <div class="a-card"><h3>${ta(l, "a.r.colors_h")}</h3>${bars(l, colors.map((c) => ({ name: c.color || ta(l, "a.r.no_color"), value: c.qty, shown: num(c.qty), tip: `${c.color || ta(l, "a.r.no_color")} · ${pieces(c.qty)}` })), ta(l, "a.r.none"))}</div>
    </div>
    <div class="a-card"><div class="a-card-head"><h3>${ta(l, "a.r.restock_h")}</h3><p class="a-muted">${ta(l, "a.r.restock_help")}</p></div>
      ${waiting.length ? html`<table class="a-table"><thead><tr><th>${ta(l, "a.r.product")}</th><th>${ta(l, "a.r.size")}</th><th>${ta(l, "a.r.color")}</th><th class="a-num">${ta(l, "a.r.waiting")}</th></tr></thead>
        <tbody>${waiting.map((w) => html`<tr><td><a href="/admin/products/${w.productId}/edit">${w.name}</a></td><td>${w.size || "—"}</td><td>${w.color || "—"}</td><td class="a-num">${num(w.waiting)}</td></tr>`)}</tbody></table>` : html`<p class="a-muted r-empty">${ta(l, "a.r.restock_none")}</p>`}
    </div>
  </section>

  <section id="r-customers" class="r-section" aria-labelledby="r-customers-h">
    <h2 class="r-h" id="r-customers-h">${ta(l, "a.r.customers_h")}</h2>
    <div class="r-kpis r-kpis-3">
      ${kpi(l, ta(l, "a.r.k_customers"), num(cur.customers), { cur: cur.customers, prev: prev.customers })}
      ${kpi(l, ta(l, "a.r.k_new"), num(cur.newCustomers), { cur: cur.newCustomers, prev: prev.newCustomers })}
      ${kpi(l, ta(l, "a.r.k_returning"), num(cur.returningCustomers), { cur: cur.returningCustomers, prev: prev.returningCustomers })}
    </div>
    <div class="a-card"><div class="a-card-head"><h3>${ta(l, "a.r.top_customers")}</h3><a class="a-link" href="/admin/customers">${ta(l, "a.r.all_customers")}</a></div>
      ${topCustomers.length ? html`<table class="a-table"><thead><tr><th>${ta(l, "a.c.name")}</th><th>${ta(l, "a.c.phone")}</th><th class="a-num">${ta(l, "a.r.k_orders")}</th><th class="a-num">${ta(l, "a.c.spent")}</th></tr></thead>
        <tbody>${topCustomers.map((c) => html`<tr><td>${c.name}</td><td><bdi dir="ltr">${displayPhone(c.phone)}</bdi></td><td class="a-num">${num(c.orders)}</td><td class="a-num">${money(c.spent)}</td></tr>`)}</tbody></table>` : html`<p class="a-muted r-empty">${ta(l, "a.r.none")}</p>`}
      <p class="a-muted a-small">${ta(l, "a.r.top_customers_help")}</p>
    </div>
  </section>

  <section id="r-visitors" class="r-section" aria-labelledby="r-visitors-h">
    <h2 class="r-h" id="r-visitors-h">${ta(l, "a.r.visitors_h")}</h2>
    <div class="r-kpis">
      ${kpi(l, ta(l, "a.r.k_visits"), num(vt.visits), { cur: vt.visits, prev: vprev.visits })}
      ${kpi(l, ta(l, "a.r.k_conv"), perHundred(cur.orders, vt.visits), { cur: vt.visits ? cur.orders / vt.visits : 0, prev: vprev.visits ? prev.orders / vprev.visits : 0 })}
      ${kpi(l, ta(l, "a.r.k_views"), num(vt.views), { cur: vt.views, prev: vprev.views })}
    </div>
    <p><a class="a-btn" href="/admin/visitors">${ta(l, "a.vl.open")}</a></p>
    <p class="r-def a-muted a-small">${ta(l, "a.r.visits_def")}${samples ? html` <strong>${ta(l, "a.r.sample_note")}</strong>` : ""}</p>
    <div class="a-card"><h3>${ta(l, "a.r.visits_day")}</h3>
      ${columns(l, vb.byDay.map((d) => ({ key: d.day, label: day(d.day, l), value: d.visits, tip: `${day(d.day, l, { weekday: "short", day: "numeric", month: "short" })} · ${ta(l, "a.r.visits_n", { n: num(d.visits) })}` })),
        num, (v) => num(Math.round(v)), ta(l, "a.r.visits_day"), [ta(l, "a.r.day"), ta(l, "a.r.k_visits")])}
    </div>
    <div class="r-grid2">
      <div class="a-card"><h3>${ta(l, "a.r.sources_h")}</h3>${bars(l, vb.sources.map((s) => ({ name: ta(l, `a.r.src_${s.key}` as AdminKey), value: s.n, shown: `${Math.round((s.n / Math.max(1, vt.visits)) * 100)}%`, tip: `${ta(l, `a.r.src_${s.key}` as AdminKey)} · ${ta(l, "a.r.visits_n", { n: num(s.n) })}` })), ta(l, "a.r.none"))}
        <p class="a-muted a-small">${ta(l, "a.r.sources_tip")}</p></div>
      <div class="a-card"><h3>${ta(l, "a.r.devices_h")}</h3>${bars(l, vb.devices.map((d) => ({ name: ta(l, `a.r.dev_${d.key}` as AdminKey), value: d.n, shown: `${Math.round((d.n / Math.max(1, vt.visits)) * 100)}%`, tip: `${ta(l, `a.r.dev_${d.key}` as AdminKey)} · ${ta(l, "a.r.visits_n", { n: num(d.n) })}` })), ta(l, "a.r.none"))}</div>
    </div>
    <div class="r-grid2">
      <div class="a-card"><h3>${ta(l, "a.r.funnel_h")}</h3>
        <dl class="r-sum r-funnel">
          <div><dt>${ta(l, "a.r.k_visits")}</dt><dd>${num(vt.visits)}</dd></div>
          <div><dt>${ta(l, "a.r.f_product")}</dt><dd>${num(vt.productViews)}</dd></div>
          <div><dt>${ta(l, "a.r.f_checkout")}</dt><dd>${num(vt.checkoutViews)}</dd></div>
          <div class="r-sum-total"><dt>${ta(l, "a.r.k_orders")}</dt><dd>${num(cur.orders)}</dd></div>
        </dl>
        <p class="a-muted a-small">${ta(l, "a.r.funnel_help", { n: perHundred(cur.orders, vt.visits) })}</p>
      </div>
      <div class="a-card"><h3>${ta(l, "a.r.viewed_h")}</h3>${bars(l, vb.products.slice(0, 8).map((x) => ({ name: viewedNames.get(x.key) ?? ta(l, "a.r.removed"), value: x.n, shown: num(x.n), tip: `${viewedNames.get(x.key) ?? ta(l, "a.r.removed")} · ${ta(l, "a.r.views_n", { n: num(x.n) })}` })), ta(l, "a.r.none"), true)}</div>
    </div>
  </section>`;
  return adminLayout(ctx, { title: ta(l, "a.r.title"), body, active: "/admin/reports" });
});

// ---------- spreadsheet downloads ----------
const STATUS_TEXT = (l: Locale, s: string) => ta(l, `status.${s}` as AdminKey);

/** How it was (or will be) paid, honestly: a demo card payment is never just "paid". */
const payText = (l: "ar" | "en", o: any) => o.payment === "store" ? ta(l, "a.x.pay_store") : o.kind === "reserve" ? ta(l, "a.o.reservation")
  : o.payment === "card" ? ta(l, o.pay_state === "paid_demo" ? "a.o.paid_demo" : o.pay_state === "failed" ? "a.o.pay_failed" : "a.o.pay_pending") : ta(l, "a.x.pay_cod");

export const ordersCsv = owner((ctx) => {
  const l = ctx.locale;
  const p = periodOf(ctx);
  const rows = ctx.db.query(`SELECT o.*, (SELECT COALESCE(SUM(qty),0) FROM order_items WHERE order_id = o.id) items,
      date(o.created_at, '${LOCAL_OFFSET}') d, strftime('%H:%M', o.created_at, '${LOCAL_OFFSET}') tm
    FROM orders o WHERE o.store_id = ? AND date(o.created_at, '${LOCAL_OFFSET}') BETWEEN ? AND ? ORDER BY o.created_at, o.id`).all(ctx.store.id, p.range.from, p.range.to) as any[];
  return csvResponse(`orders-${p.range.from}-to-${p.range.to}.csv`, [
    [ta(l, "a.x.number"), ta(l, "a.x.date"), ta(l, "a.x.time"), ta(l, "a.x.status"), ta(l, "a.c.name"), ta(l, "a.c.phone"), ta(l, "a.x.area"), ta(l, "a.x.pieces"),
      ta(l, "a.x.products"), ta(l, "a.x.discount"), ta(l, "a.r.code"), ta(l, "a.nav.credits"), ta(l, "a.x.delivery"), ta(l, "a.x.total"), ta(l, "a.x.payment")],
    ...rows.map((o) => [o.number, o.d, o.tm, STATUS_TEXT(l, o.status), o.customer_name, displayPhone(o.phone), o.zone_name, o.items,
      shekels(o.subtotal), shekels(o.discount), o.code, shekels(o.credit_discount ?? 0), shekels(o.delivery_fee), shekels(o.total), payText(l, o)]),
  ]);
});

export const productsCsv = owner((ctx) => {
  const l = ctx.locale;
  const p = periodOf(ctx);
  const rows = byProduct(ctx.db, ctx.store.id, p.range, l, 100000);
  return csvResponse(`products-sold-${p.range.from}-to-${p.range.to}.csv`, [
    [ta(l, "a.r.product"), ta(l, "a.x.pieces"), ta(l, "a.x.products_sales")],
    ...rows.map((x) => [x.name, x.qty, shekels(x.sales)]),
  ]);
});

export const customersCsv = owner((ctx) => {
  const l = ctx.locale;
  const rows = customerList(ctx.db, ctx.store.id, { sort: "spent", limit: 100000 });
  return csvResponse(`customers-${localToday()}.csv`, [
    [ta(l, "a.c.name"), ta(l, "a.c.phone"), ta(l, "a.r.k_orders"), ta(l, "a.c.spent"), ta(l, "a.c.first"), ta(l, "a.c.last"), ta(l, "a.x.area")],
    ...rows.map((c) => [c.name, displayPhone(c.phone), c.orders, shekels(c.spent), c.first, c.last, c.zone]),
  ]);
});

// ---------- customers ----------
export const customersPage = owner((ctx) => {
  const l = ctx.locale;
  const q = (ctx.url.searchParams.get("q") ?? "").slice(0, 60);
  const sortParam = ctx.url.searchParams.get("sort");
  const sort = sortParam === "recent" || sortParam === "orders" ? sortParam : "spent";
  const all = customerList(ctx.db, ctx.store.id, { sort, limit: 100000 });
  const rows = q ? customerList(ctx.db, ctx.store.id, { q, sort, limit: 500 }) : all.slice(0, 500);
  const spent = all.reduce((s, c) => s + c.spent, 0);
  const repeat = all.filter((c) => c.orders > 1).length;
  const showCredits = creditsActive(ctx.store.settings);
  const credits = new Map(showCredits ? creditCustomers(ctx.db, ctx.store.id).map((r) => [r.phone, r.balance] as const) : []);
  const body = html`
  <div class="r-kpis r-kpis-3">
    ${kpi(l, ta(l, "a.r.k_customers"), num(all.length), null)}
    ${kpi(l, ta(l, "a.c.repeat"), num(repeat), null, all.length ? `${Math.round((repeat / all.length) * 100)}%` : "")}
    ${kpi(l, ta(l, "a.c.avg_spent"), money(all.length ? Math.round(spent / all.length) : 0), null)}
  </div>
  <form class="a-toolbar r-cust-tools" method="get" action="/admin/customers" role="search">
    <label class="a-search"><span class="visually-hidden">${ta(l, "a.c.search")}</span><input type="search" name="q" value="${q}" placeholder="${ta(l, "a.c.search")}"></label>
    <label><span class="visually-hidden">${ta(l, "a.c.sort")}</span><select name="sort">
      <option value="spent" ${sort === "spent" ? raw("selected") : ""}>${ta(l, "a.c.sort_spent")}</option>
      <option value="recent" ${sort === "recent" ? raw("selected") : ""}>${ta(l, "a.c.sort_recent")}</option>
      <option value="orders" ${sort === "orders" ? raw("selected") : ""}>${ta(l, "a.c.sort_orders")}</option></select></label>
    <button class="a-btn a-ghost" type="submit">${ta(l, "a.r.show")}</button>
    <a class="a-btn a-ghost" href="/admin/reports/customers.csv" download>${ta(l, "a.r.dl_customers")}</a>
  </form>
  <div class="a-card a-table-card">
    ${rows.length ? html`<table class="a-table"><thead><tr><th>${ta(l, "a.c.name")}</th><th>${ta(l, "a.c.phone")}</th><th class="a-num">${ta(l, "a.r.k_orders")}</th><th class="a-num">${ta(l, "a.c.spent")}</th><th>${ta(l, "a.c.last")}</th><th>${ta(l, "a.c.first")}</th><th>${ta(l, "a.x.area")}</th>${showCredits ? html`<th class="a-num">${ta(l, "a.nav.credits")}</th>` : ""}</tr></thead>
      <tbody>${rows.map((c) => html`<tr><td><a href="/admin/orders?q=${encodeURIComponent(c.phone)}">${c.name}</a></td>
        <td><a href="https://wa.me/${c.phone}" target="_blank" rel="noopener"><bdi dir="ltr">${displayPhone(c.phone)}</bdi></a></td>
        <td class="a-num">${num(c.orders)}</td><td class="a-num">${money(c.spent)}</td><td>${day(c.last, l, { day: "numeric", month: "short", year: "numeric" })}</td><td>${day(c.first, l, { day: "numeric", month: "short", year: "numeric" })}</td><td>${c.zone}</td>${showCredits ? html`<td class="a-num"><a href="/admin/credits/${c.phone}">${credits.get(c.phone) ?? 0}</a></td>` : ""}</tr>`)}</tbody></table>`
      : html`<p class="a-muted r-empty">${q ? ta(l, "a.c.no_match") : ta(l, "a.c.none")}</p>`}
  </div>
  <p class="a-muted a-small">${ta(l, "a.c.help")}</p>`;
  return adminLayout(ctx, { title: ta(l, "a.c.title"), body, active: "/admin/customers" });
});

