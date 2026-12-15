import { visitorsBody, visitorsCsv } from "./visitors";
// Operator screens for running many stores: the store list with numbers, starting a store from a
// ready-made look or a copy, domains, pause, download/upload to another server, delete, hosting.
import type { Database } from "bun:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFileSync, rmSync } from "node:fs";
import { html, raw, type SafeHtml } from "../../render/html";
import type { SessionInfo } from "../../auth/session";
import { getStoreById } from "../../stores/resolve";
import { createZone, DEFAULT_ZONES } from "../../orders/zones";
import { DEFAULT_THEME, type Store, type Theme } from "../../types";
import { sanitizeTheme } from "../../render/theme";
import { PRESETS } from "../admin/design";
import { LOOKS, lookById } from "../../catalog/looks";
import { lookArt, lookFilter, familyName } from "../../render/looks-ui";
import { salesTotals } from "../../reports/sales";
import { visitTotals } from "../../reports/visits";
import { localToday } from "../../reports/range";
import { money } from "../../reports/format";
import type { Router } from "../../router";
import {
  exportStore, importPackage, copyStore, deleteStore, setStoreStatus, checkDomain, validatePackage, encodePackage, decodePackage,
  TEMPLATE_PARTS, MOVE_PARTS, PackageError, type Parts, type StorePackage,
} from "../../stores/manage";
import { page, redirect, f, op, storeDomains, storeUrl, parseDomains, type OpCtx } from "./shared";
import { PLANS, planLabel, renew, payments, daysLeft, isExpired, type Renewal } from "../../stores/billing";
import { recordPassword, writeStoreInfo, writeStoreBackup, storeFilesDir } from "../../stores/folder";
import { hashPassword } from "../../auth/password";

const notFound = (s: SessionInfo) => page("Not found", html`<p class="a-card">This store doesn't exist any more. <a href="/">Back to stores</a></p>`, 404, s);
const csrfField = (s: SessionInfo) => html`<input type="hidden" name="_csrf" value="${s.csrf}">`;
const serverIp = () => (process.env.SERVER_IP ?? "").trim();
const DOMAIN_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/;
const monthRange = () => { const to = localToday(); return { from: `${to.slice(0, 8)}01`, to }; };
const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;

const statusPill = (st: { status?: string; paidUntil?: string | null }) =>
  st.status === "paused" ? html`<span class="o-pill o-paused">Paused</span>`
  : isExpired(st) ? html`<span class="o-pill o-ended">Plan ended</span>` : html`<span class="o-pill o-live">Live</span>`;
function planLine(st: Store): SafeHtml {
  const d = daysLeft(st);
  if (d == null) return html`<span class="a-muted">${planLabel(st.plan)}</span>`;
  if (d < 0) return html`<span class="o-warn">${planLabel(st.plan)}: ended ${st.paidUntil}</span>`;
  return html`<span class="${d <= 14 ? "o-warn" : "a-muted"}">${planLabel(st.plan)}: paid until ${st.paidUntil}${d <= 14 ? ` (${d} ${d === 1 ? "day" : "days"} left)` : ""}</span>`;
}

function storeTabs(st: Store, current: "details" | "manage" | "preview" | "visitors"): SafeHtml {
  return html`<div class="o-head"><div><h1>${st.name}</h1><p class="a-muted">${st.slug} ${statusPill(st)}</p></div></div>
  <nav class="a-tabs" aria-label="Store">
    <a href="/stores/${st.id}" ${current === "details" ? raw('aria-current="page"') : ""}>Details and look</a>
    <a href="/stores/${st.id}/manage" ${current === "manage" ? raw('aria-current="page"') : ""}>Domains and copies</a>
    <a href="/stores/${st.id}/preview" ${current === "preview" ? raw('aria-current="page"') : ""}>Phone preview</a>
    <a href="/stores/${st.id}/visitors" ${current === "visitors" ? raw('aria-current="page"') : ""}>Visitors</a>
  </nav>`;
}

