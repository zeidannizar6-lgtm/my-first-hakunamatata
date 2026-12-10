import { isStaff } from "../../auth/guards";
import { withActor, actorLabel } from "../../catalog/stock-log";
import { colorLabel } from "../../catalog/colors";
import type { Database } from "bun:sqlite";
import { html, raw } from "../../render/html";
import { ta } from "../../i18n/admin";
import { formatMoney } from "../../catalog/pricing";
import { ORDER_STATUSES, getOrderItems, rowToOrder, type Order, type OrderStatus } from "../../orders/checkout";
import { telLink, waLink } from "../../orders/whatsapp";
import { redirect } from "../context";
import { adminLayout, adminNotFound, csrfField, flashFrom, fmtDate, fstr, owner, allowed } from "./shared";

export { getStoreOrder, setOrderStatus } from "../../orders/status";
import { getStoreOrder, setOrderStatus, sweepOrders, finishReservation } from "../../orders/status";

/** Small labels beside an order: reservation, card payment state. */
function orderTags(o: Order, l: "ar" | "en") {
  return html`${o.kind === "reserve" ? html`<span class="a-pill a-pill-res">${ta(l, "a.o.reservation")}</span>` : ""}${o.payState === "paid_demo" ? html`<span class="a-pill a-pill-ok">${ta(l, "a.o.paid_demo")}</span>` : o.payState === "pending" ? html`<span class="a-pill a-pill-warn">${ta(l, "a.o.pay_pending")}</span>` : o.payState === "failed" ? html`<span class="a-pill">${ta(l, "a.o.pay_failed")}</span>` : ""}`;
}

