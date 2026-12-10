import { html, raw, jsonScript, type SafeHtml } from "../../render/html";
import { t } from "../../i18n/index";
import {
  listProducts, listCategories, categoryName, facetValues, getProduct, getProductsByIds, productName, type ProductFilter,
} from "../../catalog/products";
import { discountPercent, effectivePrice, formatMoney, isOnSale, parseShekels } from "../../catalog/pricing";
import { imageSrcset, imageUrl } from "../../catalog/images";
import { icons } from "../../render/icons";
import { waLink, normalizePhone } from "../../orders/whatsapp";
import { readForm, redirect, str } from "../context";
import { banner, bannerVideo, cardOpts, countdown, notFound, page, pageHero, productCard, productGrid, stars } from "./common";
import { giftTiles } from "./giftcards";
import { giftAssets } from "../../render/giftcard";
import { tidyStore } from "../../catalog/collections";
import { addReview, approvedReviews, ratingSummary, type Review } from "../../catalog/reviews";
import { getPageContent, pairLines } from "../../catalog/content";
import { colorLabel } from "../../catalog/colors";
import type { Ctx } from "../context";

function readFilter(url: URL): ProductFilter {
  const q = url.searchParams;
  const sort = q.get("sort");
  const min = q.get("min") ? parseShekels(q.get("min")!) : null;
  const max = q.get("max") ? parseShekels(q.get("max")!) : null;
  return {
    visibleOnly: true,
    category: q.get("category") || undefined,
    size: q.get("size") || undefined,
    color: q.get("color") || undefined,
    min: min ?? undefined,
    max: max ?? undefined,
    sort: sort === "price_asc" || sort === "price_desc" || sort === "best" ? sort : "new",
    query: q.get("q")?.trim().slice(0, 60) || undefined,
  };
}

