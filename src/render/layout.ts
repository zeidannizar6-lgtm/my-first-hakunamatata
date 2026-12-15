import { assetVersion } from "./assets";
import { heroLayout } from "./hero-layouts";
import type { Locale, Store } from "../types";
import { html, raw, render, jsonScript, type SafeHtml } from "./html";
import { themeCss, onColor, fontPreloads, darkPalette, accentSurface } from "./theme";
import { icons } from "./icons";
import { t, dir } from "../i18n/index";
import { waLink } from "../orders/whatsapp";
import { imageUrl } from "../catalog/images";
import type { NavCategory } from "../catalog/products";
import { creditsActive } from "../orders/credits";
import { activeSeason, seasonById, SEASON_WORDS } from "../catalog/seasons";
import { christmasNight } from "./christmas-night";
import { SHOP_TZ } from "../catalog/time";

export type PublicPage = {
  store: Store;
  locale: Locale;
  title: string;
  description: string;
  body: SafeHtml;
  path: string;
  status?: number;
  image?: string | null;
  headers?: Record<string, string>;
  announcement?: string;
  /** Absolute site address, for canonical links. */
  origin?: string;
  /** ?season=… on the address: show that seasonal style once (the owner's preview from the Design page). */
  seasonPreview?: string | null;
  /** Sections with products, for the Store menu and footer. */
  categories?: NavCategory[];
  /** The owner's own pages that go in the menu or footer. */
  pages?: { href: string; ar: string; en: string; menu: boolean; footer: boolean }[];
  /** Short line under the logo in the footer. */
  tagline?: string;
};

const NAV = [
  ["/", "nav.home"],
  ["/about", "nav.about"],
  ["/store", "nav.store"],
  ["/sales", "nav.sales"],
  ["/contact", "nav.contact"],
] as const;

function isActive(href: string, path: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(href + "/");
}

