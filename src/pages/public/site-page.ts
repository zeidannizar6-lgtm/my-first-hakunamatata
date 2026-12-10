import { tidyStore } from "../../catalog/collections";
// An owner-built page at /p/<address>, drawn from its blocks in the shop's own look.
import { html, raw, type SafeHtml } from "../../render/html";
import { getSession } from "../../auth/session";
import { imageSrcset, imageUrl } from "../../catalog/images";
import { isVideoPath } from "../../catalog/media";
import { listProducts } from "../../catalog/products";
import { sitePageBySlug, type Block } from "../../catalog/site-pages";
import type { Locale } from "../../types";
import type { Ctx } from "../context";
import { cardOpts, notFound, page, productGrid } from "./common";

const pick = (b: Block, f: "text" | "title" | "label", l: Locale) => ((l === "ar" ? b[`${f}_ar`] || b[`${f}_en`] : b[`${f}_en`] || b[`${f}_ar`]) ?? "").trim();
const paragraphs = (s: string) => s.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => html`<p>${p.split("\n").map((ln, i) => html`${i ? html`<br>` : ""}${ln}`)}</p>`);
const media = (m: string | null | undefined, cls: string, sizes = "100vw") => !m ? "" : isVideoPath(m)
  ? html`<video class="${cls}" src="/uploads/${m}" autoplay muted loop playsinline preload="metadata" aria-hidden="true"></video>`
  : html`<img class="${cls}" src="${imageUrl(m, 1600)}" srcset="${imageSrcset(m)}" sizes="${sizes}" alt="" loading="lazy" decoding="async" width="1600" height="2000">`;
const button = (b: Block, l: Locale, cls = "btn") => (pick(b, "label", l) && b.link ? html`<a class="${cls}" href="${b.link}" ${/^https?:/.test(b.link) ? raw('rel="noopener" target="_blank"') : ""}>${pick(b, "label", l)}</a>` : "");

function block(ctx: Ctx, b: Block, first = false): SafeHtml | string {
  const l = ctx.locale;
  const align = b.align === "center" ? "pb-center" : "";
  switch (b.type) {
    case "heading": { const tx = pick(b, "text", l); return tx ? html`<div class="pb pb-heading pb-${b.size} ${align}">${b.size === "l" ? html`<h2 class="pb-big">${tx}</h2>` : html`<h2>${tx}</h2>`}</div>` : ""; }
    case "text": { const tx = pick(b, "text", l); return tx ? html`<div class="pb pb-text ${align}">${paragraphs(tx)}</div>` : ""; }
    case "image": return b.media ? html`<figure class="pb pb-image pb-${b.size}">${media(b.media, "pb-img", b.size === "l" ? "100vw" : "(min-width:900px) 60vw, 100vw")}${pick(b, "text", l) ? html`<figcaption>${pick(b, "text", l)}</figcaption>` : ""}</figure>` : "";
    case "video": return b.media ? html`<figure class="pb pb-image pb-m"><video class="pb-img" src="/uploads/${b.media}" controls playsinline preload="metadata"></video>${pick(b, "text", l) ? html`<figcaption>${pick(b, "text", l)}</figcaption>` : ""}</figure>` : "";
    case "image_text": return html`<div class="pb pb-split ${b.side === "end" ? "is-end" : ""}">
      <div class="pb-split-media">${media(b.media, "pb-img", "(min-width:900px) 50vw, 100vw")}</div>
      <div class="pb-split-copy">${pick(b, "title", l) ? html`<h2>${pick(b, "title", l)}</h2>` : ""}${paragraphs(pick(b, "text", l))}${button(b, l)}</div></div>`;
    case "banner": return html`<section class="pb pb-banner pb-${b.size} ${align} ${b.media ? "has-media" : ""}">${media(b.media, "pb-banner-media")}
      <div class="pb-banner-copy">${pick(b, "title", l) ? (first ? html`<h1 class="pb-banner-title">${pick(b, "title", l)}</h1>` : html`<h2>${pick(b, "title", l)}</h2>`) : ""}${pick(b, "text", l) ? html`<p>${pick(b, "text", l)}</p>` : ""}${button(b, l)}</div></section>`;
    case "gallery": return b.medias?.length ? html`<div class="pb pb-gallery">${b.medias.map((m) => html`<img src="${imageUrl(m, 800)}" srcset="${imageSrcset(m)}" sizes="(min-width:900px) 33vw, 50vw" alt="" loading="lazy" decoding="async" width="800" height="1000">`)}</div>` : "";
    case "button": return button(b, l) ? html`<div class="pb pb-button ${align}">${button(b, l)}</div>` : "";
    case "faq": {
      const rows = pick(b, "text", l).split("\n").map((r) => r.split("|").map((x) => x.trim())).filter((r) => r[0]);
      return rows.length ? html`<div class="pb pb-faq">${rows.map(([q, a]) => html`<details><summary>${q}</summary>${a ? html`<p>${a}</p>` : ""}</details>`)}</div>` : "";
    }
    case "products": {
      const products = listProducts(ctx.db, ctx.store.id, { visibleOnly: true, category: b.category || undefined, limit: b.count ?? 4 });
      return products.length ? html`<div class="pb pb-products">${pick(b, "title", l) ? html`<h2>${pick(b, "title", l)}</h2>` : ""}${productGrid(products, l, cardOpts(ctx))}</div>` : "";
    }
    case "spacer": return html`<div class="pb-space pb-space-${b.size}" aria-hidden="true"></div>`;
  }
}

export function sitePage(ctx: Ctx): Response {
  tidyStore(ctx.db, ctx.store.id);
  const p = sitePageBySlug(ctx.db, ctx.store.id, ctx.params.slug ?? "");
  if (!p) return notFound(ctx);
  if (!p.visible) {
    const s = getSession(ctx.db, ctx.req);
    const team = s && ((s.user.role === "owner" && s.user.storeId === ctx.store.id) || (s.user.role === "operator" && s.impersonatedStoreId === ctx.store.id));
    if (!team) return notFound(ctx);
  }
  const l = ctx.locale;
  const title = (l === "ar" ? p.titleAr || p.titleEn : p.titleEn || p.titleAr) || ctx.store.name;
  const first = p.blocks.find((b) => b.type === "text");
  const body = html`<article class="pb-page wrap" data-reveal-group>
    ${p.blocks[0]?.type === "banner" && pick(p.blocks[0], "title", l) ? "" : html`<h1 class="pb-title">${title}</h1>`}
    ${p.blocks.map((b, i) => block(ctx, b, i === 0))}
  </article>`;
  return page(ctx, title, first ? pick(first, "text", l).slice(0, 160) : `${title} | ${ctx.store.name}`, body);
}