export function storePage(ctx: Ctx): Response {
  const { db, store, locale: l, url } = ctx;
  tidyStore(db, store.id);
  const f = readFilter(url);
  const products = listProducts(db, store.id, f);
  const cats = listCategories(db, store.id);
  const facets = facetValues(db, store.id);
  const active = !!(f.size || f.color || f.min != null || f.max != null || f.query);
  const activeCat = cats.find((c) => c.slug === f.category);
  const keep = (k: string) => url.searchParams.get(k) ?? "";
  const catHref = (slug: string | null) => {
    const p = new URLSearchParams(url.searchParams);
    p.delete("lang");
    slug ? p.set("category", slug) : p.delete("category");
    const s = p.toString();
    return s ? `/store?${s}` : "/store";
  };
  const opt = (name: string, value: string, current: string | undefined) =>
    html`<label><input type="radio" name="${name}" value="${value}" ${current === value ? raw("checked") : ""}><span class="chip">${name === "color" ? colorLabel(value, l) : value}</span></label>`;

  const filters = html`<aside class="filters">
    <details ${active ? raw("open") : ""} data-filters>
      <summary>${icons.filter(18)} ${t(l, "store.filter")}</summary>
      <form method="get" action="/store">
        ${f.category ? html`<input type="hidden" name="category" value="${f.category}">` : ""}
        ${facets.sizes.length ? html`<fieldset><legend>${t(l, "store.size")}</legend><div class="opt-row">${facets.sizes.map((s) => opt("size", s, f.size))}</div></fieldset>` : ""}
        ${facets.colors.length ? html`<fieldset><legend>${t(l, "store.color")}</legend><div class="opt-row">${facets.colors.map((c) => opt("color", c, f.color))}</div></fieldset>` : ""}
        <fieldset><legend>${t(l, "store.price")} (₪)</legend>
          <div class="price-row">
            <label class="field"><span class="visually-hidden">${t(l, "store.min")}</span><input class="input" name="min" inputmode="decimal" placeholder="${t(l, "store.min")}" value="${keep("min")}"></label>
            <label class="field"><span class="visually-hidden">${t(l, "store.max")}</span><input class="input" name="max" inputmode="decimal" placeholder="${t(l, "store.max")}" value="${keep("max")}"></label>
          </div>
        </fieldset>
        <label class="field"><span class="label">${t(l, "store.sort")}</span>
          <select class="input" name="sort">
            <option value="new" ${f.sort === "new" ? raw("selected") : ""}>${t(l, "store.sort_new")}</option>
            <option value="price_asc" ${f.sort === "price_asc" ? raw("selected") : ""}>${t(l, "store.sort_price_asc")}</option>
            <option value="price_desc" ${f.sort === "price_desc" ? raw("selected") : ""}>${t(l, "store.sort_price_desc")}</option>
            <option value="best" ${f.sort === "best" ? raw("selected") : ""}>${t(l, "store.sort_best")}</option>
          </select>
        </label>
        <div class="filter-actions">
          <button class="btn" type="submit">${t(l, "store.apply")}</button>
          ${active ? html`<a class="btn btn-ghost" href="${f.category ? `/store?category=${encodeURIComponent(f.category)}` : "/store"}">${t(l, "store.clear")}</a>` : ""}
        </div>
      </form>
    </details>
  </aside>`;

  const title = activeCat ? categoryName(activeCat, l) : t(l, "store.title");
  // gift card "products" sit in the full list only, not in a category, search or filtered view
  const tiles = active || f.category ? [] : giftTiles(ctx);
  const opts = cardOpts(ctx);
  const body = html`
    ${pageHero(ctx, { title, image: banner(ctx, "store_banner"), video: bannerVideo(ctx, "store_video"), tone: banner(ctx, "store_banner") ? "dark" : undefined, subtitle: t(l, "store.count", { n: products.length }), crumbs: activeCat ? [["/store", t(l, "store.title")], [catHref(activeCat.slug), title]] : [["/store", t(l, "store.title")]] })}
    <div class="wrap">
      ${cats.length ? html`<nav class="chips" aria-label="${t(l, "home.categories")}">
        <a class="chip" href="${catHref(null)}" aria-current="${!f.category}">${t(l, "store.all")}</a>
        ${cats.map((c) => html`<a class="chip" href="${catHref(c.slug)}" aria-current="${f.category === c.slug}">${categoryName(c, l)}</a>`)}
      </nav>` : ""}
      <div class="store-layout section tight">
        ${filters}
        <div>
          <div class="toolbar">
            <form class="search-box" role="search" method="get" action="/store">
              ${f.category ? html`<input type="hidden" name="category" value="${f.category}">` : ""}
              ${icons.search(18)}<input id="search" name="q" type="search" value="${f.query ?? ""}" placeholder="${t(l, "store.search")}" aria-label="${t(l, "store.search")}" enterkeyhint="search">
            </form>
            <p class="count">${t(l, "store.count", { n: products.length })}</p>
          </div>
          ${products.length || tiles.length ? html`${tiles.length ? giftAssets() : ""}<div class="grid" data-reveal-group>${products.slice(0, 4).map((p) => productCard(p, l, opts))}${tiles}${products.slice(4).map((p) => productCard(p, l, opts))}</div>` : html`<div class="empty"><p>${t(l, active ? "store.empty" : "store.empty_store")}</p>${active ? html`<a class="btn btn-ghost" href="/store">${t(l, "store.clear")}</a>` : ""}</div>`}
        </div>
      </div>
    </div>`;
  return page(ctx, title, `${title} — ${store.name}`, body);
}