export function storeAddress(store: Store, l: Locale) {
  return l === "en" ? store.settings.addressEn || store.settings.addressAr : store.settings.addressAr || store.settings.addressEn;
}
export function storeHours(store: Store, l: Locale) {
  return l === "en" ? store.settings.hoursEn || store.settings.hoursAr : store.settings.hoursAr || store.settings.hoursEn;
}
/** Only http(s) links from owner-entered settings. */
export function safeUrl(u: string): string | null {
  try {
    const url = new URL(u.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}
/** Facebook, TikTok and Snapchat accounts from a username or a link to that app (anything else is ignored). */
export function socialUrl(app: "facebook" | "tiktok" | "snapchat", v: string | undefined): string | null {
  const x = (v ?? "").trim();
  if (!x) return null;
  const hosts = { facebook: /^https:\/\/(www\.|m\.)?(facebook\.com|fb\.com)\/[^\s"'<>]+$/i, tiktok: /^https:\/\/(www\.)?tiktok\.com\/@[^\s"'<>]+$/i, snapchat: /^https:\/\/(www\.)?snapchat\.com\/(add|t)\/[^\s"'<>]+$/i };
  if (/^https?:\/\//i.test(x)) { const u = x.replace(/^http:/i, "https:"); return hosts[app].test(u) ? u : null; }
  const h = x.replace(/^@/, "");
  if (!/^[A-Za-z0-9._-]{1,60}$/.test(h)) return null;
  return app === "facebook" ? `https://facebook.com/${h}` : app === "tiktok" ? `https://www.tiktok.com/@${h}` : `https://snapchat.com/add/${h}`;
}

export function instagramUrl(handle: string): string | null {
  const h = handle.trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/.*$/, "");
  return /^[A-Za-z0-9._]{1,30}$/.test(h) ? `https://instagram.com/${h}` : null;
}

/** Light/dark switch (shops that allow it). The label says what pressing it does. */
function schemeButton(l: Locale, cls = ""): SafeHtml {
  return html`<button type="button" class="scheme-btn ${cls}" data-scheme-toggle data-dark-label="${t(l, "scheme.to_dark")}" data-light-label="${t(l, "scheme.to_light")}"><span class="scheme-moon">${icons.moon(18)}</span><span class="scheme-sun">${icons.sun(18)}</span><span data-scheme-label>${t(l, "scheme.to_dark")}</span></button>`;
}

export function logoMark(store: Store): SafeHtml {
  return store.theme.logoPath
    ? html`<img class="logo-img" src="/uploads/${store.theme.logoPath}-400.webp" alt="${store.name}" height="40">`
    : html`<span class="logo-text">${store.name}</span>`;
}

/** "Website by …" line, set once for every store with CREDIT_NAME and CREDIT_URL. */
export function siteCredit(): { name: string; url: string | null } | null {
  const name = (process.env.CREDIT_NAME ?? "").trim().slice(0, 60);
  if (!name) return null;
  return { name, url: process.env.CREDIT_URL ? safeUrl(process.env.CREDIT_URL) : null };
}

function langHref(path: string, other: Locale) {
  return `${path}${path.includes("?") ? "&" : "?"}lang=${other}`;
}

/** Satellite map embed built from a plain-text place query (never from a pasted URL). */
export function mapEmbedSrc(store: Store): string | null {
  const q = (store.settings.mapQuery || [store.name, store.settings.addressEn || store.settings.addressAr].filter(Boolean).join(", "))
    .replace(/[\u0000-\u001f<>"]/g, "").trim().slice(0, 150);
  if (!q || (!store.settings.mapQuery && !store.settings.addressEn && !store.settings.addressAr)) return null;
  return `https://maps.google.com/maps?q=${encodeURIComponent(q)}&t=k&z=18&ie=UTF8&iwloc=&output=embed`;
}

export function directionsUrl(store: Store): string | null {
  const q = (store.settings.mapQuery || [store.name, store.settings.addressEn || store.settings.addressAr].filter(Boolean).join(", ")).trim();
  if (!q) return null;
  return safeUrl(store.settings.mapUrl) ?? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

/** The owner's pages in the desktop menu: one short title fits in the bar; more go into a "More" list so the bar never overflows. */
function menuBar(pages: { href: string; label: string }[], path: string, l: Locale): SafeHtml[] {
  if (!pages.length) return [];
  if (pages.length === 1 && pages[0].label.length <= 16) return [html`<a href="${pages[0].href}" ${path === pages[0].href ? raw('aria-current="page"') : ""}>${pages[0].label}</a>`];
  return [html`<details class="nav-more" data-nav-more><summary ${pages.some((x) => x.href === path) ? raw('aria-current="page"') : ""}>${t(l, "nav.more")}${icons.chevron(14)}</summary>
    <div class="nav-more-panel">${pages.map((x) => html`<a href="${x.href}" ${path === x.href ? raw('aria-current="page"') : ""}>${x.label}</a>`)}</div></details>`];
}

export function publicLayout(p: PublicPage): Response {
  const { store, locale: l, path } = p;
  const other: Locale = l === "ar" ? "en" : "ar";
  const wa = waLink(store.settings.whatsapp, "");
  const ig = instagramUrl(store.settings.instagram);
  const fb = socialUrl("facebook", store.settings.facebook), tk = socialUrl("tiktok", store.settings.tiktok), sc = socialUrl("snapchat", store.settings.snapchat);
  const year = new Date().getFullYear();
  const st = store.settings;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: SHOP_TZ }).format(new Date());
  const season = p.seasonPreview === "none" ? undefined : seasonById(p.seasonPreview) ?? activeSeason(st.season, st.seasonUntil, today);
  const words = season ? SEASON_WORDS[season.kind] : null;
  const ribbon = season && words ? (l === "ar" ? st.seasonTextAr || words.ribbonAr : st.seasonTextEn || words.ribbonEn) : "";
  const badge = season && words ? (l === "ar" ? words.badgeAr : words.badgeEn) : "";
  const address = storeAddress(store, l);
  const hours = storeHours(store, l);
  const map = mapEmbedSrc(store);
  const directions = directionsUrl(store);
  const jsText = {
    added: t(l, "product.added"),
    codeOk: t(l, "checkout.code_ok"),
    switched: t(l, "product.switched"),
    comboOut: t(l, "product.combo_out"),
    codeBad: t(l, "checkout.code_bad"),
    noCredits: t(l, "credits.none_yet"),
    loadError: t(l, "load.error"),
    retry: t(l, "load.retry"),
    empty: t(l, "cart.empty"),
    subtotal: t(l, "cart.subtotal"),
    checkout: t(l, "cart.checkout"),
    remove: t(l, "cart.remove"),
    unavailable: t(l, "cart.unavailable"),
    continue: t(l, "cart.continue"),
    note: t(l, "cart.delivery_note"),
    qty: t(l, "cart.qty"),
    chooseSize: t(l, "product.choose_size"),
    chooseColor: t(l, "product.choose_color"),
  };
  const cats = p.categories ?? [];
  const catLabel = (c: NavCategory) => (l === "en" ? c.nameEn || c.nameAr : c.nameAr || c.nameEn);
  const catHref = (c: NavCategory) => `/store?category=${encodeURIComponent(c.slug)}`;
  const catPhoto = (c: NavCategory) => c.cover
    ? html`<img src="${imageUrl(c.cover, 400)}" alt="" loading="lazy" decoding="async" width="400" height="500">`
    : html`<span class="cat-ph" aria-hidden="true">${catLabel(c).slice(0, 1)}</span>`;
  const navLink = (href: string, key: (typeof NAV)[number][1]) =>
    html`<a href="${href}" ${isActive(href, path) ? raw('aria-current="page"') : ""}>${t(l, key)}</a>`;
  const ownPages = (p.pages ?? []).map((x) => ({ ...x, label: l === "ar" ? x.ar : x.en }));
  const menuPages = ownPages.filter((x) => x.menu);
  const giftLink = !!store.settings.giftCardsOn && !store.settings.giftHideMenu;
  const creditsLink = creditsActive(store.settings);
  const desktopNav = [...NAV.map(([href, key]) => href === "/store" && cats.length
    ? html`<div class="nav-store" data-mega-root>${navLink(href, key)}<button class="mega-toggle" type="button" data-mega-toggle aria-expanded="false" aria-controls="mega" aria-label="${t(l, "nav.store_menu")}">${icons.chevron(16)}</button></div>`
    : navLink(href, key)), ...menuBar(menuPages, path, l)];
  const tel = store.settings.phone ? store.settings.phone.replace(/[^\d+]/g, "") : "";
  const igHandle = ig ? ig.replace(/^https:\/\/instagram\.com\//, "") : "";
  const credit = siteCredit();
  const hasVisit = Boolean(map || address || hours);
  const th = store.theme;
  const dark = darkPalette(th);
  const ogImage = p.image ?? (th.sharePath && p.origin ? `${p.origin}/uploads/${th.sharePath}-share.jpg` : null);
  const announcement = (p.announcement ?? "").trim();
  const announceItems = announcement ? announcement.split(/\s*[·|•]\s*/).filter(Boolean) : [];

  const doc = html`<!doctype html>
<html lang="${l}" dir="${dir(l)}" class="no-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${p.title} | ${store.name}</title>
<meta name="description" content="${p.description}">
${dark ? html`<meta name="theme-color" content="${store.theme.bg}" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="${dark["c-bg"]}" media="(prefers-color-scheme: dark)">` : html`<meta name="theme-color" content="${store.theme.bg}">`}
<meta property="og:title" content="${p.title} | ${store.name}">
<meta property="og:description" content="${p.description}">
<meta property="og:site_name" content="${store.name}">
<meta property="og:locale" content="${l === "ar" ? "ar_AR" : "en_US"}">
${ogImage ? html`<meta property="og:image" content="${ogImage}">` : ""}
${p.origin ? html`<link rel="canonical" href="${p.origin}${path}?lang=${l}">
<link rel="alternate" hreflang="${l}" href="${p.origin}${path}?lang=${l}">
<link rel="alternate" hreflang="${other}" href="${p.origin}${path}?lang=${other}">` : html`<link rel="alternate" hreflang="${other}" href="${langHref(path, other)}">`}
${th.faviconPath ? html`<link rel="icon" href="/uploads/${th.faviconPath}-32.png" type="image/png" sizes="32x32">
<link rel="apple-touch-icon" href="/uploads/${th.faviconPath}-180.png">` : html`<link rel="icon" href="/favicon.svg" type="image/svg+xml">`}
${fontPreloads(store.theme, l).map((f) => html`<link rel="preload" href="${f}" as="font" type="font/woff" crossorigin>`)}
<script>document.documentElement.classList.replace("no-js","js")${dark ? raw(`;(function(){var d=document.documentElement,m=matchMedia("(prefers-color-scheme: dark)");function s(){var p=null;${th.darkMode === "switch" ? `try{p=localStorage.getItem("scheme:${store.slug}")}catch(e){}` : ""}d.setAttribute("data-scheme",p||(m.matches?"dark":"light"))}s();window.applyScheme=s;if(m.addEventListener)m.addEventListener("change",s)})()`) : ""}</script>
<style>@view-transition{navigation:auto}${raw(themeCss(store.theme, l))}</style>
<link rel="stylesheet" href="/assets/app.css?v=${assetVersion()}">
<script src="/assets/app.js?v=${assetVersion()}" defer></script>
<script src="/assets/track.js?v=${assetVersion()}" defer></script>
${th.fx3d.length ? html`<script src="/assets/fx3d.js?v=${assetVersion()}" defer></script>` : ""}
${heroLayout(th.heroStyle).css ? html`<link rel="stylesheet" href="/assets/heroes/${heroLayout(th.heroStyle).id}.css?v=${assetVersion()}">` : ""}
${season ? html`<link rel="stylesheet" href="/assets/seasonal.css?v=${assetVersion()}"><script src="/assets/seasonal.js?v=${assetVersion()}" defer></script>` : ""}
</head>
<body ${store.previewToken ? raw(`data-pv="${store.previewToken}" `) : ""}data-store="${store.slug}" data-locale="${l}" class="hero-${th.heroStyle} ${onColor(th.primary) === "#ffffff" ? "primary-dark" : "primary-light"} ${onColor(accentSurface(th.accent)) === "#ffffff" ? "accent-dark" : "accent-light"}${onColor(th.bg) === "#ffffff" ? " bg-dark" : ""} radius-${th.radius} head-${th.headerStyle} logo-${th.logoPlace} foot-${th.footerStyle} cards-${th.cardShape} cols-${th.gridCols} pcols-${th.phoneCols} text-${th.textSize} motion-${th.motion} bs-${th.buttonStyle} space-${th.spacing} cs-${th.cardStyle} hv-${th.imageHover} case-${th.headingCase} social-${th.socialStyle} icons-${th.iconStyle}${th.fx3d.map((x) => ` fx-${x}`).join("")}${season ? ` season-on season-${season.kind} ${season.deco.map((d) => `sd-${d}`).join(" ")}` : ""}"${season?.deco.some((d) => d === "badges" || d === "tags") ? raw(` style="--season-badge:'${badge.replace(/['\\<>&"]/g, "")}'"`) : ""}>
<a class="skip" href="#main">${t(l, "nav.skip")}</a>
${store.closedPreview ? html`<p class="closed-note" role="status">${t(l, "paused.team")}</p>` : ""}
${store.previewToken ? html`<p class="draft-note" role="status">${l === "ar" ? "معاينة — لم تُحفظ بعد" : "Preview — not saved yet"}</p>` : ""}
${announceItems.length ? html`<div class="announce" role="region" aria-label="${store.name}">
  <div class="announce-inner">
    <div class="announce-rotator" data-rotator>${announceItems.map((a, i) => html`<p class="announce-item${i === 0 ? " is-on" : ""}">${a}</p>`)}</div>
    ${announceItems.length > 1 ? html`<button class="announce-toggle" type="button" data-rotator-toggle aria-pressed="false" aria-label="${t(l, "nav.news_pause")}" data-label-pause="${t(l, "nav.news_pause")}" data-label-play="${t(l, "nav.news_play")}">${icons.pause(14)}${icons.play(14)}</button>` : ""}
  </div>
</div>` : ""}
<header class="site-header" data-header>
  <div class="head-shell">
    <div class="bar">
      <div class="bar-start">
        <button class="icon-btn menu-btn" type="button" data-open="menu" aria-label="${t(l, "nav.menu")}" aria-controls="menu" aria-expanded="false">${icons.menu()}</button>
        <nav class="main-nav" aria-label="${t(l, "nav.menu")}"><span class="nav-ink" aria-hidden="true"></span>${desktopNav}</nav>
      </div>
      <a class="logo" href="/">${logoMark(store)}</a>
      <div class="bar-actions">
        <button class="icon-btn search-btn" type="button" data-open-search aria-controls="search-panel" aria-expanded="false" aria-label="${t(l, "nav.search_label")}">${icons.search()}</button>
        ${wa ? html`<a class="icon-btn wa-btn" href="${wa}" target="_blank" rel="noopener" aria-label="${t(l, "nav.whatsapp")}">${icons.whatsapp()}</a>` : ""}
        <a class="lang" href="${langHref(path, other)}" lang="${other}" hreflang="${other}">${icons.globe(17)}<span>${t(l, "nav.switch_lang")}</span></a>
        <button class="icon-btn cart-btn" type="button" data-open="cart" aria-controls="cart" aria-label="${t(l, "nav.cart")}">${icons.bag()}<span class="cart-count" data-cart-count hidden>0</span></button>
      </div>
    </div>
    ${cats.length ? html`<div class="head-panel mega" id="mega" data-mega hidden>
      <div class="mega-tiles">${cats.slice(0, 5).map((c, i) => html`<a class="mega-tile" href="${catHref(c)}" style="--i:${i}"><span class="mega-img">${catPhoto(c)}</span><span class="mega-name">${catLabel(c)}</span></a>`)}</div>
      <div class="mega-side">
        ${cats.slice(5).map((c) => html`<a href="${catHref(c)}">${catLabel(c)}</a>`)}
        <a class="mega-all" href="/store">${t(l, "nav.all_products")}</a>
        <a class="mega-sale" href="/sales">${t(l, "nav.sales")}</a>
      </div>
    </div>` : ""}
    <div class="head-panel search-panel" id="search-panel" data-search-panel hidden>
      <form class="search-form" action="/store" method="get" role="search">
        <label class="visually-hidden" for="site-q">${t(l, "nav.search_label")}</label>
        ${icons.search(20)}
        <input id="site-q" name="q" type="search" placeholder="${t(l, "nav.search_placeholder")}" autocomplete="off" enterkeyhint="search" maxlength="60">
        <button class="btn btn-sm" type="submit">${t(l, "nav.search_go")}</button>
        <button class="icon-btn search-close" type="button" data-close-search aria-label="${t(l, "nav.search_close")}">${icons.close(20)}</button>
      </form>
      ${cats.length ? html`<div class="search-browse"><span>${t(l, "nav.browse")}</span>${cats.slice(0, 8).map((c) => html`<a class="chip" href="${catHref(c)}">${catLabel(c)}</a>`)}</div>` : ""}
    </div>
  </div>
</header>
${season?.deco.includes("strip") ? html`<div class="season-strip" aria-hidden="true">${season.kind === "blackfriday" ? html`<span class="season-tape">${Array.from({ length: 24 }, () => html`<b>${badge}</b><i>−%</i>`)}</span>` : ""}</div>` : ""}
${season?.deco.includes("night") ? christmasNight(l, today, ribbon, /beit jala|bethlehem|بيت جالا|بيت لحم/i.test(`${storeAddress(store, "en")} ${storeAddress(store, "ar")}`)) : ""}
${season?.deco.includes("ribbon") ? html`<p class="season-ribbon"><span class="season-ribbon-icon" aria-hidden="true"></span><span dir="auto">${ribbon}</span></p>` : ""}
${season?.deco.includes("corners") ? html`<div class="season-corners" aria-hidden="true"><span></span><span></span></div>` : ""}
${season?.deco.includes("fx") ? html`<div class="season-fx" data-season-fx="${season.kind}" aria-hidden="true"></div>` : ""}

<div class="sheet sheet-menu" id="menu" hidden>
  <div class="sheet-panel" role="dialog" aria-modal="true" aria-label="${t(l, "nav.menu")}">
    <div class="sheet-head"><span class="logo">${logoMark(store)}</span><button class="icon-btn" type="button" data-close aria-label="${t(l, "nav.close")}">${icons.close()}</button></div>
    <div class="menu-scroll">
      <nav class="menu-nav" aria-label="${t(l, "nav.menu")}">${NAV.map(([href, key], i) => html`<a href="${href}" style="--i:${i}" ${isActive(href, path) ? raw('aria-current="page"') : ""}>${t(l, key)}</a>`)}${menuPages.map((x, i) => html`<a href="${x.href}" style="--i:${i + NAV.length}" ${path === x.href ? raw('aria-current="page"') : ""}>${x.label}</a>`)}${giftLink ? html`<a href="/gift-cards" style="--i:${NAV.length + menuPages.length}" ${path === "/gift-cards" ? raw('aria-current="page"') : ""}>${t(l, "gift.title")}</a>` : ""}${creditsLink ? html`<a href="/credits" style="--i:${NAV.length + menuPages.length + 1}" ${path === "/credits" ? raw('aria-current="page"') : ""}>${t(l, "credits.mine")}</a>` : ""}</nav>
      ${cats.length ? html`<section class="menu-cats" aria-labelledby="menu-cats-title">
        <h2 class="menu-cats-title" id="menu-cats-title">${t(l, "nav.by_category")}</h2>
        <div class="menu-cats-row">${cats.slice(0, 8).map((c, i) => html`<a class="menu-cat" href="${catHref(c)}" style="--i:${i + NAV.length}">${catPhoto(c)}<span>${catLabel(c)}</span></a>`)}</div>
      </section>` : ""}
    </div>
    <div class="menu-foot">
      ${wa ? html`<a href="${wa}" rel="noopener" target="_blank">${icons.whatsapp(18)} WhatsApp</a>` : ""}
      ${ig ? html`<a href="${ig}" rel="noopener" target="_blank">${icons.instagram(18)} Instagram</a>` : ""}
      ${fb ? html`<a href="${fb}" rel="noopener" target="_blank">${icons.facebook(18)} Facebook</a>` : ""}
      ${tk ? html`<a href="${tk}" rel="noopener" target="_blank">${icons.tiktok(18)} TikTok</a>` : ""}
      ${tel ? html`<a href="tel:${tel}">${icons.phone(18)} <span dir="ltr">${store.settings.phone}</span></a>` : ""}
      <a href="${langHref(path, other)}" lang="${other}" hreflang="${other}">${icons.globe(18)} ${t(l, "nav.switch_lang")}</a>
      ${dark && th.darkMode === "switch" ? schemeButton(l) : ""}
    </div>
  </div>
</div>

<div class="sheet sheet-cart" id="cart" hidden>
  <div class="sheet-panel" role="dialog" aria-modal="true" aria-labelledby="cart-title">
    <div class="sheet-head"><h2 id="cart-title">${t(l, "cart.title")}</h2><button class="icon-btn" type="button" data-close aria-label="${t(l, "nav.close")}">${icons.close()}</button></div>
    <div class="cart-body" data-cart-body aria-live="polite"></div>
  </div>
</div>

<main id="main">${p.body}</main>

<footer class="site-footer">
  ${hasVisit ? html`<section class="visit-band">
    <div class="visit-info" data-reveal>
      <h2>${t(l, "footer.visit")}</h2>
      ${address ? html`<p class="visit-line">${icons.pin(18)} <span>${address}</span></p>` : ""}
      ${hours ? html`<p class="visit-line">${icons.clock(18)} <span>${hours}</span></p>` : ""}
      <div class="visit-actions">
        ${directions ? html`<a class="btn btn-light" href="${directions}" target="_blank" rel="noopener">${icons.pin(18)} ${t(l, "footer.directions")}</a>` : ""}
        ${wa ? html`<a class="btn btn-outline-light" href="${wa}" target="_blank" rel="noopener">${icons.whatsapp(18)} WhatsApp</a>` : ""}
      </div>
    </div>
    ${map ? html`<div class="visit-map" data-reveal><div class="map-fallback" aria-hidden="true">${icons.pin(30)}<strong>${store.name}</strong><span>${address}</span></div><iframe title="${t(l, "footer.visit")} — ${store.name}" src="${map}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe></div>` : ""}
  </section>` : ""}
  <div class="footer-grid">
    <div class="footer-brand">
      <a class="logo" href="/">${logoMark(store)}</a>
      ${p.tagline ? html`<p class="footer-tagline">${p.tagline}</p>` : ""}
      <div class="footer-social">
        ${ig ? html`<a class="social-btn brand-instagram" href="${ig}" target="_blank" rel="noopener" aria-label="Instagram @${igHandle}">${icons.instagram(20)}</a>` : ""}
        ${fb ? html`<a class="social-btn brand-facebook" href="${fb}" target="_blank" rel="noopener" aria-label="Facebook">${icons.facebook(20)}</a>` : ""}
        ${wa ? html`<a class="social-btn brand-whatsapp" href="${wa}" target="_blank" rel="noopener" aria-label="WhatsApp">${icons.whatsapp(20)}</a>` : ""}
        ${tk ? html`<a class="social-btn brand-tiktok" href="${tk}" target="_blank" rel="noopener" aria-label="TikTok">${icons.tiktok(20)}</a>` : ""}
        ${sc ? html`<a class="social-btn brand-snapchat" href="${sc}" target="_blank" rel="noopener" aria-label="Snapchat">${icons.snapchat(20)}</a>` : ""}
        ${tel ? html`<a class="social-btn" href="tel:${tel}" aria-label="${t(l, "contact.call")}">${icons.phone(20)}</a>` : ""}
      </div>
    </div>
    <nav class="footer-col" aria-labelledby="footer-shop"><h2 id="footer-shop">${t(l, "footer.shop")}</h2>
      ${cats.slice(0, 6).map((c) => html`<a href="${catHref(c)}">${catLabel(c)}</a>`)}
      <a href="/store">${t(l, "nav.all_products")}</a>
      <a href="/sales">${t(l, "nav.sales")}</a>
    </nav>
    <nav class="footer-col" aria-labelledby="footer-help"><h2 id="footer-help">${t(l, "footer.help")}</h2>
      <a href="/contact">${t(l, "nav.contact")}</a>
      <a href="/contact#faq">${t(l, "footer.faq")}</a>
      <a href="/returns">${t(l, "returns.title")}</a>
      ${giftLink ? html`<a href="/gift-cards">${t(l, "gift.title")}</a>` : ""}
      ${creditsLink ? html`<a href="/credits">${t(l, "credits.mine")}</a>` : ""}
      <a href="/about">${t(l, "nav.about")}</a>
      ${ownPages.filter((x) => x.footer).map((x) => html`<a href="${x.href}">${x.label}</a>`)}
      ${tel ? html`<a href="tel:${tel}"><span dir="ltr">${store.settings.phone}</span></a>` : ""}
    </nav>
    ${!hasVisit && (address || hours) ? html`<div class="footer-col"><h2>${t(l, "footer.hours")}</h2>${address ? html`<span>${address}</span>` : ""}${hours ? html`<span class="pre">${hours}</span>` : ""}</div>` : ""}
  </div>
  ${th.footerName ? html`<div class="footer-mark" data-wordmark aria-hidden="true"><span class="wm-line${/[\u0600-\u06ff]/.test(store.name) ? " wm-ar" : ""}" dir="auto">${store.name.trim().split(/\s+/).map((w, i) => html`<span class="wm-word" style="--i:${i}">${w}</span>`)}</span></div>` : ""}
  <div class="footer-bottom">
    <p class="footer-legal">© ${year} <bdi>${store.name}</bdi>. ${t(l, "footer.rights")}</p>
    ${credit ? html`<p class="footer-credit">${t(l, "footer.credit")} ${credit.url ? html`<a href="${credit.url}" target="_blank" rel="noopener">${credit.name}</a>` : credit.name}</p>` : ""}
    ${dark && th.darkMode === "switch" ? schemeButton(l, "foot-scheme") : ""}
    <button class="to-top" type="button" data-to-top>${icons.up(18)}<span>${t(l, "footer.to_top")}</span></button>
  </div>
</footer>
<nav class="dock" aria-label="${t(l, "nav.menu")}">
  <a href="/" ${path === "/" ? raw('aria-current="page"') : ""}>${icons.home(22)}<span>${t(l, "nav.home")}</span></a>
  <a href="/store" ${path.startsWith("/store") && path !== "/store/search" ? raw('aria-current="page"') : ""}>${icons.box(22)}<span>${t(l, "nav.store")}</span></a>
  <a href="/store#search" data-dock-search data-open-search aria-controls="search-panel">${icons.search(22)}<span>${t(l, "nav.search")}</span></a>
  <button type="button" data-open="cart" aria-controls="cart">${icons.bag(22)}<span>${t(l, "nav.cart")}</span><em class="cart-count" data-cart-count hidden>0</em></button>
  ${wa ? html`<a href="${wa}" target="_blank" rel="noopener" class="dock-wa">${icons.whatsapp(22)}<span>WhatsApp</span></a>` : ""}
</nav>
<div class="toast" data-toast role="status" aria-live="polite" hidden></div>
${store.settings.proofPopups && !/^\/(checkout|cart|order|pay)/.test(path) ? html`<aside class="proof" data-proof data-bought="${t(l, "proof.bought")}" data-bought-nocity="${t(l, "proof.bought_nocity")}" aria-label="${t(l, "proof.bought_nocity")}" hidden><a class="proof-link" data-proof-link href="/store"><span class="proof-img" data-proof-img></span><span><strong data-proof-name></strong><small data-proof-meta></small></span></a><button type="button" class="proof-close" data-proof-close aria-label="${t(l, "proof.close")}">${icons.close(16)}</button></aside>` : ""}
<script type="application/json" id="i18n">${jsonScript(jsText)}</script>
</body>
</html>`;

  return new Response(render(doc), {
    status: p.status ?? 200,
    headers: { "content-type": "text/html; charset=utf-8", ...p.headers },
  });
}

/** Shown to the shop's owner and staff (panel and login) while the operator has paused the store. */
export function panelPausedPage(store: Store, l: Locale): Response {
  const doc = html`<!doctype html><html lang="${l}" dir="${dir(l)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${store.name}</title><link rel="stylesheet" href="/assets/app.css?v=${assetVersion()}"><style>${raw(themeCss(store.theme, l))}</style></head>
<body class="paused-page"><main class="paused-box">
  <div class="logo">${logoMark(store)}</div>
  <h1>${t(l, "paused.panel_title")}</h1>
  <p>${t(l, "paused.panel_body")}</p>
</main></body></html>`;
  return new Response(render(doc), { status: 403, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

/** Shown to shoppers while the operator has paused a store. */
export function pausedPage(store: Store, l: Locale): Response {
  const wa = store.settings.whatsapp ? waLink(store.settings.whatsapp, "") : null;
  const doc = html`<!doctype html><html lang="${l}" dir="${dir(l)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${store.name}</title><link rel="stylesheet" href="/assets/app.css?v=${assetVersion()}"><style>${raw(themeCss(store.theme, l))}</style></head>
<body class="paused-page"><main class="paused-box">
  <div class="logo">${logoMark(store)}</div>
  <h1>${t(l, "paused.title")}</h1>
  <p>${t(l, wa ? "paused.body" : "paused.body_plain")}</p>
  ${wa ? html`<a class="btn" href="${wa}" rel="noopener">${icons.whatsapp(18)} WhatsApp</a>` : ""}
</main></body></html>`;
  return new Response(render(doc), { status: 503, headers: { "content-type": "text/html; charset=utf-8", "retry-after": "3600", "cache-control": "no-store" } });
}
