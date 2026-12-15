import { daysLeft } from "../../stores/billing";
import { assetVersion } from "../../render/assets";
import { html, raw, render, type SafeHtml } from "../../render/html";
import { icons } from "../../render/icons";
import { ta, type AdminKey } from "../../i18n/admin";
import { dir } from "../../i18n/index";
import { checkCsrf } from "../../auth/csrf";
import { isStaff, requireOwner, requireTeam, requirePerm, can, type StaffPerm } from "../../auth/guards";
import type { SessionInfo } from "../../auth/session";
import { readForm, type Ctx } from "../context";
import type { Locale } from "../../types";

export type AdminCtx = Ctx & { session: SessionInfo; form: FormData | null };
export type AdminHandler = (ctx: AdminCtx) => Response | Promise<Response>;

/** Wraps an admin handler: requires the store's owner (or impersonating operator) and a valid CSRF token on POST. */
export function owner(handler: AdminHandler) {
  return guarded(handler, requireOwner);
}

/** Like owner(), but staff logins are allowed too (products, photos, prices, stock). */
export function team(handler: AdminHandler) {
  return guarded(handler, requireTeam);
}

/** Owners, and staff the owner allowed to do `perm` (orders, in-store sales). */
export function allowed(perm: StaffPerm, handler: AdminHandler) {
  return guarded(handler, requirePerm(perm));
}

function guarded(handler: AdminHandler, guard: typeof requireOwner) {
  return async (ctx: Ctx): Promise<Response> => {
    const s = guard(ctx.db, ctx.req, ctx.store);
    if (s instanceof Response) return s;
    let form: FormData | null = null;
    if (ctx.req.method === "POST") {
      form = await readForm(ctx.req);
      if (!form || !checkCsrf(s, form)) return new Response("Invalid or expired form. Go back, refresh the page and try again.", { status: 403 });
    }
    if (!isOperator(s)) {
      const hidden = hiddenHrefs(ctx.store);
      const hit = navHrefFor(ctx.url.pathname);
      if (hit && hidden.has(hit)) {
        if (ctx.url.pathname === "/admin") {
          const first = NAV_GROUPS.flatMap(([, items]) => items).find(([h]) => !hidden.has(h));
          if (first) return new Response(null, { status: 303, headers: { location: first[0] } });
        }
        return new Response(ctx.locale === "ar" ? "هذا القسم غير متاح." : "This section isn't available.", { status: 403, headers: { "content-type": "text/plain; charset=utf-8" } });
      }
    }
    return handler({ ...ctx, session: s, form });
  };
}

/** The operator, signed in to this shop's panel (sees every section, hidden ones included). */
export const isOperator = (s: SessionInfo) => s.user.role === "operator";

/** Panel sections the operator turned off for this shop (their menu links). */
export function hiddenHrefs(store: { settings: unknown }): Set<string> {
  const v = (store.settings as { panelHidden?: unknown }).panelHidden;
  return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
}

/** The menu section a panel address belongs to ("/admin/products/12/edit" → "/admin/products"). */
export function navHrefFor(path: string): string | null {
  if (path === "/admin" || path === "/admin/") return "/admin";
  let best: string | null = null;
  for (const [, items] of NAV_GROUPS) for (const [h] of items) {
    if (h !== "/admin" && (path === h || path.startsWith(h + "/") || path.startsWith(h + ".")) && (!best || h.length > best.length)) best = h;
  }
  return best;
}

export function csrfField(ctx: AdminCtx): SafeHtml {
  return html`<input type="hidden" name="_csrf" value="${ctx.session.csrf}">`;
}

type NavItem = [href: string, label: AdminKey, icon: keyof typeof icons];
export const NAV_GROUPS: [AdminKey, NavItem[]][] = [
  ["a.group.overview", [["/admin", "a.nav.dashboard", "home"], ["/admin/reports", "a.nav.reports", "chart"], ["/admin/customers", "a.nav.customers", "users"], ["/admin/credits", "a.nav.credits", "spark"], ["/admin/gift-cards", "a.nav.gift_cards", "gift"]]],
  ["a.group.sell", [["/admin/orders", "a.nav.orders", "bag"], ["/admin/sell", "a.nav.sell", "tag"], ["/admin/messages", "a.nav.messages", "mail"]]],
  ["a.group.catalog", [["/admin/products", "a.nav.products", "box"], ["/admin/stock", "a.nav.stock", "stack"], ["/admin/categories", "a.nav.categories", "filter"], ["/admin/sales", "a.nav.sales", "tag"], ["/admin/codes", "a.nav.codes", "spark"], ["/admin/collections", "a.nav.collections", "grid"], ["/admin/reviews", "a.nav.reviews", "star"]]],
  ["a.group.website", [["/admin/design", "a.nav.design", "palette"], ["/admin/pages", "a.nav.pages", "doc"], ["/admin/site-pages", "a.nav.site_pages", "plus"], ["/admin/preview", "a.nav.preview", "mobile"], ["/admin/payments", "a.nav.payments", "tag"], ["/admin/settings", "a.nav.settings", "gear"]]],
  ["a.group.more", [["/admin/team", "a.nav.team", "users"], ["/admin/ai", "a.nav.ai", "spark"]]],
];
function staffNav(s: AdminCtx["session"]): [AdminKey, NavItem[]][] {
  const sell: NavItem[] = [];
  if (can(s, "orders")) sell.push(["/admin/orders", "a.nav.orders", "bag"]);
  if (can(s, "sell")) sell.push(["/admin/sell", "a.nav.sell", "tag"]);
  return [
    ...(sell.length ? [["a.group.sell", sell] as [AdminKey, NavItem[]]] : []),
    ["a.group.catalog", [["/admin/products", "a.nav.products", "box"], ["/admin/products/new", "a.products.add", "plus"], ["/admin/stock", "a.nav.stock", "stack"]]],
  ];
}