export function productPage(ctx: Ctx): Response {
  const { db, store, locale: l } = ctx;
  const id = Number(ctx.params.id);
  if (!Number.isInteger(id) || id <= 0) return notFound(ctx);
  tidyStore(db, store.id);
  const p = getProduct(db, store.id, id);
  if (!p || !p.visible) return notFound(ctx);
  const co = cardOpts(ctx);
  const reviewsOn = !store.settings.reviewsOff;
  const reviews = reviewsOn ? approvedReviews(db, store.id, p.id) : [];
  const rating = reviewsOn ? ratingSummary(db, store.id, p.id) : { avg: 0, count: 0 };
  const reviewMsg = ctx.url.searchParams.get("review");

  const name = productName(p, l);
  const promises = pairLines(getPageContent(db, store.id, "promises", l)).slice(0, 4);
  const pairs = getProductsByIds(db, store.id, p.pairs);
  const soldOutSizes = [...new Set(p.variants.filter((v) => v.stock === 0 && (v.size || v.color)).map((v) => [v.size, colorLabel(v.color, l)].filter(Boolean).join(" / ")))];
  const guideRows = (getPageContent(db, store.id, "size_guide", l) || t(l, "product.default_size_guide")).split(/\r?\n/).map((r) => r.split("|").map((c) => c.trim())).filter((r) => r.length > 1 && r[0]);
  const notify = ctx.url.searchParams.get("notify");
  const catName = (l === "en" ? p.categoryNameEn || p.categoryNameAr : p.categoryNameAr || p.categoryNameEn) || "";
  const desc = (l === "en" ? p.descEn || p.descAr : p.descAr || p.descEn).trim();
  const price = effectivePrice(p);
  const sale = isOnSale(p);
  const sizes = [...new Set(p.variants.map((v) => v.size))].filter(Boolean);
  const colors = [...new Set(p.variants.map((v) => v.color))].filter(Boolean);
  const inStock = p.variants.some((v) => v.stock > 0);
  const pageUrl = `${ctx.origin}/store/${p.id}`;
  const wa = waLink(store.settings.whatsapp, t(l, "product.wa_text", { name, price: formatMoney(price, l), url: pageUrl }));
  const related = p.categoryId
    ? listProducts(db, store.id, { visibleOnly: true, category: p.categorySlug ?? undefined, excludeId: p.id, limit: 4 })
    : listProducts(db, store.id, { visibleOnly: true, excludeId: p.id, limit: 4 });
  const variantsJson = p.variants.map((v) => ({
    id: v.id, size: v.size, color: v.color, stock: v.stock, lowText: t(l, "product.only_left", { n: v.stock }),
  }));
  const sizeAvailable = (s: string) => p.variants.some((v) => v.size === s && v.stock > 0);
  const colorAvailable = (c: string) => p.variants.some((v) => v.color === c && v.stock > 0);

  const body = html`
  <nav class="wrap crumbs product-crumbs" aria-label="breadcrumb"><a href="/">${t(l, "nav.home")}</a><span aria-hidden="true">/</span><a href="/store">${t(l, "store.title")}</a>${p.categorySlug ? html`<span aria-hidden="true">/</span><a href="/store?category=${encodeURIComponent(p.categorySlug)}">${catName}</a>` : ""}</nav>
  <article class="wrap product">
    <div class="gallery" data-gallery>
      <div class="gallery-track">
        ${p.images.length
          ? p.images.map((img, i) => html`<img data-color="${img.color}" src="${imageUrl(img.pathBase, 800)}" srcset="${imageSrcset(img.pathBase)}" sizes="(min-width:900px) 55vw, 100vw" alt="${i === 0 ? name : ""}" ${i ? raw('loading="lazy"') : raw('fetchpriority="high"')} width="800" height="1000">`)
          : html`<img alt="" width="800" height="1000">`}
      </div>
      ${p.images.length > 1 ? html`<div class="gallery-dots">${p.images.map((_, i) => html`<button type="button" aria-label="${i + 1}" aria-current="${i === 0}"></button>`)}</div>` : ""}
      ${p.images.length ? html`<button type="button" class="gallery-zoom" data-zoom aria-label="${t(l, "product.zoom")}">${icons.search(18)}</button>` : ""}
      ${p.images.length > 1 ? html`<div class="gallery-thumbs">${p.images.map((img, i) => html`<button type="button" data-thumb="${i}" aria-label="${i + 1}" aria-current="${i === 0}"><img src="${imageUrl(img.pathBase, 400)}" alt="" loading="lazy" width="80" height="100"></button>`)}</div>` : ""}
    </div>
    <div class="product-info">
      ${catName ? html`<p class="product-cat">${catName}</p>` : ""}
      <h1>${name}</h1>
      ${rating.count ? html`<a class="rating-line" href="#reviews">${stars(rating.avg)}<span>${rating.avg.toFixed(1)}</span><span class="muted">${t(l, "reviews.count", { n: rating.count })}</span></a>` : ""}
      <p class="price-line">
        <span>${formatMoney(price, l)}</span>
        ${sale ? html`<span class="was"><span class="visually-hidden">${t(l, "product.was")} </span>${formatMoney(p.oldPrice!, l)}</span><span class="save">${t(l, "product.save", { n: discountPercent(p) })}</span>` : ""}
      </p>
      ${sale && p.saleEndsAt && Date.parse(p.saleEndsAt) > Date.now() ? html`<p class="sale-clock">${icons.clock(16)} <span>${t(l, "product.sale_ends")}</span> ${countdown(p.saleEndsAt, l)}</p>` : ""}
      <form class="buy-form" data-add-form>
        ${sizes.length ? html`<fieldset class="picker"><legend>${t(l, "product.choose_size")}${guideRows.length > 1 ? html` <button type="button" class="link guide-link" data-open-guide>${t(l, "product.size_guide")}</button>` : ""}</legend><div class="opt-row">
          ${sizes.map((s) => html`<label><input type="radio" name="size" value="${s}" ${sizeAvailable(s) ? "" : raw("disabled")} ${sizes.length === 1 && sizeAvailable(s) ? raw("checked") : ""}><span class="chip">${s}</span></label>`)}
        </div></fieldset>` : ""}
        ${colors.length > 1 || (colors.length === 1 && sizes.length === 0) ? html`<fieldset class="picker"><legend>${t(l, "product.choose_color")}</legend><div class="opt-row">
          ${colors.map((c) => html`<label><input type="radio" name="color" value="${c}" ${colorAvailable(c) ? "" : raw("disabled")} ${colors.length === 1 ? raw("checked") : ""}><span class="chip">${colorLabel(c, l)}</span></label>`)}
        </div></fieldset>` : colors.length === 1 ? html`<input type="hidden" name="color" value="${colors[0]}"><p class="meta">${t(l, "store.color")}: ${colorLabel(colors[0], l)}</p>` : ""}
        <p class="stock-note" data-stock-note aria-live="polite"></p>
        <div class="buy">
          <div class="buy-sticky">
            <button class="btn btn-block" type="submit" data-add ${inStock ? "" : raw("disabled")}>${icons.bag(18)} ${inStock ? t(l, "product.add") : t(l, "product.sold_out")}</button>
          </div>
          ${wa ? html`<a class="btn btn-wa btn-block" href="${wa}" target="_blank" rel="noopener">${icons.whatsapp(18)} ${t(l, "product.ask_whatsapp")}</a>` : ""}
        </div>
      </form>
      ${notify === "1" ? html`<p class="form-ok" role="status">${t(l, "product.notify_ok")}</p>` : notify === "0" ? html`<p class="form-error" role="alert">${t(l, "product.notify_bad")}</p>` : ""}
      ${soldOutSizes.length ? html`<details class="notify-box" ${notify === "0" ? raw("open") : ""}><summary>${icons.clock(18)} ${t(l, "product.notify_q")}</summary>
        <form method="post" action="/store/${p.id}/notify" class="notify-form">
          <label class="field"><span class="label">${t(l, "product.notify_size")}</span><select class="input" name="size">${soldOutSizes.map((s) => html`<option value="${s}">${s}</option>`)}</select></label>
          <label class="field"><span class="label">${t(l, "contact.phone")}</span><input class="input" name="phone" type="tel" inputmode="tel" dir="ltr" required placeholder="059…"></label>
          <button class="btn btn-ghost" type="submit">${t(l, "product.notify_btn")}</button>
        </form></details>` : ""}
      <ul class="trust-list">${promises.length
        ? promises.map((x, i) => html`<li>${[icons.truck, icons.check, icons.chat, icons.spark][i](18)}<span>${x.a}${x.b ? html` <span class="trust-sub">${x.b}</span>` : ""}</span></li>`)
        : html`<li>${icons.truck(18)}<span>${t(l, "product.trust_delivery")}</span></li>
        <li>${icons.check(18)}<span>${t(l, "product.trust_cod")}</span></li>
        <li>${icons.chat(18)}<span>${t(l, "product.trust_help")}</span></li>`}
        <li>${icons.check(18)}<span><a class="link" href="/returns">${t(l, "returns.title")}</a></span></li>
      </ul>
      ${desc ? html`<details class="desc-box" open><summary>${t(l, "product.details")}</summary><div class="desc">${desc}</div></details>` : ""}
    </div>
  </article>
  ${p.images.length ? html`<dialog class="lightbox" data-lightbox aria-label="${name}">
    <button type="button" class="lightbox-close" data-lightbox-close aria-label="${t(l, "nav.close")}">${icons.close(22)}</button>
    <div class="lightbox-track">${p.images.map((img) => html`<img src="${imageUrl(img.pathBase, 1600)}" alt="" loading="lazy">`)}</div>
  </dialog>` : ""}
  ${reviewsOn ? reviewsSection(ctx, p.id, reviews, rating, reviewMsg) : ""}
  ${pairs.length ? html`<section class="wrap section complete-look"><div class="section-head"><h2>${t(l, "product.complete_look")}</h2></div>${productGrid(pairs, l, co)}</section>` : ""}
  ${related.filter((r) => !p.pairs.includes(r.id)).length ? html`<section class="wrap section"><div class="section-head"><h2>${t(l, "product.related")}</h2></div>${productGrid(related.filter((r) => !p.pairs.includes(r.id)), l, co)}</section>` : ""}
  ${guideRows.length > 1 ? html`<dialog class="guide" data-size-guide aria-label="${t(l, "product.size_guide")}">
    <div class="guide-head"><h2>${t(l, "product.size_guide")}</h2><button type="button" class="icon-btn" data-close-guide aria-label="${t(l, "nav.close")}">${icons.close(22)}</button></div>
    <div class="guide-table"><table><thead><tr>${guideRows[0].map((c) => html`<th>${c}</th>`)}</tr></thead><tbody>${guideRows.slice(1).map((r) => html`<tr>${r.map((c) => html`<td>${c}</td>`)}</tr>`)}</tbody></table></div>
    <p class="guide-note">${t(l, "product.size_guide_note")}</p>
  </dialog>` : ""}
  ${inStock ? html`<div class="buybar" data-buybar aria-hidden="true">
    <div class="buybar-info">${p.images[0] ? html`<img src="${imageUrl(p.images[0].pathBase, 400)}" alt="" width="44" height="55">` : ""}<span><strong>${name}</strong><em>${formatMoney(price, l)}</em></span></div>
    <button class="btn" type="button" data-buybar-add tabindex="-1">${icons.bag(18)} ${t(l, "product.add")}</button>
  </div>` : ""}
  <script type="application/json" id="variants">${jsonScript(variantsJson)}</script>
  <script type="application/ld+json">${jsonScript({
    "@context": "https://schema.org", "@type": "Product", name, description: desc || undefined,
    image: p.images.map((i) => ctx.origin + imageUrl(i.pathBase, 1600)),
    offers: { "@type": "Offer", priceCurrency: "ILS", price: (price / 100).toFixed(2), availability: inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock", url: pageUrl },
    aggregateRating: rating.count ? { "@type": "AggregateRating", ratingValue: rating.avg.toFixed(1), reviewCount: rating.count } : undefined,
  })}</script>`;
  return page(ctx, name, desc.slice(0, 160) || `${name} — ${formatMoney(price, l)}`, body, {
    image: p.images[0] ? ctx.origin + imageUrl(p.images[0].pathBase, 1600) : null,
  });
}