// ---------- store list ----------
export function storeList(ctx: OpCtx, s: SessionInfo): Response {
  const q = (ctx.url.searchParams.get("q") ?? "").trim().toLowerCase();
  const month = monthRange();
  const rows = (ctx.db.query("SELECT id FROM stores ORDER BY id").all() as any[]).map((r) => {
    const st = getStoreById(ctx.db, r.id)!;
    const domains = storeDomains(ctx.db, st.id);
    const sales = salesTotals(ctx.db, st.id, month);
    const visits = visitTotals(ctx.db, st.id, month).visits;
    const products = (ctx.db.query("SELECT COUNT(*) n FROM products WHERE store_id = ?").get(st.id) as any).n as number;
    const newOrders = (ctx.db.query("SELECT COUNT(*) n FROM orders WHERE store_id = ? AND status = 'new'").get(st.id) as any).n as number;
    return { st, domains, sales, visits, products, newOrders };
  });
  const show = ctx.url.searchParams.get("show") ?? "";
  const soon = (st: Store) => { const d = daysLeft(st); return d != null && d >= 0 && d <= 14; };
  const byShow = (st: Store) => show === "soon" ? soon(st) : show === "ended" ? isExpired(st) : show === "paused" ? st.status === "paused" : true;
  const shown = rows.filter((r) => byShow(r.st) && (!q || [r.st.name, r.st.slug, ...r.domains].some((x) => x.toLowerCase().includes(q))));
  const counts = { soon: rows.filter((r) => soon(r.st)).length, ended: rows.filter((r) => isExpired(r.st)).length, paused: rows.filter((r) => r.st.status === "paused").length };
  const total = rows.reduce((a, r) => ({ sales: a.sales + r.sales.sales, orders: a.orders + r.sales.orders }), { sales: 0, orders: 0 });
  const live = rows.filter((r) => r.st.status !== "paused" && !isExpired(r.st)).length;
  const ok = ctx.url.searchParams.get("ok");

  return page("Stores", html`
  <div class="a-toolbar"><h1>Stores</h1><span class="a-actions"><a class="a-btn a-ghost" href="/stores/import">Upload a store</a><a class="a-btn" href="/stores/new">New store</a></span></div>
  ${ok ? html`<p class="a-flash" role="status">${ok}</p>` : ""}
  <div class="a-stats">
    <div class="a-stat"><span class="a-stat-label">Stores</span><strong>${rows.length}</strong></div>
    <div class="a-stat"><span class="a-stat-label">Live now</span><strong>${live}</strong></div>
    <div class="a-stat"><span class="a-stat-label">Sales this month, all stores</span><strong>${money(total.sales)}</strong></div>
    <div class="a-stat"><span class="a-stat-label">Orders this month</span><strong>${total.orders}</strong></div>
  </div>
  <nav class="o-chips" aria-label="Show">
    ${[["", `All (${rows.length})`], ["soon", `Plan ends in 14 days (${counts.soon})`], ["ended", `Plan ended (${counts.ended})`], ["paused", `Paused (${counts.paused})`]].map(([k, label]) =>
      html`<a href="/${k ? `?show=${k}` : ""}" class="o-chip" ${show === k ? raw('aria-current="true"') : ""}>${label}</a>`)}
  </nav>
  ${rows.length > 3 || q ? html`<form class="o-search" role="search" method="get" action="/"><label class="a-field"><span>Find a store</span><input type="search" name="q" value="${q}" placeholder="Name, short id or domain"></label><button class="a-btn a-ghost" type="submit">Search</button>${q ? html`<a href="/">Show all</a>` : ""}</form>` : ""}
  ${shown.length ? html`<ul class="o-stores">${shown.map(({ st, domains, sales, visits, products, newOrders }) => html`
    <li class="a-card o-store">
      <div class="o-store-top">
        <span class="o-swatch" style="${raw(`--p:${st.theme.primary};--a:${st.theme.accent};--b:${st.theme.bg}`)}" aria-hidden="true"></span>
        <div class="o-store-name"><strong>${st.name}</strong> ${statusPill(st)}<br><span class="a-muted" dir="ltr">${domains[0] ?? `${st.slug}.localhost`}${domains.length > 1 ? ` +${domains.length - 1}` : ""}</span><br><small>${planLine(st)}</small></div>
      </div>
      <dl class="o-nums">
        <div><dt>Sales this month</dt><dd>${money(sales.sales)}</dd></div>
        <div><dt>Orders this month</dt><dd>${sales.orders}${newOrders ? html` <span class="a-badge" title="New orders waiting">${newOrders} new</span>` : ""}</dd></div>
        <div><dt>Visitors this month</dt><dd>${visits.toLocaleString("en")} <a class="a-link" href="/stores/${st.id}/visitors">See each visit</a></dd></div>
        <div><dt>Products</dt><dd>${products}</dd></div>
      </dl>
      <div class="o-store-actions">
        <a class="a-btn a-ghost" href="${storeUrl(ctx.db, st, "/")}" target="_blank" rel="noopener">View shop</a>
        <a class="a-btn a-ghost" href="/stores/${st.id}">Edit</a>
        <a class="a-btn a-ghost" href="/stores/${st.id}/manage">Plan, domains, logins</a>
        <a class="a-btn a-ghost" href="/stores/${st.id}/preview">Phone preview</a>
        <form method="post" action="/stores/${st.id}/impersonate">${csrfField(s)}<button class="a-btn" type="submit">Open panel</button></form>
      </div>
    </li>`)}</ul>`
    : html`<p class="a-card a-muted">${q || show ? "No store matches." : "No stores yet. Make the first one with New store."}</p>`}`, 200, s);
}

// ---------- new store: where to start from ----------
const PART_LABELS: [keyof Parts, string, string][] = [
  ["design", "Look", "colours, fonts, logo, icons, home page layout"],
  ["pages", "Page texts and photos", "home banners, about, contact and other page texts"],
  ["catalog", "Sections and products", "with sizes, stock and photos"],
  ["zones", "Delivery areas and fees", ""],
  ["codes", "Discount codes", ""],
];

