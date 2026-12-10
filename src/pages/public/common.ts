import { navPages } from "../../catalog/site-pages";
import { html, raw, type SafeHtml } from "../../render/html";
import { publicLayout } from "../../render/layout";
import { t } from "../../i18n/index";
import { productName, sortSizes, navCategories, bestSellers, type Product } from "../../catalog/products";
import { effectivePrice, formatMoney, isOnSale } from "../../catalog/pricing";
import { imageSrcset, imageUrl } from "../../catalog/images";
import type { Locale } from "../../types";
import type { Ctx } from "../context";
import { getPageContent } from "../../catalog/content";
import { SHOP_TZ } from "../../catalog/time";

export function priceTag(p: Product, l: Locale): SafeHtml {
  const sale = isOnSale(p);
  return html`<span class="tag ${sale ? "sale" : ""}">
    ${sale ? html`<span class="was"><span class="visually-hidden">${t(l, "product.was")} </span>${formatMoney(p.oldPrice!, l)}</span>` : ""}
    <span class="now">${formatMoney(effectivePrice(p), l)}</span>
  </span>`;
}

export function productImg(pathBase: string | undefined, alt: string, sizes: string, eager = false): SafeHtml {
  if (!pathBase) return html``;
  return html`<img src="${imageUrl(pathBase, 800)}" srcset="${imageSrcset(pathBase)}" sizes="${sizes}" alt="${alt}" ${eager ? "" : html`loading="lazy"`} decoding="async" width="800" height="1000">`;
}

const CARD_SIZES = "(min-width:1024px) 25vw, (min-width:640px) 33vw, 50vw";

/** What a card needs to know about its shop: how long a piece counts as new, and the best sellers. */
export type CardOpts = { newDays: number; best: Set<number> };
export function cardOpts(ctx: Ctx): CardOpts {
  return { newDays: ctx.store.settings.newDays ?? 14, best: new Set(bestSellers(ctx.db, ctx.store.id, 4).map((p) => p.id)) };
}
/** SQLite writes "YYYY-MM-DD HH:MM:SS" in UTC; read it as UTC. */
export const utcMs = (s: string) => Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(" ", "T") + "Z");
export const isNew = (p: Pick<Product, "createdAt">, days: number) => days > 0 && Date.now() - utcMs(p.createdAt) < days * 86400000;

export function productCard(p: Product, l: Locale, o?: CardOpts): SafeHtml {
  const name = productName(p, l);
  const soldOut = !p.variants.some((v) => v.stock > 0);
  const badge = soldOut ? html`<span class="badge-soldout">${t(l, "product.sold_out")}</span>`
    : o?.best.has(p.id) ? html`<span class="badge-new badge-best">${t(l, "product.best_seller")}</span>`
    : o && isNew(p, o.newDays) ? html`<span class="badge-new">${t(l, "product.new")}</span>` : "";
  const sizes = sortSizes([...new Set(p.variants.filter((v) => v.stock > 0 && v.size).map((v) => v.size))]).slice(0, 6);
  return html`<a class="card ${soldOut ? "sold-out" : ""}" href="/store/${p.id}" data-reveal>
    <div class="card-media">
      ${badge}
      ${productImg(p.images[0]?.pathBase, name, CARD_SIZES)}
      ${p.images[1] ? productImg(p.images[1].pathBase, "", CARD_SIZES) : ""}
      <span class="card-cta" aria-hidden="true">${t(l, "product.view")}</span>
    </div>
    ${priceTag(p, l)}
    <h3 class="card-name">${name}</h3>
    ${sizes.length ? html`<p class="card-sizes" aria-label="${t(l, "store.size")}">${sizes.map((s) => html`<span>${s}</span>`)}</p>` : ""}
  </a>`;
}

/** Rounded page banner with breadcrumb, used at the top of inner pages. */
export function pageHero(ctx: Ctx, o: { title: string; subtitle?: string; image?: string | null; video?: string | null; crumbs?: [string, string][]; tone?: "plain" | "accent" | "dark" }): SafeHtml {
  const l = ctx.locale;
  const crumbs: [string, string][] = [["/", t(l, "nav.home")], ...(o.crumbs ?? [])];
  return html`<section class="wrap page-hero-wrap">
    <div class="page-hero tone-${o.video ? "dark" : o.tone ?? "plain"} ${o.image || o.video ? "has-image" : ""}">
      ${o.video ? html`<video class="page-hero-img page-hero-video" src="/uploads/${o.video}" ${o.image ? raw(`poster="${imageUrl(o.image, 1600)}"`) : ""} autoplay muted loop playsinline preload="metadata" aria-hidden="true"></video>` : ""}
      ${o.image && !o.video ? html`<img class="page-hero-img" src="${imageUrl(o.image, 1600)}" srcset="${imageSrcset(o.image)}" sizes="100vw" alt="" fetchpriority="high">` : ""}
      <div class="page-hero-copy">
        <nav class="crumbs" aria-label="breadcrumb">${crumbs.map(([href, label], i) => html`${i ? html`<span aria-hidden="true">/</span>` : ""}<a href="${href}">${label}</a>`)}</nav>
        <h1 class="page-hero-title">${o.title.split("\n").map((ln, i) => html`<span class="line"><span style="--i:${i}">${ln}</span></span>`)}</h1>
        ${o.subtitle ? html`<p>${o.subtitle}</p>` : ""}
      </div>
    </div>
  </section>`;
}