export function salesPage(ctx: Ctx): Response {
  const { db, store, locale: l } = ctx;
  tidyStore(db, store.id);
  const products = listProducts(db, store.id, { visibleOnly: true, onSale: true });
  const best = products.reduce((m, p) => Math.max(m, discountPercent(p)), 0);
  return page(ctx, t(l, "sales.title"), `${t(l, "sales.title")} — ${store.name}`, html`
    ${pageHero(ctx, { title: t(l, "sales.title"), image: banner(ctx, "sales_banner"), video: bannerVideo(ctx, "sales_video"), tone: banner(ctx, "sales_banner") ? "dark" : "accent", subtitle: products.length ? t(l, "sales.subtitle", { n: products.length, pct: best }) : t(l, "sales.empty"), crumbs: [["/sales", t(l, "sales.title")]] })}
    <section class="wrap section tight">
      ${products.length ? productGrid(products, l, cardOpts(ctx)) : html`<div class="empty"><p>${t(l, "sales.empty")}</p><a class="btn btn-ghost" href="/store">${t(l, "home.see_all")}</a></div>`}
    </section>`);
}

/** "Tell me when it's back": saves the shopper's number for a sold-out size. */
export async function restockRequest(ctx: Ctx): Promise<Response> {
  const id = Number(ctx.params.id);
  const p = Number.isInteger(id) ? getProduct(ctx.db, ctx.store.id, id) : null;
  if (!p || !p.visible) return notFound(ctx);
  const form = await readForm(ctx.req);
  const phone = form ? normalizePhone(str(form, "phone", 30)) : null;
  if (!phone) return redirect(`/store/${p.id}?notify=0`);
  const [size, color] = (form ? str(form, "size", 70) : "").split(" / ");
  const recent = ctx.db.query("SELECT COUNT(*) n FROM restock_requests WHERE store_id = ? AND phone = ? AND created_at > datetime('now', '-1 day')").get(ctx.store.id, phone) as any;
  if (recent.n < 20) ctx.db.query("INSERT INTO restock_requests (store_id, product_id, size, color, phone) VALUES (?, ?, ?, ?, ?)").run(ctx.store.id, p.id, (size ?? "").slice(0, 30), (color ?? "").slice(0, 30), phone);
  return redirect(`/store/${p.id}?notify=1`);
}