export function newStoreStart(db: Database, values: Record<string, string>, from: string | null): SafeHtml {
  const stores = db.query("SELECT id, name FROM stores ORDER BY name").all() as any[];
  const start = values.start ?? (from ? `copy:${from}` : "blank");
  const isCopy = start.startsWith("copy:");
  const checked = (k: string) => (values.start === undefined || values[`p_${k}`] ? raw("checked") : "");
  return html`<section class="a-card" data-start>
    <h2>Start from</h2>
    <div class="o-starts">
      <label class="o-start"><input type="radio" name="start" value="blank" ${start === "blank" ? raw("checked") : ""}><span><strong>Blank store</strong><small>Pick the colours and fonts yourself below.</small></span></label>
      ${stores.length ? html`<label class="o-start o-start-copy"><input type="radio" name="start" value="copy" ${isCopy ? raw("checked") : ""} data-copy-radio>
        <span><strong>Copy a store</strong><select name="copyFrom" aria-label="Store to copy">${stores.map((x) => html`<option value="${x.id}" ${start === `copy:${x.id}` ? raw("selected") : ""}>${x.name}</option>`)}</select></span></label>` : ""}
    </div>
    <h3 class="o-looks-title">Or start from a ready-made look (${LOOKS.length})</h3>
    ${lookFilter("en", "start")}
    <div class="look-grid" data-looks="start">${LOOKS.map((p) => html`<label class="look-card" data-family="${p.family}"><input type="radio" name="start" value="look:${p.id}" ${start === `look:${p.id}` ? raw("checked") : ""}>
      ${lookArt(p, "en")}<strong>${p.en}</strong><small>${familyName(p, "en")}</small></label>`)}</div>
    ${stores.length ? html`<fieldset class="o-parts" data-copy-parts>
      <legend>What to copy <small class="a-muted">(orders, customers, messages, staff logins, phone numbers and alert keys are never copied)</small></legend>
      ${PART_LABELS.map(([k, label, hint]) => html`<label class="a-check"><input type="checkbox" name="p_${k}" value="1" ${checked(k)}> <span>${label}${hint ? html` <small class="a-muted">${hint}</small>` : ""}</span></label>`)}
    </fieldset>` : ""}
  </section>`;
}

/** Works out which start the form asked for: "blank", "preset:N" or "copy:ID". */
function readStart(fd: FormData | null): string {
  const st = f(fd, "start", 40);
  if (st === "copy") return `copy:${f(fd, "copyFrom", 12)}`;
  return st || "blank";
}

/** Theme of the chosen ready-made look, or null when the form didn't pick one. */
export function presetTheme(fd: FormData | null): Theme | null {
  const start = readStart(fd);
  const p = start.startsWith("look:") ? lookById(start.slice(5)) : start.startsWith("preset:") ? PRESETS[Number(start.slice(7))] : null;
  return p ? sanitizeTheme({ ...DEFAULT_THEME, ...p.theme } as Partial<Theme>) : null;
}

/** Creates the store when the form asked for a copy. Returns the new id, an error for the form, or null (not a copy). */
export function applyCopy(db: Database, fd: FormData | null, o: { slug: string; name: string; defaultLocale: string; ownerEmail: string; passwordHash: string; theme: Theme }): number | string | null {
  const start = readStart(fd);
  if (!start.startsWith("copy:")) return null;
  const src = getStoreById(db, Number(start.slice(5)));
  if (!src) return "The store to copy doesn't exist any more.";
  const parts: Parts = { ...TEMPLATE_PARTS };
  for (const [k] of PART_LABELS) parts[k] = !!f(fd, `p_${k}`, 2);
  try {
    const id = copyStore(db, src.id, { slug: o.slug, name: o.name, defaultLocale: o.defaultLocale, ownerEmail: o.ownerEmail, passwordHash: o.passwordHash, parts });
    if (!parts.design) db.query("UPDATE stores SET theme_json = ? WHERE id = ?").run(JSON.stringify(o.theme), id);
    if (!parts.zones) for (const z of DEFAULT_ZONES) createZone(db, id, z);
    return id;
  } catch (e) {
    if (e instanceof PackageError) return e.message;
    throw e;
  }
}