export function productGrid(products: Product[], l: Locale, o?: CardOpts): SafeHtml {
  return html`<div class="grid" data-reveal-group>${products.map((p) => productCard(p, l, o))}</div>`;
}

export function notFound(ctx: Ctx): Response {
  const l = ctx.locale;
  return publicLayout({
    store: ctx.store, locale: l, path: ctx.url.pathname, status: 404, ...chrome(ctx),
    title: t(l, "notfound.title"), description: "",
    body: html`<section class="wrap notfound"><p class="notfound-code" aria-hidden="true">404</p><h1>${t(l, "notfound.title")}</h1><p>${t(l, "notfound.body")}</p><a class="btn btn-sweep" href="/store"><span>${t(l, "notfound.back")}</span></a></section>`,
  });
}

/** Banner photo the owner set for a page on the Pages screen, if any. */
export function bannerVideo(ctx: Ctx, key: "store_video" | "sales_video" | "contact_video"): string | null {
  const v = getPageContent(ctx.db, ctx.store.id, key, ctx.locale);
  return /\.(mp4|webm)$/.test(v) ? v : null;
}

export function banner(ctx: Ctx, key: "store_banner" | "sales_banner" | "contact_banner"): string | null {
  return getPageContent(ctx.db, ctx.store.id, key, ctx.locale) || null;
}

/** What the header and footer need from the database on every page. */
function chrome(ctx: Ctx) {
  return {
    announcement: getPageContent(ctx.db, ctx.store.id, "announcement", ctx.locale),
    categories: navCategories(ctx.db, ctx.store.id),
    pages: navPages(ctx.db, ctx.store.id),
    tagline: getPageContent(ctx.db, ctx.store.id, "about_tagline", ctx.locale) || t(ctx.locale, "about.default_tagline"),
  };
}

export function page(ctx: Ctx, title: string, description: string, body: SafeHtml, extra: { status?: number; image?: string | null } = {}): Response {
  return publicLayout({ store: ctx.store, locale: ctx.locale, path: ctx.url.pathname, title, description, body, origin: ctx.origin, seasonPreview: ctx.url.searchParams.get("season"), ...chrome(ctx), ...extra });
}

/** Five stars, filled to the rating (rounded to the nearest half for the label only). */
export function stars(rating: number): SafeHtml {
  const pct = Math.max(0, Math.min(100, (rating / 5) * 100));
  return html`<span class="stars" role="img" aria-label="${rating.toFixed(1)} / 5"><span class="stars-fill" style="width:${pct.toFixed(0)}%" aria-hidden="true">★★★★★</span><span aria-hidden="true">★★★★★</span></span>`;
}

/** Days / hours / minutes / seconds to a moment; app.js keeps it ticking. Written out in full for no-JS. */
export function countdown(when0: string, l: Locale, size: "s" | "l" = "s"): SafeHtml {
  const ms = utcMs(when0);
  const iso = Number.isNaN(ms) ? new Date().toISOString() : new Date(ms).toISOString();
  const left = Math.max(0, ms - Date.now() || 0);
  const parts: [number, string][] = [
    [Math.floor(left / 86400000), t(l, "count.days")], [Math.floor(left / 3600000) % 24, t(l, "count.hours")],
    [Math.floor(left / 60000) % 60, t(l, "count.minutes")], [Math.floor(left / 1000) % 60, t(l, "count.seconds")],
  ];
  const when = new Date(iso).toLocaleString(l === "ar" ? "ar-PS" : "en-GB", { timeZone: SHOP_TZ, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  return html`<span class="countdown count-${size}" data-countdown="${iso}" ${size === "l" ? raw("data-reload") : ""} role="timer" aria-label="${when}">${parts.map(([n, label], i) => html`<span class="count-part"><b data-part="${i}">${String(n).padStart(2, "0")}</b><small>${label}</small></span>`)}</span>`;
}