function reviewsSection(ctx: Ctx, productId: number, reviews: Review[], rating: { avg: number; count: number }, msg: string | null): SafeHtml {
  const l = ctx.locale;
  const date = (s: string) => new Date(s).toLocaleDateString(l === "ar" ? "ar-PS" : "en-GB", { year: "numeric", month: "short", day: "numeric" });
  return html`<section class="wrap section reviews" id="reviews">
    <div class="section-head"><h2>${t(l, "reviews.title")}</h2>${rating.count ? html`<p class="rating-big">${stars(rating.avg)} <strong>${rating.avg.toFixed(1)}</strong> <span class="muted">${t(l, "reviews.count", { n: rating.count })}</span></p>` : ""}</div>
    ${msg === "1" ? html`<p class="form-ok" role="status">${t(l, ctx.store.settings.reviewsAuto ? "reviews.thanks_live" : "reviews.thanks")}</p>` : msg === "0" ? html`<p class="form-error" role="alert">${t(l, "reviews.bad")}</p>` : ""}
    ${reviews.length ? html`<ul class="review-list">${reviews.map((r) => html`<li class="review">
        <p class="review-top">${stars(r.rating)}<strong dir="auto">${r.name}</strong>${r.verified ? html`<span class="review-verified">${icons.check(14)} ${t(l, "reviews.verified")}</span>` : ""}<time datetime="${r.createdAt}">${date(r.createdAt)}</time></p>
        ${r.body ? html`<p class="review-body pre" dir="auto">${r.body}</p>` : ""}</li>`)}</ul>` : html`<p class="muted">${t(l, "reviews.none")}</p>`}
    <details class="review-write" ${msg === "0" ? raw("open") : ""}><summary class="btn btn-ghost">${t(l, "reviews.write")}</summary>
      <form method="post" action="/store/${productId}/review" class="review-form">
        <fieldset class="star-pick"><legend>${t(l, "reviews.your_rating")}</legend>
          <div class="star-row">${[1, 2, 3, 4, 5].map((n) => html`<input type="radio" id="rv${n}" name="rating" value="${n}" ${n === 5 ? raw("checked") : ""}><label for="rv${n}" aria-label="${t(l, "reviews.stars", { n })}">★</label>`)}</div>
        </fieldset>
        <label class="field"><span class="label">${t(l, "reviews.name")}</span><input class="input" name="name" required maxlength="60" autocomplete="given-name"></label>
        <label class="field"><span class="label">${t(l, "reviews.body")}</span><textarea class="input" name="body" rows="4" maxlength="1500" required></textarea></label>
        <label class="field"><span class="label">${t(l, "reviews.phone")}</span><input class="input" name="phone" type="tel" inputmode="tel" dir="ltr" placeholder="059…"><small class="hint">${t(l, "reviews.phone_hint")}</small></label>
        <label class="hp" aria-hidden="true">Website <input name="website" tabindex="-1" autocomplete="off"></label>
        <button class="btn" type="submit">${t(l, "reviews.send")}</button>
      </form></details>
  </section>`;
}