// ---------- manage page ----------
async function managePage(ctx: OpCtx, s: SessionInfo, st: Store, opts: { error?: string; status?: number } = {}): Promise<Response> {
  const domains = storeDomains(ctx.db, st.id);
  const ip = serverIp();
  const checks = ctx.url.searchParams.get("check") ? await Promise.all(domains.map((d) => checkDomain(d, ip))) : null;
  const counts = ctx.db.query(`SELECT (SELECT COUNT(*) FROM products WHERE store_id = ?1) products, (SELECT COUNT(*) FROM orders WHERE store_id = ?1) orders,
    (SELECT COUNT(*) FROM users WHERE store_id = ?1) users, (SELECT COUNT(*) FROM messages WHERE store_id = ?1) messages`).get(st.id) as any;
  const ok = ctx.url.searchParams.get("ok");
  const dnsLine = (d: string) => {
    const c = checks?.find((x) => x.domain === d);
    if (!c) return "";
    const text = {
      ok: "Points to this server. HTTPS starts on the first visit.",
      cloudflare: "Points to Cloudflare. Make sure it's also added as a public hostname on your Cloudflare tunnel (see docs/CLOUDFLARE.md).",
      elsewhere: `Points to ${c.ips.join(", ")}, not to this server (${ip}). Change the A record.`,
      missing: "Not set up yet: no A record found.",
      unknown: `Points to ${c.ips.join(", ") || "nothing"}. Set SERVER_IP on the server so this page can tell if that's right.`,
      error: "Couldn't check right now. Try again in a minute.",
    }[c.state];
    return html`<small class="o-dns o-dns-${c.state}">${text}</small>`;
  };

  return page(`${st.name}: domains and copies`, html`
  ${storeTabs(st, "manage")}
  ${ok ? html`<p class="a-flash" role="status">${ok}</p>` : ""}
  ${opts.error ? html`<p class="a-error" role="alert">${opts.error}</p>` : ""}

  <section class="a-card">
    <h2>Shop status</h2>
    ${st.status === "paused"
      ? html`<p>The shop is <strong>paused</strong>. Everything is stopped: shoppers see a "we'll be back soon" page, and the owner and staff can't log in or use the control panel or the AI connection. Only you can still open its panel from here. Nothing is deleted.</p>
        <form method="post" action="/stores/${st.id}/status">${csrfField(s)}<input type="hidden" name="status" value="live"><button class="a-btn" type="submit">Open the shop again</button></form>`
      : html`<p>The shop is <strong>live</strong>. Pausing it stops everything: the shop, the owner's and staff panels and the AI connection (useful when a client stops paying). Nothing is deleted.</p>
        <form method="post" action="/stores/${st.id}/status">${csrfField(s)}<input type="hidden" name="status" value="paused"><button class="a-btn a-ghost" type="submit">Pause the shop</button></form>`}
  </section>

  ${billingCard(ctx, s, st)}
  ${loginsCard(ctx, s, st)}

  <section class="a-card">
    <div class="a-toolbar"><h2>Domains</h2>${domains.length ? html`<a class="a-btn a-ghost" href="/stores/${st.id}/manage?check=1#domains">Check DNS</a>` : ""}</div>
    <p class="a-muted" id="domains">The first domain is the main one: links in alerts and the "View shop" button use it. ${ip ? html`At the domain company, add an <strong>A record</strong> for each domain pointing to <code>${ip}</code>.` : html`At the domain company, add an <strong>A record</strong> pointing to this server's IP address (see <a href="/hosting">Hosting</a>).`}</p>
    ${domains.length ? html`<ul class="o-domains">${domains.map((d, i) => html`<li>
      <span><strong dir="ltr">${d}</strong> ${i === 0 ? html`<span class="o-pill o-live">Main</span>` : ""} <a href="https://${d}" target="_blank" rel="noopener" class="a-muted">open</a><br>${dnsLine(d)}</span>
      <span class="a-actions">
        ${i > 0 ? html`<form method="post" action="/stores/${st.id}/domains/main">${csrfField(s)}<input type="hidden" name="domain" value="${d}"><button class="a-btn a-ghost" type="submit">Make main</button></form>` : ""}
        <form method="post" action="/stores/${st.id}/domains/remove">${csrfField(s)}<input type="hidden" name="domain" value="${d}"><button class="a-btn a-ghost" type="submit" aria-label="Remove ${d}">Remove</button></form>
      </span></li>`)}</ul>` : html`<p>No domain yet. While testing, the shop opens at <code>${st.slug}.localhost</code>.</p>`}
    <form method="post" action="/stores/${st.id}/domains" class="o-inline">${csrfField(s)}
      <label class="a-field"><span>Add a domain</span><input name="domain" required placeholder="myshop.com" dir="ltr" autocomplete="off"></label>
      <button class="a-btn" type="submit">Add</button>
    </form>
  </section>

  <section class="a-card">
    <h2>Copy or move this store</h2>
    <div class="o-moves">
      <div><h3>Make a new store from this one</h3><p class="a-muted">Same look, pages and products for a new client. You choose what to copy. No orders, customers or phone numbers.</p><a class="a-btn" href="/stores/new?from=${st.id}">Copy as a new store</a></div>
      <div><h3>Move to another server</h3><p class="a-muted">One file with everything: products, photos, orders, messages, logins, domains and settings. Upload it on the other server's operator panel under Upload a store.</p><a class="a-btn a-ghost" href="/stores/${st.id}/export?kind=move" download>Download the whole store</a></div>
      <div><h3>Save as a template</h3><p class="a-muted">Look, pages, sections, products, delivery areas and discount codes. Safe to give away: no customer data or keys.</p><a class="a-btn a-ghost" href="/stores/${st.id}/export?kind=template" download>Download as a template</a></div>
    </div>
  </section>

  <section class="a-card">
    <h2>Limits</h2>
    <form method="post" action="/stores/${st.id}/limits" class="o-inline">${csrfField(s)}
      <label class="a-field"><span>Pages the owner can have</span><select name="pageLimit">${PAGE_LIMITS.map((n) => html`<option value="${n}" ${st.pageLimit === n ? raw("selected") : ""}>${n} pages</option>`)}</select></label>
      <button class="a-btn a-ghost" type="submit">Save</button>
    </form>
  </section>

  <section class="a-card">
    <h2>Store folder</h2>
    <p class="a-muted">Links, plan and logins in <code>${join(storeFilesDir(), st.slug)}</code>, with every password as it was set, and the whole store as one file you can upload anywhere.</p>
    <form method="post" action="/stores/${st.id}/folder">${csrfField(s)}<button class="a-btn a-ghost" type="submit">Update store folder</button></form>
  </section>

  <section class="a-card o-danger">
    <h2>Delete this store</h2>
    <p>This deletes the shop for good: ${plural(counts.products, "product", "products")}, ${plural(counts.orders, "order", "orders")}, ${plural(counts.messages, "message", "messages")}, ${plural(counts.users, "login", "logins")}, all photos and its domains. It can't be undone. Download the whole store first if you might need it.</p>
    <form method="post" action="/stores/${st.id}/delete" class="o-inline">${csrfField(s)}
      <label class="a-field"><span>Type <strong>${st.slug}</strong> to confirm</span><input name="confirm" required autocomplete="off" dir="ltr" pattern="${st.slug}"></label>
      <button class="a-btn o-btn-danger" type="submit">Delete store</button>
    </form>
  </section>`, opts.status ?? 200, s);
}

const PAGE_LIMITS = [10, 20, 50, 100];

function billingCard(ctx: OpCtx, s: SessionInfo, st: Store): SafeHtml {
  const list = payments(ctx.db, st.id);
  return html`<section class="a-card" id="billing">
    <h2>Plan and payments</h2>
    <p>${planLine(st)}. ${isExpired(st) ? html`<strong>The shop is closed until you renew.</strong>` : ""}</p>
    <form method="post" action="/stores/${st.id}/billing" class="o-renew">${csrfField(s)}
      <label class="a-field"><span>Renew</span><select name="period" data-renew>
        <option value="month">Add 1 month</option><option value="year" selected>Add 1 year</option><option value="2year">Add 2 years</option>
        <option value="date">Set the end date</option><option value="none">No end date</option></select></label>
      <label class="a-field" data-until><span>End date</span><input type="date" name="until" value="${st.paidUntil ?? ""}"></label>
      <label class="a-field"><span>Amount paid (₪)</span><input name="amount" inputmode="decimal" placeholder="0" dir="ltr"></label>
      <label class="a-field"><span>Note</span><input name="note" maxlength="200" placeholder="Cash, bank transfer…"></label>
      <button class="a-btn" type="submit">Save</button>
    </form>
    ${list.length ? html`<div class="a-table-wrap"><table class="o-table"><thead><tr><th>Date</th><th>What</th><th>Amount</th><th>Paid until</th><th>Note</th></tr></thead><tbody>
      ${list.map((p) => html`<tr><td>${p.createdAt.slice(0, 10)}</td><td>${({ month: "1 month", year: "1 year", "2year": "2 years", date: "End date set", none: "No end date" } as Record<string, string>)[p.period] ?? p.period}</td><td>${p.amount ? money(p.amount) : "—"}</td><td>${p.paidUntil ?? "no end"}</td><td>${p.note}</td></tr>`)}
    </tbody></table></div>` : ""}
  </section>`;
}

function loginsCard(ctx: OpCtx, s: SessionInfo, st: Store): SafeHtml {
  const users = ctx.db.query("SELECT id, email, access FROM users WHERE store_id = ? ORDER BY access, id").all(st.id) as any[];
  return html`<section class="a-card" id="logins">
    <h2>Logins</h2>
    <p class="a-muted">Owners see and change everything in their shop. Staff add pieces, update stock and handle orders. New passwords are also saved in the store folder.</p>
    <ul class="o-domains">${users.map((u) => html`<li>
      <span><strong dir="ltr">${u.email}</strong> <span class="o-pill ${u.access === "staff" ? "o-paused" : "o-live"}">${u.access === "staff" ? "Staff" : "Owner"}</span></span>
      <span class="a-actions">
        <form method="post" action="/stores/${st.id}/logins/${u.id}/password" class="o-inline o-tight">${csrfField(s)}<input name="password" minlength="8" required placeholder="New password" aria-label="New password for ${u.email}" autocomplete="off" dir="ltr"><button class="a-btn a-ghost" type="submit">Set password</button></form>
        <form method="post" action="/stores/${st.id}/logins/${u.id}/remove" data-confirm="Remove ${u.email}?">${csrfField(s)}<button class="a-btn a-ghost" type="submit" aria-label="Remove ${u.email}">Remove</button></form>
      </span></li>`)}</ul>
    <form method="post" action="/stores/${st.id}/logins" class="o-inline">${csrfField(s)}
      <label class="a-field"><span>Email</span><input name="email" type="email" required dir="ltr" autocomplete="off"></label>
      <label class="a-field"><span>Password</span><input name="password" minlength="8" required dir="ltr" autocomplete="off"></label>
      <label class="a-field"><span>Type</span><select name="access"><option value="staff">Staff</option><option value="full">Owner</option></select></label>
      <button class="a-btn" type="submit">Add login</button>
    </form>
  </section>`;
}

function previewPage(ctx: OpCtx, s: SessionInfo, st: Store): Response {
  return page(`${st.name}: phone preview`, html`${storeTabs(st, "preview")}
  <section class="a-card pv-open">
    <h2>See ${st.name} on a phone, tablet or computer</h2>
    <p>The preview opens inside this shop's own control panel, so everything works exactly as for a customer: menus, language, the bag and checkout.</p>
    <form method="post" action="/stores/${st.id}/impersonate">${csrfField(s)}<input type="hidden" name="next" value="/admin/preview"><button class="a-btn" type="submit">Open the phone preview</button></form>
    <p class="a-muted">You can also send the owner there: Phone preview is in their panel's menu.</p>
  </section>`, 200, s);
}

const PV_TEXT = {
  en: { group: "Screen size", phone: "Phone", tablet: "Tablet", computer: "Computer", open: "Open in a new tab", title: "Shop preview",
    note: "Everything works inside the frame: menus, product pages, the bag and checkout. Orders placed here are real orders in this shop." },
  ar: { group: "حجم الشاشة", phone: "هاتف", tablet: "جهاز لوحي", computer: "حاسوب", open: "فتح في نافذة جديدة", title: "معاينة المتجر",
    note: "كل شيء يعمل داخل الإطار: القوائم وصفحات القطع والسلة وإتمام الطلب. الطلبات التي تُرسل من هنا طلبات حقيقية في هذا المتجر." },
};
/** The shop inside a phone, tablet or computer frame. Fully clickable. */
export function devicePreview(url: string, l: "ar" | "en" = "en"): SafeHtml {
  const t = PV_TEXT[l];
  return html`<section class="pv" data-device-preview>
    <div class="pv-bar" role="group" aria-label="${t.group}">
      <button type="button" class="pv-btn" data-w="390" data-h="844" aria-pressed="true">${t.phone}</button>
      <button type="button" class="pv-btn" data-w="820" data-h="1180" aria-pressed="false">${t.tablet}</button>
      <button type="button" class="pv-btn" data-w="1366" data-h="860" aria-pressed="false">${t.computer}</button>
      <span class="pv-lang"><button type="button" class="pv-btn" data-lang="ar" lang="ar">العربية</button><button type="button" class="pv-btn" data-lang="en" lang="en">English</button></span>
      <a class="a-btn a-ghost" href="${url}" target="_blank" rel="noopener">${t.open}</a>
    </div>
    <div class="pv-stage"><div class="pv-device" style="--w:390;--h:844"><iframe src="${url}" title="${t.title}"></iframe></div></div>
    <p class="a-muted pv-note">${t.note}</p>
  </section>`;
}

// ---------- upload a store ----------
function importForm(s: SessionInfo, v: Record<string, string> = {}, error?: string, status = 200): Response {
  return page("Upload a store", html`<h1>Upload a store</h1>
  <p class="a-muted">Use a file downloaded from any operator panel (Domains and copies → Download). A whole-store file brings its logins and orders with it; a template needs a new owner login.</p>
  ${error ? html`<p class="a-error" role="alert">${error}</p>` : ""}
  <form method="post" action="/stores/import" enctype="multipart/form-data" class="a-form">${csrfField(s)}
    <section class="a-card"><div class="a-grid2">
      <label class="a-field o-wide"><span>Store file (.store, up to 2 GB)</span><input type="file" name="file" accept=".store" required></label>
      <label class="a-field"><span>Store name</span><input name="name" value="${v.name ?? ""}" placeholder="Leave empty to keep the file's name"></label>
      <label class="a-field"><span>Short id</span><input name="slug" value="${v.slug ?? ""}" pattern="[a-z0-9\\-]+" placeholder="Leave empty to keep the file's id" dir="ltr"></label>
      <label class="a-field"><span>Owner email (templates only)</span><input name="ownerEmail" type="email" value="${v.ownerEmail ?? ""}" dir="ltr"></label>
      <label class="a-field"><span>Owner password (templates only)</span><input name="ownerPassword" type="text" autocomplete="off" dir="ltr"></label>
    </div></section>
    <div class="a-actions"><button class="a-btn" type="submit">Upload and create the store</button></div>
  </form>`, status, s);
}

async function importSubmit(ctx: OpCtx, s: SessionInfo, fd: FormData | null): Promise<Response> {
  const v = { name: f(fd, "name", 120), slug: f(fd, "slug", 41).toLowerCase(), ownerEmail: f(fd, "ownerEmail", 200).toLowerCase() };
  const fail = (m: string) => importForm(s, v, m, 400);
  const file = fd?.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("Choose the store file.");
  let pkg: StorePackage;
  try {
    pkg = decodePackage(new Uint8Array(await file.arrayBuffer()));
    validatePackage(pkg);
  } catch (e) {
    return fail(e instanceof PackageError ? e.message : "This file isn't a store package from this system.");
  }
  const password = f(fd, "ownerPassword", 200);
  if (password && password.length < 8) return fail("The owner password must be at least 8 characters.");
  try {
    const id = importPackage(ctx.db, pkg, {
      slug: v.slug || pkg.source.slug, name: v.name || pkg.store.name || pkg.source.name,
      ownerEmail: v.ownerEmail || undefined, passwordHash: password ? await Bun.password.hash(password, { algorithm: "argon2id" }) : undefined,
    });
    return redirect(`/stores/${id}/manage?ok=${encodeURIComponent("Store uploaded. Add its domain below, then point the domain to this server.")}`);
  } catch (e) {
    if (e instanceof PackageError) return fail(e.message);
    throw e;
  }
}

// ---------- hosting ----------
function hostingPage(ctx: OpCtx, s: SessionInfo): Response {
  const ip = serverIp();
  const opHost = process.env.OPERATOR_HOST ?? "admin.localhost";
  const rows = (ctx.db.query("SELECT d.domain, s.name, s.id FROM store_domains d JOIN stores s ON s.id = d.store_id ORDER BY s.name, d.rowid").all() as any[]);
  const ipText = ip || "YOUR-SERVER-IP";
  return page("Hosting", html`<h1>Hosting</h1>
  <section class="a-card">
    <h2>This server</h2>
    <dl class="o-facts">
      <div><dt>Server IP address</dt><dd>${process.env.BEHIND_CLOUDFLARE === "1" ? html`Behind a Cloudflare tunnel: shop domains point to Cloudflare, not to an IP address.` : ip ? html`<code>${ip}</code>` : html`Not set. Add <code>SERVER_IP=1.2.3.4</code> to <code>/opt/storefront/.env</code> and restart, so DNS checks can tell if a domain is right.`}</dd></div>
      <div><dt>Operator panel</dt><dd><code>${opHost}</code></dd></div>
      <div><dt>Stores</dt><dd>${(ctx.db.query("SELECT COUNT(*) n FROM stores").get() as any).n}</dd></div>
    </dl>
  </section>
  <section class="a-card">
    <h2>Put a store on its domain</h2>
    <ol class="o-steps">
      <li>Add the domain to the store: Stores → the store → <strong>Domains and copies</strong>.</li>
      <li>At the company where the domain was bought, add these DNS records:
        <table class="o-table"><thead><tr><th>Type</th><th>Name</th><th>Value</th></tr></thead><tbody>
          <tr><td>A record</td><td><code>@</code></td><td><code>${ipText}</code></td></tr>
          <tr><td>A record</td><td><code>www</code></td><td><code>${ipText}</code></td></tr>
        </tbody></table></li>
      <li>Wait for DNS (usually minutes, sometimes a few hours), then press <strong>Check DNS</strong> on the store's page.</li>
      <li>Open the domain. The secure padlock (HTTPS) is set up by itself on the first visit.</li>
    </ol>
  </section>
  ${rows.length ? html`<section class="a-card"><h2>All domains on this server</h2><table class="o-table"><thead><tr><th>Domain</th><th>Store</th><th>DNS record</th></tr></thead><tbody>
    ${rows.map((r) => html`<tr><td dir="ltr">${r.domain}</td><td><a href="/stores/${r.id}/manage">${r.name}</a></td><td><code>A ${r.domain} → ${ipText}</code></td></tr>`)}
  </tbody></table></section>` : ""}
  <section class="a-card">
    <h2>Move to a new server</h2>
    <ol class="o-steps">
      <li>Set up the new server with <code>docs/DEPLOY.md</code> (about 20 minutes).</li>
      <li>On this panel, open each store → <strong>Download the whole store</strong>. On the new server's panel → <strong>Upload a store</strong>.</li>
      <li>Change each domain's A record to the new server's IP. Pause the store on the old server so no orders land there.</li>
    </ol>
  </section>
  <section class="a-card">
    <h2>Backup</h2>
    <p>The server makes a backup every night if <code>deploy/backup.sh</code> is installed. You can also download the database now. It holds every store's products, orders and settings; photos are in the <code>uploads</code> folder, and each store's photos are inside its own download.</p>
    <a class="a-btn a-ghost" href="/backup.db" download>Download the database</a>
  </section>`, 200, s);
}

function backupDb(db: Database): Response {
  const file = join(tmpdir(), `storefront-backup-${crypto.randomUUID()}.db`);
  try {
    db.exec(`VACUUM INTO '${file}'`);
    const bytes = readFileSync(file);
    return new Response(bytes, { headers: { "content-type": "application/vnd.sqlite3", "content-disposition": `attachment; filename="storefront-${localToday()}.db"`, "cache-control": "no-store" } });
  } finally {
    rmSync(file, { force: true });
  }
}

// ---------- routes ----------
export function registerManage(r: Router) {
  const wrap = (h: (c: OpCtx) => Response | Promise<Response>) => (c: any) => h(c);
  const withStore = (h: (ctx: OpCtx, s: SessionInfo, fd: FormData | null, st: Store) => Response | Promise<Response>) =>
    wrap(op((ctx, s, fd) => { const st = getStoreById(ctx.db, Number(ctx.params.id)); return st ? h(ctx, s, fd, st) : notFound(s); }));
  const back = (st: Store, msg: string) => redirect(`/stores/${st.id}/manage?ok=${encodeURIComponent(msg)}`);

  r.get("/stores/:id/visitors", withStore((ctx, s, _fd, st) => page(`${st.name}: visitors`, html`${storeTabs(st, "visitors")}${visitorsBody(ctx.db, st, ctx.url, `/stores/${st.id}/visitors`)}`, 200, s)));
  r.get("/stores/:id/visitors.csv", withStore((ctx, _s, _fd, st) => visitorsCsv(ctx.db, st, ctx.url)));
  r.get("/stores/import", wrap(op((_ctx, s) => importForm(s))));
  r.post("/stores/import", wrap(op((ctx, s, fd) => importSubmit(ctx, s, fd))));
  r.get("/hosting", wrap(op((ctx, s) => hostingPage(ctx, s))));
  r.get("/backup.db", wrap(op((ctx) => backupDb(ctx.db))));

  r.get("/stores/:id/manage", withStore((ctx, s, _fd, st) => managePage(ctx, s, st)));
  r.get("/stores/:id/preview", withStore((ctx, s, _fd, st) => previewPage(ctx, s, st)));
  r.post("/stores/:id/billing", withStore((ctx, s, fd, st) => {
    const period = f(fd, "period", 10) as Renewal["period"];
    if (!["month", "year", "2year", "date", "none"].includes(period)) return back(st, "Choose how to renew.");
    const amount = Number(f(fd, "amount", 20).replace(/[^\d.]/g, "")) || 0;
    try {
      const until = renew(ctx.db, st.id, { period, until: f(fd, "until", 10), amount: Math.round(amount * 100), note: f(fd, "note", 200) });
      writeStoreInfo(ctx.db, st.id);
      return back(st, until ? `Paid until ${until}.` : "The plan has no end date now.");
    } catch {
      return managePage(ctx, s, st, { error: "Pick an end date.", status: 400 });
    }
  }));
  r.post("/stores/:id/limits", withStore((ctx, _s, fd, st) => {
    const n = Number(f(fd, "pageLimit", 4));
    if (PAGE_LIMITS.includes(n)) ctx.db.query("UPDATE stores SET page_limit = ? WHERE id = ?").run(n, st.id);
    return back(st, `The shop can have up to ${getStoreById(ctx.db, st.id)!.pageLimit} pages.`);
  }));
  r.post("/stores/:id/logins", withStore(async (ctx, s, fd, st) => {
    const email = f(fd, "email", 200).toLowerCase(), password = f(fd, "password", 200);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return managePage(ctx, s, st, { error: "Write a valid email.", status: 400 });
    if (password.length < 8) return managePage(ctx, s, st, { error: "Passwords need at least 8 characters.", status: 400 });
    if (ctx.db.query("SELECT 1 FROM users WHERE email = ?").get(email)) return managePage(ctx, s, st, { error: `${email} already has a login on this server.`, status: 400 });
    const access = f(fd, "access", 6) === "full" ? "full" : "staff";
    ctx.db.query("INSERT INTO users (store_id, email, password_hash, role, access) VALUES (?, ?, ?, 'owner', ?)").run(st.id, email, await hashPassword(password), access);
    recordPassword(st.slug, email, password, `${access === "staff" ? "staff" : "owner"}, added by the operator`);
    writeStoreInfo(ctx.db, st.id);
    return back(st, `Added ${email}.`);
  }));
  r.post("/stores/:id/logins/:uid/password", withStore(async (ctx, s, fd, st) => {
    const u = ctx.db.query("SELECT id, email FROM users WHERE id = ? AND store_id = ?").get(Number(ctx.params.uid), st.id) as any;
    if (!u) return back(st, "That login isn't on this store.");
    const password = f(fd, "password", 200);
    if (password.length < 8) return managePage(ctx, s, st, { error: "Passwords need at least 8 characters.", status: 400 });
    ctx.db.query("UPDATE users SET password_hash = ? WHERE id = ?").run(await hashPassword(password), u.id);
    ctx.db.query("DELETE FROM sessions WHERE user_id = ?").run(u.id);
    recordPassword(st.slug, u.email, password, "changed by the operator");
    return back(st, `New password set for ${u.email}. They were logged out everywhere.`);
  }));
  r.post("/stores/:id/logins/:uid/remove", withStore((ctx, s, _fd, st) => {
    const u = ctx.db.query("SELECT id, email, access FROM users WHERE id = ? AND store_id = ?").get(Number(ctx.params.uid), st.id) as any;
    if (!u) return back(st, "That login isn't on this store.");
    const owners = (ctx.db.query("SELECT COUNT(*) n FROM users WHERE store_id = ? AND access = 'full'").get(st.id) as any).n;
    if (u.access === "full" && owners <= 1) return managePage(ctx, s, st, { error: "A shop needs at least one owner login. Add another owner first.", status: 400 });
    ctx.db.query("DELETE FROM users WHERE id = ?").run(u.id);
    writeStoreInfo(ctx.db, st.id);
    return back(st, `Removed ${u.email}.`);
  }));
  r.post("/stores/:id/folder", withStore(async (ctx, _s, _fd, st) => {
    writeStoreInfo(ctx.db, st.id);
    const file = await writeStoreBackup(ctx.db, st.id);
    return back(st, file ? `Store folder updated: ${file}` : "Couldn't write the store folder. Check that the folder exists and isn't read-only.");
  }));
  r.post("/stores/:id/status", withStore((ctx, _s, fd, st) => {
    const status = f(fd, "status", 10) === "paused" ? "paused" : "live";
    setStoreStatus(ctx.db, st.id, status);
    return back(st, status === "paused" ? "Shop paused. The shop, its owner and staff panels and its AI connection are all stopped." : "Shop is live again.");
  }));
  r.post("/stores/:id/delete", withStore((ctx, s, fd, st) => {
    if (f(fd, "confirm", 60) !== st.slug) return managePage(ctx, s, st, { error: `To delete, type the short id "${st.slug}" exactly.`, status: 400 });
    deleteStore(ctx.db, st.id);
    return redirect(`/?ok=${encodeURIComponent(`Deleted ${st.name}.`)}`);
  }));
  r.get("/stores/:id/export", withStore((ctx, _s, _fd, st) => {
    const kind = ctx.url.searchParams.get("kind") === "template" ? "template" : "move";
    const pkg = exportStore(ctx.db, st.id, kind === "move" ? MOVE_PARTS : TEMPLATE_PARTS);
    return new Response(encodePackage(pkg), { headers: {
      "content-type": "application/octet-stream", "cache-control": "no-store",
      "content-disposition": `attachment; filename="${st.slug}-${kind === "move" ? "whole-store" : "template"}-${localToday()}.store"`,
    } });
  }));
  r.post("/stores/:id/domains", withStore((ctx, s, fd, st) => {
    const [d] = parseDomains(f(fd, "domain", 300)).map((x) => x.replace(/^www\./, ""));
    if (!d || !DOMAIN_RE.test(d)) return managePage(ctx, s, st, { error: "That doesn't look like a domain. Write it like myshop.com", status: 400 });
    const taken = ctx.db.query("SELECT store_id FROM store_domains WHERE domain = ?").get(d) as any;
    if (taken && taken.store_id !== st.id) return managePage(ctx, s, st, { error: `The domain ${d} is already used by another store.`, status: 400 });
    if (!taken) ctx.db.query("INSERT INTO store_domains (domain, store_id) VALUES (?, ?)").run(d, st.id);
    return back(st, `Added ${d}. Now point its A record to this server.`);
  }));
  r.post("/stores/:id/domains/main", withStore((ctx, _s, fd, st) => {
    const d = f(fd, "domain", 300);
    const list = storeDomains(ctx.db, st.id);
    if (!list.includes(d)) return back(st, "That domain isn't on this store.");
    ctx.db.transaction(() => {
      ctx.db.query("DELETE FROM store_domains WHERE store_id = ?").run(st.id);
      for (const x of [d, ...list.filter((x) => x !== d)]) ctx.db.query("INSERT INTO store_domains (domain, store_id) VALUES (?, ?)").run(x, st.id);
    })();
    return back(st, `${d} is now the main domain.`);
  }));
  r.post("/stores/:id/domains/remove", withStore((ctx, _s, fd, st) => {
    const d = f(fd, "domain", 300);
    ctx.db.query("DELETE FROM store_domains WHERE store_id = ? AND domain = ?").run(st.id, d);
    return back(st, `Removed ${d}.`);
  }));
}

export { storeTabs };
