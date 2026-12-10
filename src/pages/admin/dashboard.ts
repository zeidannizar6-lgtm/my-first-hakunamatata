import { listGiftCards } from "../../orders/giftcards";
import { waLink } from "../../orders/whatsapp";
import { COUNTS } from "../../orders/sale";
import { LOCAL_OFFSET } from "../../reports/range";
import { html, raw, type SafeHtml } from "../../render/html";
import { ta } from "../../i18n/admin";
import { formatMoney } from "../../catalog/pricing";
import { imageUrl } from "../../catalog/images";
import { rowToOrder } from "../../orders/checkout";
import { icons } from "../../render/icons";
import type { Locale } from "../../types";
import { adminLayout, fmtDate, owner, csrfField } from "./shared";

type Day = { day: string; total: number; n: number };

/** Bar chart of daily sales. One series, so one color; days with no sales still get a slot. */
function salesChart(days: Day[], l: Locale): SafeHtml {
  const W = 640, H = 220, padB = 28, padT = 16;
  const max = Math.max(1, ...days.map((d) => d.total));
  const slot = W / days.length;
  const barW = Math.max(6, slot * 0.62);
  const fmtDay = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString(l === "ar" ? "ar-PS-u-nu-latn" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const bars = days.map((d, i) => {
    const h = d.total ? Math.max(4, ((H - padB - padT) * d.total) / max) : 2;
    const x = i * slot + (slot - barW) / 2;
    const y = H - padB - h;
    const label = `${fmtDay(d.day)}: ${formatMoney(d.total, l)} (${d.n})`;
    return `<g class="a-bar${d.total ? "" : " zero"}"><title>${label.replace(/[<&]/g, "")}</title><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(6, barW / 2).toFixed(1)}"/>${
      i % 2 === (days.length - 1) % 2 ? `<text x="${(x + barW / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle">${fmtDay(d.day).replace(/[<&]/g, "")}</text>` : ""
    }</g>`;
  }).join("");
  const grid = [0.5, 1].map((f) => {
    const y = H - padB - (H - padB - padT) * f;
    return `<line x1="0" x2="${W}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/><text class="a-grid-label" x="${l === "ar" ? W : 0}" y="${(y - 5).toFixed(1)}" text-anchor="${l === "ar" ? "end" : "start"}">${formatMoney(Math.round(max * f), l).replace(/[<&]/g, "")}</text>`;
  }).join("");
  return raw(`<svg class="a-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${ta(l, "a.dash.chart")}" preserveAspectRatio="none"><g class="a-grid">${grid}</g>${bars}</svg>`);
}

export const dashboardPage = owner((ctx) => {
  const { db, store, locale: l } = ctx;
  const one = (sql: string, ...a: any[]) => (db.query(sql).get(store.id, ...a) as any).n ?? 0;
  const today = one(`SELECT COUNT(*) n FROM orders WHERE store_id = ? AND date(created_at, '${LOCAL_OFFSET}') = date('now', '${LOCAL_OFFSET}')`);
  const waiting = one("SELECT COUNT(*) n FROM orders WHERE store_id = ? AND status = 'new'");
  const month = one(`SELECT COALESCE(SUM(total), 0) n FROM orders WHERE store_id = ? AND ${COUNTS('orders')} AND strftime('%Y-%m', created_at, '${LOCAL_OFFSET}') = strftime('%Y-%m', 'now', '${LOCAL_OFFSET}')`);
  const unread = one("SELECT COUNT(*) n FROM messages WHERE store_id = ? AND read = 0");
  const productCount = one("SELECT COUNT(*) n FROM products WHERE store_id = ? AND visible = 1");

  const rows = db.query(
    `SELECT date(created_at, '${LOCAL_OFFSET}') day, SUM(total) total, COUNT(*) n FROM orders
     WHERE store_id = ? AND ${COUNTS('orders')} AND created_at >= datetime('now', '-15 days')
     GROUP BY day`,
  ).all(store.id) as Day[];
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const days: Day[] = [];
  const now = new Date(Date.now() + 2 * 3600_000);
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400_000).toISOString().slice(0, 10);
    days.push(byDay.get(d) ?? { day: d, total: 0, n: 0 });
  }
  const chartTotal = days.reduce((s, d) => s + d.total, 0);
  const chartOrders = days.reduce((s, d) => s + d.n, 0);

  const recent = (db.query("SELECT * FROM orders WHERE store_id = ? ORDER BY id DESC LIMIT 6").all(store.id) as any[]).map(rowToOrder);
  const low = db.query(
    `SELECT p.id, CASE WHEN ? = 'en' AND p.name_en != '' THEN p.name_en ELSE p.name_ar END name, SUM(v.stock) left_total,
       (SELECT path_base FROM images i WHERE i.product_id = p.id ORDER BY sort, id LIMIT 1) img
     FROM products p JOIN variants v ON v.product_id = p.id
     WHERE p.store_id = ? AND p.visible = 1 GROUP BY p.id HAVING left_total <= 5 ORDER BY left_total ASC LIMIT 6`,
  ).all(l, store.id) as any[];

  const stat = (href: string | null, icon: keyof typeof icons, label: string, value: string | number, hot = false) => {
    const inner = html`<span class="a-stat-icon">${icons[icon](20)}</span><span class="a-stat-label">${label}</span><strong>${value}</strong>`;
    return href ? html`<a class="a-stat ${hot ? "hot" : ""}" href="${href}">${inner}</a>` : html`<div class="a-stat">${inner}</div>`;
  };

  const pendingGifts = listGiftCards(ctx.db, ctx.store.id).filter((c) => c.status === "pending");
  const body = html`
  <div class="a-stats">
    ${stat("/admin/orders?status=new", "bag", ta(l, "a.dash.new"), waiting, waiting > 0)}
    ${stat("/admin/orders", "clock", ta(l, "a.dash.today"), today)}
    ${stat(null, "tag", ta(l, "a.dash.month"), formatMoney(month, l))}
    ${stat("/admin/messages", "mail", ta(l, "a.dash.messages"), unread, unread > 0)}
  </div>
  ${pendingGifts.length ? html`<section class="a-card g-dash">
    <div class="a-card-head"><h2>${icons.gift(20)} ${ta(l, "a.g.dash_title")}</h2><a class="a-link" href="/admin/gift-cards">${ta(l, "a.nav.gift_cards")}</a></div>
    <p class="a-muted">${ta(l, "a.g.dash_help")}</p>
    <ul class="g-dash-list">${pendingGifts.map((c) => html`<li>
      <span><strong>${formatMoney(c.initial, l)}</strong> · <span dir="auto">${c.buyerName}</span> · <bdi dir="ltr">+${c.buyerPhone}</bdi>${c.toName ? html` · ${ta(l, "a.g.for")} <span dir="auto">${c.toName}</span>` : ""} <small class="a-muted">${fmtDate(c.createdAt, l)}</small></span>
      <span class="a-actions"><a class="a-btn a-ghost a-sm" href="${waLink(c.buyerPhone, "")}" target="_blank" rel="noopener">WhatsApp</a>
        <form method="post" action="/admin/gift-cards/${c.id}/status">${csrfField(ctx)}<input type="hidden" name="back" value="dashboard"><button class="a-btn a-sm" name="status" value="active">${ta(l, "a.g.mark_paid")}</button></form></span>
    </li>`)}</ul></section>` : ""}
  <div class="a-dash">
    <section class="a-card a-chart-card">
      <div class="a-card-head"><h2>${ta(l, "a.dash.chart")}</h2><p class="a-muted">${ta(l, "a.dash.chart_total", { total: formatMoney(chartTotal, l), n: chartOrders })} · <a class="a-link" href="/admin/reports">${ta(l, "a.dash.reports")}</a></p></div>
      ${salesChart(days, l)}
    </section>
    <section class="a-card">
      <h2>${ta(l, "a.dash.quick")}</h2>
      <div class="a-quick">
        <a href="/admin/products/new">${icons.plus(20)}<span>${ta(l, "a.dash.q_product")}</span></a>
        <a href="/admin/sales">${icons.tag(20)}<span>${ta(l, "a.dash.q_sale")}</span></a>
        <a href="/admin/design">${icons.palette(20)}<span>${ta(l, "a.dash.q_design")}</span></a>
        <a href="/admin/pages">${icons.doc(20)}<span>${ta(l, "a.dash.q_pages")}</span></a>
        <a href="/admin/team">${icons.users(20)}<span>${ta(l, "a.dash.q_team")}</span></a>
        <a href="/admin/products">${icons.box(20)}<span>${ta(l, "a.dash.products")}: ${productCount}</span></a>
      </div>
    </section>
    <section class="a-card a-span2">
      <div class="a-card-head"><h2>${ta(l, "a.dash.recent")}</h2><a class="a-link" href="/admin/orders">${ta(l, "a.nav.orders")}</a></div>
      ${recent.length ? html`<div class="a-table-wrap"><table class="a-table"><tbody>${recent.map((o) => html`<tr>
          <td><a href="/admin/orders/${o.id}"><strong>#${o.number}</strong></a></td>
          <td>${o.customerName}</td>
          <td><span class="a-pill s-${o.status}">${ta(l, `status.${o.status}` as any)}</span></td>
          <td class="a-num">${formatMoney(o.total, l)}</td>
          <td class="a-muted">${fmtDate(o.createdAt, l)}</td></tr>`)}</tbody></table></div>`
        : html`<p class="a-muted">${ta(l, "a.dash.none")}</p>`}
    </section>
    <section class="a-card">
      <h2>${ta(l, "a.dash.low")}</h2>
      ${low.length ? html`<ul class="a-low">${low.map((p) => html`<li><a href="/admin/products/${p.id}/edit">
          ${p.img ? html`<img src="${imageUrl(p.img, 400)}" alt="" loading="lazy">` : html`<span class="a-ph"></span>`}
          <span>${p.name}</span><em class="${p.left_total === 0 ? "out" : ""}">${p.left_total}</em></a></li>`)}</ul>`
        : html`<p class="a-muted">${ta(l, "a.dash.low_none")}</p>`}
    </section>
  </div>`;
  return adminLayout(ctx, { title: ta(l, "a.nav.dashboard"), subtitle: store.name, body, active: "/admin",
    actions: html`<a class="a-btn" href="/admin/products/new">${icons.plus(18)} ${ta(l, "a.dash.q_product")}</a>` });
});

/** Polled by the panel every 20 seconds to ring when an order arrives. */
export const pulse = owner((ctx) => {
  const one = (sql: string) => (ctx.db.query(sql).get(ctx.store.id) as any).n ?? 0;
  const latest = ctx.db.query("SELECT id, number, customer_name, total FROM orders WHERE store_id = ? AND status = 'new' ORDER BY id DESC LIMIT 1").get(ctx.store.id) as any;
  return new Response(JSON.stringify({
    newOrders: one("SELECT COUNT(*) n FROM orders WHERE store_id = ? AND status = 'new'"),
    unread: one("SELECT COUNT(*) n FROM messages WHERE store_id = ? AND read = 0"),
    latest: latest ? { id: latest.id, number: latest.number, name: latest.customer_name, total: formatMoney(latest.total, ctx.locale) } : null,
  }), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
});