/** A shopper's review: stars, words, optional phone (private; marks a verified buyer). */
export async function reviewPost(ctx: Ctx): Promise<Response> {
  const id = Number(ctx.params.id);
  const p = Number.isInteger(id) ? getProduct(ctx.db, ctx.store.id, id) : null;
  if (!p || !p.visible || ctx.store.settings.reviewsOff) return notFound(ctx);
  const form = await readForm(ctx.req);
  if (!form) return redirect(`/store/${p.id}?review=0#reviews`);
  if (str(form, "website", 200)) return redirect(`/store/${p.id}?review=1#reviews`); // a robot filled the hidden box
  const rating = Number(str(form, "rating", 2));
  const name = str(form, "name", 60).trim();
  const body = str(form, "body", 1500).trim();
  const rawPhone = str(form, "phone", 30).trim();
  const phone = rawPhone ? normalizePhone(rawPhone) : null;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5 || !name || !body || (rawPhone && !phone)) return redirect(`/store/${p.id}?review=0#reviews`);
  const recent = ctx.db.query("SELECT COUNT(*) n FROM reviews WHERE store_id = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 hour')").get(ctx.store.id) as any;
  const dup = phone ? ctx.db.query("SELECT 1 FROM reviews WHERE product_id = ? AND phone = ?").get(p.id, phone) : null;
  if (recent.n < 30 && !dup) addReview(ctx.db, ctx.store.id, p.id, { name, rating, body, phone, approve: !!ctx.store.settings.reviewsAuto });
  return redirect(`/store/${p.id}?review=1#reviews`);
}