export const ordersList = allowed("orders", (ctx) => {
  const l = ctx.locale;
  sweepOrders(ctx.db, ctx.store.id);
  const status = ctx.url.searchParams.get("status");
  const filter = ORDER_STATUSES.includes(status as OrderStatus) ? (status as OrderStatus) : null;
  // search by order number (#1001), phone (any way it's written) or name
  const q = (ctx.url.searchParams.get("q") ?? "").trim().slice(0, 60);
  const where = ["store_id = ?"];
  const args: (string | number)[] = [ctx.store.id];
  const reserves = ctx.url.searchParams.get("kind") === "reserve";
  if (filter) { where.push("status = ?"); args.push(filter); }
  if (reserves) where.push("kind = 'reserve'");
  if (q) {
    const digits = q.replace(/\D/g, "").replace(/^0+/, "");
    if (/^#?\d{1,6}$/.test(q)) { where.push("number = ?"); args.push(Number(q.replace("#", ""))); }
    else if (digits.length >= 6) { where.push("phone LIKE ?"); args.push(`%${digits}%`); }
    else { where.push("customer_name LIKE ?"); args.push(`%${q.replace(/[%_]/g, "")}%`); }
  }
  const rows = ctx.db.query(`SELECT * FROM orders WHERE ${where.join(" AND ")} ORDER BY id DESC LIMIT 300`).all(...args) as any[];
  const orders = rows.map(rowToOrder);
  const body = html`
  <form class="a-toolbar" method="get" action="/admin/orders" role="search">
    <label class="a-search"><span class="visually-hidden">${ta(l, "a.o.search")}</span><input type="search" name="q" value="${q}" placeholder="${ta(l, "a.o.search")}"></label>
    ${filter ? html`<input type="hidden" name="status" value="${filter}">` : ""}
    <button class="a-btn a-ghost" type="submit">${ta(l, "a.r.show")}</button>
  </form>
  <nav class="a-tabs">
    <a href="/admin/orders" ${!filter && !reserves ? raw('aria-current="page"') : ""}>${ta(l, "a.o.all")}</a>
    <a href="/admin/orders?kind=reserve" ${reserves ? raw('aria-current="page"') : ""}>${ta(l, "a.o.reservations")}</a>
    ${ORDER_STATUSES.map((s) => html`<a href="/admin/orders?status=${s}" ${filter === s ? raw('aria-current="page"') : ""}>${ta(l, `status.${s}` as any)}</a>`)}
  </nav>
  ${orders.length ? html`<ul class="a-olist">${orders.map((o) => html`<li><a href="/admin/orders/${o.id}">
      <strong>#${o.number}</strong><span>${o.payment === "store" ? storeSaleName(o.customerName, l) : o.customerName}</span><span class="a-pill s-${o.status}">${ta(l, `status.${o.status}` as any)}</span>${orderTags(o, l)}
      <span>${formatMoney(o.total, l)}</span><span class="a-muted">${fmtDate(o.createdAt, l)}</span></a></li>`)}</ul>`
    : html`<p class="a-card a-muted">${ta(l, q ? "a.o.no_match" : "a.o.empty")}</p>`}`;
  return adminLayout(ctx, { title: ta(l, "a.o.title"), body, active: "/admin/orders" });
});

export const orderDetail = allowed("orders", (ctx) => {
  const l = ctx.locale;
  sweepOrders(ctx.db, ctx.store.id);
  const o = getStoreOrder(ctx.db, ctx.store.id, Number(ctx.params.id));
  if (!o) return adminNotFound(ctx);
  const items = getOrderItems(ctx.db, o.id);
  const wa = waLink(o.phone, ta(l, "a.o.wa_confirm", { name: o.customerName, store: ctx.store.name, number: o.number, total: formatMoney(o.total, l) }));
  const tel = telLink(o.phone);
  const body = html`
  <div class="a-cols">
    <section class="a-card">
      <h2>${ta(l, "a.o.items")}</h2>
      <ul class="a-list">${items.map((i) => html`<li class="a-row"><span>${i.name}${i.size || i.color ? html` <span class="a-muted">(${[i.size, colorLabel(i.color, l)].filter(Boolean).join(" / ")})</span>` : ""} ×${i.qty}</span><span>${formatMoney(i.unitPrice * i.qty, l)}</span></li>`)}
        ${o.discount ? html`<li class="a-row"><span>${o.code}</span><span>−${formatMoney(o.discount, l)}</span></li>` : ""}
        ${o.payment === "store" || o.kind === "reserve" ? "" : html`<li class="a-row"><span>${o.zoneName}</span><span>${formatMoney(o.deliveryFee, l)}</span></li>`}
        <li class="a-row a-total"><span>${ta(l, "a.o.total")}</span><span>${formatMoney(o.total, l)}</span></li></ul>
    </section>
    <section class="a-card">
      <h2>${ta(l, "a.o.customer")}</h2>
      ${o.payment === "store" ? html`<p><strong>${storeSaleName(o.customerName, l)}</strong></p>` : html`
      <p><strong>${o.customerName}</strong><br><span dir="ltr">+${o.phone}</span></p>
      ${o.kind === "reserve" ? html`<p>${orderTags(o, l)} ${ta(l, "a.o.held_until", { when: fmtDate(o.holdUntil ?? "", l) })}</p>` : html`<p><span class="a-muted">${ta(l, "a.o.address")}:</span> ${o.address}</p>`}`}
      ${o.payState ? html`<p>${orderTags(o, l)} ${o.payState === "paid_demo" ? html`<span class="a-muted">${ta(l, "a.o.paid_demo_note")}</span>` : ""}</p>` : ""}
      ${o.notes ? html`<p><span class="a-muted">${ta(l, "a.o.notes")}:</span> ${o.notes}</p>` : ""}
      <p class="a-muted">${fmtDate(o.createdAt, l)}</p>
      <div class="a-actions">
        ${wa ? html`<a class="a-btn a-green" href="${wa}" target="_blank" rel="noopener">${ta(l, "a.o.whatsapp")}</a>` : ""}
        ${tel ? html`<a class="a-btn a-ghost" href="${tel}">${ta(l, "a.o.call")}</a>` : ""}
      </div>
    </section>
  </div>
  ${o.kind === "reserve" && o.status !== "delivered" && o.status !== "cancelled" ? html`<section class="a-card res-finish">
    <h2>${ta(l, "a.o.res_title")}</h2>
    <p class="a-muted">${ta(l, "a.o.res_help")}</p>
    <form method="post" action="/admin/orders/${o.id}/reserve">${csrfField(ctx)}
      <ul class="a-list">${items.map((i) => html`<li><label class="a-check"><input type="checkbox" name="bought" value="${i.id}"> ${i.name}${i.size || i.color ? ` (${[i.size, colorLabel(i.color, l)].filter(Boolean).join(" / ")})` : ""} ×${i.qty} · ${formatMoney(i.unitPrice * i.qty, l)}</label></li>`)}</ul>
      <div class="a-actions"><button class="a-btn" type="submit" data-confirm-click="${ta(l, "a.o.res_confirm")}">${ta(l, "a.o.res_save")}</button></div>
    </form></section>` : ""}
  <section class="a-card">
    <h2>${ta(l, "a.o.status")}: <span class="a-pill s-${o.status}">${ta(l, `status.${o.status}` as any)}</span></h2>
    ${o.status === "cancelled" ? html`<p class="a-muted">${ta(l, "a.o.cancelled_note")}</p>` : html`
    <form method="post" action="/admin/orders/${o.id}/status" class="a-status">
      ${csrfField(ctx)}
      ${ORDER_STATUSES.filter((s) => s !== o.status && !(s === "cancelled" && isStaff(ctx.session)) && !(o.kind === "reserve" && (s === "out_for_delivery" || s === "delivered")) && !(o.payState === "pending" && s !== "cancelled")).map((s) => html`<button class="a-btn ${s === "cancelled" ? "a-red" : "a-ghost"}" name="status" value="${s}" type="submit" ${s === "cancelled" ? raw(`data-confirm-click="${ta(l, "a.o.confirm_cancel")}"`) : ""}>${ta(l, `status.${s}` as any)}</button>`)}
    </form>`}
  </section>`;
  return adminLayout(ctx, { title: `${ta(l, "a.o.number")} #${o.number}`, body, active: "/admin/orders", flash: flashFrom(ctx) });
});

export const orderStatusUpdate = allowed("orders", (ctx) => {
  if (isStaff(ctx.session) && fstr(ctx.form, "status", 30) === "cancelled") return new Response(ta(ctx.locale, "a.o.staff_cancel"), { status: 403 });
  const status = fstr(ctx.form, "status", 30) as OrderStatus;
  if (!ORDER_STATUSES.includes(status)) return new Response("Invalid status", { status: 400 });
  const id = Number(ctx.params.id);
  // a reservation ends through "what did they buy" (which keeps or returns each piece), not by hand
  if ((status === "out_for_delivery" || status === "delivered") && getStoreOrder(ctx.db, ctx.store.id, id)?.kind === "reserve") return new Response(ta(ctx.locale, "a.o.res_use_form"), { status: 400 });
  const r = withActor(ctx.db, { label: actorLabel(ctx.session) }, () => setOrderStatus(ctx.db, ctx.store.id, id, status));
  if (r === "not_found") return adminNotFound(ctx);
  if (r === "not_allowed") return new Response(ta(ctx.locale, "a.o.not_now"), { status: 400 });
  return redirect(`/admin/orders/${id}?ok=saved`);
});

/** The shopper tried the reserved pieces: record which were bought (none = the reservation is cancelled). Staff may do this too. */
export const reservationFinish = allowed("orders", (ctx) => {
  const id = Number(ctx.params.id);
  const bought = (ctx.form?.getAll("bought") ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const r = finishReservation(ctx.db, ctx.store.id, id, bought, actorLabel(ctx.session));
  if (r === "not_found") return adminNotFound(ctx);
  return redirect(`/admin/orders/${id}?ok=saved`);
});

/** "In-store sale (sara@x.ps)" → the panel's language. */
function storeSaleName(name: string, l: "ar" | "en"): string {
  const who = name.match(/\((.+)\)$/)?.[1] ?? "";
  return ta(l, "a.o.store_sale", { who });
}