export function badges(ctx: Ctx): { orders: number; messages: number; reviews: number; gifts: number } {
  const o = ctx.db.query("SELECT COUNT(*) n FROM orders WHERE store_id = ? AND status = 'new' AND pay_state != 'pending'").get(ctx.store.id) as any;
  const m = ctx.db.query("SELECT COUNT(*) n FROM messages WHERE store_id = ? AND read = 0").get(ctx.store.id) as any;
  const r = ctx.db.query("SELECT COUNT(*) n FROM reviews WHERE store_id = ? AND status = 'pending'").get(ctx.store.id) as any;
  const g = ctx.db.query("SELECT COUNT(*) n FROM gift_cards WHERE store_id = ? AND status = 'pending' AND paid_via = 'shop'").get(ctx.store.id) as any;
  return { orders: o.n, messages: m.n, reviews: r.n, gifts: g.n };
}

export function adminLayout(ctx: AdminCtx, opts: { title: string; body: SafeHtml; active: string; status?: number; flash?: string | null; error?: string | null; actions?: SafeHtml; subtitle?: string }): Response {
  const l = ctx.locale;
  const other: Locale = l === "ar" ? "en" : "ar";
  const staff = isStaff(ctx.session);
  const b = staff ? { orders: 0, messages: 0, reviews: 0, gifts: 0 } : badges(ctx);
  const path = ctx.url.pathname;
  const hidden = hiddenHrefs(ctx.store);
  const opView = isOperator(ctx.session);
  const groups = (staff ? staffNav(ctx.session) : NAV_GROUPS)
    .map(([g, items]) => [g, opView ? items : items.filter(([h]) => !hidden.has(navHrefFor(h) ?? h))] as [AdminKey, NavItem[]])
    .filter(([, items]) => items.length);
  const logo = ctx.store.theme.logoPath;
  const initial = (ctx.store.name.trim()[0] ?? "S").toUpperCase();
  const doc = html`<!doctype html>
<html lang="${l}" dir="${dir(l)}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${opts.title} | ${ctx.store.name}</title>
<link rel="stylesheet" href="/assets/admin.css?v=${assetVersion()}">
<style>:root{--brand:${ctx.store.theme.primary};--accent:${ctx.store.theme.accent}}</style>
<script>if (window.self !== window.top) document.documentElement.classList.add("in-pv")</script>
<script src="/assets/admin.js?v=${assetVersion()}" defer></script>
</head>
<body class="${staff ? "is-staff" : "is-owner"}" ${staff ? "" : html`data-pulse="${b.orders}" data-t-new="${ta(l, "a.al.new_order")}" data-t-on="${ta(l, "a.al.on")}"`}>
<div class="a-app">
  <aside class="a-side" id="a-side" data-side>
    <a class="a-brand" href="${staff ? "/admin/products" : "/admin"}">
      <span class="a-brand-mark">${logo ? html`<img src="/uploads/${logo}-400.webp" alt="">` : initial}</span>
      <span class="a-brand-text"><strong>${ctx.store.name}</strong><small>${staff ? ta(l, "a.staff_panel") : ta(l, "a.panel")}</small></span>
    </a>
    <nav class="a-nav" aria-label="${ta(l, "a.panel")}">
      ${groups.map(([g, items]) => html`<div class="a-nav-group"><p class="a-nav-title">${ta(l, g)}</p>
        ${items.map(([href, key, icon]) => {
          const count = href === "/admin/orders" ? b.orders : href === "/admin/messages" ? b.messages : href === "/admin/reviews" ? b.reviews : href === "/admin/gift-cards" ? b.gifts : 0;
          const current = opts.active === href || (href === "/admin/products/new" && path === href);
          const isCurrent = staff && href === "/admin/products" && path === "/admin/products/new" ? false : current;
          return html`<a href="${href}" ${isCurrent ? raw('aria-current="page"') : ""}>${icons[icon](19)}<span>${ta(l, key)}</span>${opView && hidden.has(navHrefFor(href) ?? href) ? html`<small class="a-hidden-tag" title="Hidden from the owner">hidden</small>` : ""}${count ? html`<em class="a-badge">${count}</em>` : ""}</a>`;
        })}</div>`)}
    </nav>
    <div class="a-side-foot">
      <a href="/" target="_blank" rel="noopener">${icons.eye(18)}<span>${ta(l, "a.view_site")}</span></a>
      <a href="${path}?lang=${other}" lang="${other}">${icons.globe(18)}<span>${other === "ar" ? "العربية" : "English"}</span></a>
      <form method="post" action="/admin/logout">${csrfField(ctx)}<button type="submit">${icons.logout(18)}<span>${ta(l, "a.logout")}</span></button></form>
      <p class="a-who">${ta(l, "a.signed_in")}<br><span dir="ltr">${ctx.session.user.email}</span>${ctx.session.impersonatedStoreId ? html` <em class="a-imp">Operator</em>` : ""}</p>
    </div>
  </aside>
  <div class="a-scrim" data-side-close></div>
  <div class="a-body">
    <header class="a-top">
      <button type="button" class="a-menu-btn" data-side-open aria-controls="a-side" aria-label="${ta(l, "a.menu")}">${icons.menu(22)}</button>
      <div class="a-top-title"><h1>${opts.title}</h1>${opts.subtitle ? html`<p>${opts.subtitle}</p>` : ""}</div>
      ${opts.actions ? html`<div class="a-top-actions">${opts.actions}</div>` : ""}
      ${staff || opts.active === "/admin/preview" ? "" : html`<button type="button" class="a-pv-toggle" data-pv-toggle aria-controls="a-pv" aria-expanded="false">${icons.mobile(19)}<span>${ta(l, "a.pv.open")}</span></button>`}
    </header>
    <main class="a-main">
      ${staff ? "" : planNotice(ctx)}
      ${opts.flash ? html`<p class="a-flash" role="status">${icons.check(18)} ${opts.flash}</p>` : ""}
      ${opts.error ? html`<p class="a-error" role="alert">${opts.error}</p>` : ""}
      ${opts.body}
    </main>
  </div>
  ${staff || opts.active === "/admin/preview" ? "" : html`<aside class="a-pv" id="a-pv" data-pv hidden aria-label="${ta(l, "a.pv.title")}" data-auto="${opts.active === "/admin/design" ? "1" : ""}">
    <div class="a-pv-bar">
      <span class="a-pv-mode" role="group" aria-label="${ta(l, "a.pv.what")}">
        <button type="button" data-pv-mode="shop" aria-pressed="true">${ta(l, "a.pv.shop")}</button>
        <button type="button" data-pv-mode="panel" aria-pressed="false">${ta(l, "a.pv.panel")}</button>
      </span>
      <span class="a-pv-tools">
        <button type="button" class="a-pv-ic" data-pv-lang="ar" lang="ar" title="العربية">ع</button>
        <button type="button" class="a-pv-ic" data-pv-lang="en" lang="en" title="English">EN</button>
        <button type="button" class="a-pv-ic" data-pv-reload title="${ta(l, "a.pv.reload")}" aria-label="${ta(l, "a.pv.reload")}">${icons.refresh(18)}</button>
        <button type="button" class="a-pv-ic" data-pv-close title="${ta(l, "a.pv.close")}" aria-label="${ta(l, "a.pv.close")}">${icons.close(18)}</button>
      </span>
    </div>
    <div class="a-pv-stage"><div class="a-pv-phone"><iframe title="${ta(l, "a.pv.title")}" data-src="/?lang=${l}"></iframe></div></div>
    <p class="a-pv-note">${ta(l, "a.pv.note")}</p>
  </aside>`}
</div>
</body></html>`;
  return new Response(render(doc), { status: opts.status ?? 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

/** Tells the owner when the shop's plan ends soon, or that the shop is closed because it ended. */
function planNotice(ctx: AdminCtx): SafeHtml | "" {
  const d = daysLeft(ctx.store);
  if (d == null || d > 14) return "";
  const l = ctx.locale;
  return html`<p class="a-plan ${d < 0 ? "is-ended" : ""}" role="status">${d < 0 ? ta(l, "a.plan.ended", { date: ctx.store.paidUntil! }) : d === 0 ? ta(l, "a.plan.today") : d === 1 ? ta(l, "a.plan.soon1", { date: ctx.store.paidUntil! }) : ta(l, "a.plan.soon", { n: d, date: ctx.store.paidUntil! })}</p>`;
}

export function flashFrom(ctx: Ctx): string | null {
  const ok = ctx.url.searchParams.get("ok");
  return ok === "saved" ? ta(ctx.locale, "a.saved") : ok === "deleted" ? ta(ctx.locale, "a.deleted") : null;
}

export function fstr(form: FormData | null, key: string, max = 2000): string {
  const v = form?.get(key);
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

export function fall(form: FormData | null, key: string): string[] {
  return (form?.getAll(key) ?? []).map((v) => (typeof v === "string" ? v.trim() : ""));
}

export function adminNotFound(ctx: AdminCtx): Response {
  return adminLayout(ctx, { title: "404", body: html`<p>Not found.</p>`, active: "", status: 404 });
}

export function fmtDate(iso: string, l: Locale): string {
  const d = new Date(iso.replace(" ", "T") + (iso.endsWith("Z") ? "" : "Z"));
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString(l === "ar" ? "ar-PS-u-nu-latn" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Hebron" });
}
