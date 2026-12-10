import { isVideoPath } from "../../catalog/media";
import { onColor } from "../../render/theme";
import type { SectionStyle } from "../../types";
import { html, raw, type SafeHtml } from "../../render/html";
import { t } from "../../i18n/index";
import { getPageContent, pairLines } from "../../catalog/content";
import { imageSrcset, imageUrl } from "../../catalog/images";
import { icons } from "../../render/icons";
import { instagramUrl } from "../../render/layout";
import { waLink } from "../../orders/whatsapp";
import { cardOpts, countdown, page, productCard, productGrid, stars } from "./common";
import { bestSellers, productName, listProducts, listCategories, categoryName } from "../../catalog/products";
import { isComing, listCollections, tidyStore } from "../../catalog/collections";
import { homeReviews } from "../../catalog/reviews";
import type { Ctx } from "../context";
import { heroLayout, HERO_IDS } from "../../render/hero-layouts";
import type { HomeSection, HomeKey, HomeBlock } from "../../types";

/** Split a heading into lines that rise one after another. */
function lines(text: string): SafeHtml {
  return html`${text.split(/\n|(?<=[.،,!])\s+/).filter(Boolean).map((ln, i) => html`<span class="line"><span style="--i:${i}">${ln}</span></span>`)}`;
}

export function homePage(ctx: Ctx): Response {
  // ?hero=<layout> previews a banner layout without saving it (used by the Design page's phone preview)
  const pv = ctx.url.searchParams.get("hero");
  if (pv && HERO_IDS.includes(pv) && pv !== ctx.store.theme.heroStyle) ctx = { ...ctx, store: { ...ctx.store, theme: { ...ctx.store.theme, heroStyle: pv as any } } };
  const { db, store, locale: l } = ctx;
  tidyStore(db, store.id);
  const co = cardOpts(ctx);
  const all = listProducts(db, store.id, { visibleOnly: true, sort: "new" });
  const newIn = all.slice(0, 10);
  const onSale = listProducts(db, store.id, { visibleOnly: true, onSale: true, limit: 4 });
  const cats = listCategories(db, store.id)
    .map((c) => {
      const items = all.filter((p) => p.categoryId === c.id);
      return { c, count: items.length, img: items.find((p) => p.images.length)?.images[0]?.pathBase };
    })
    .filter((x) => x.count > 0);

  const pc = (k: Parameters<typeof getPageContent>[2]) => getPageContent(db, store.id, k, l);
  const heroImage = pc("hero_image") || newIn.find((p) => p.images.length)?.images[0]?.pathBase || "";
  const slides = [...new Set([heroImage, pc("hero2_image") || pc("lookbook_image"), pc("hero3_image") || newIn.find((p) => p.images.length && p.images[0].pathBase !== heroImage)?.images[0]?.pathBase || ""].filter(Boolean))];
  const heroVideo = isVideoPath(pc("hero_video")) ? pc("hero_video") : null;
  const title = pc("hero_title") || t(l, "home.default_title");
  const subtitle = pc("hero_subtitle") || t(l, "home.default_subtitle");
  const intro = pc("home_intro");
  const lookTitle = pc("lookbook_title");
  const lookBody = pc("lookbook_body");
  const lookImage = pc("lookbook_image");
  const serviceTitle = pc("service_title");
  const serviceBody = pc("service_body");
  const serviceImage = pc("service_image");
  const wa = waLink(store.settings.whatsapp, "");
  const ig = instagramUrl(store.settings.instagram);
  const igHandle = store.settings.instagram.replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/.*$/, "");
  const instaPhotos = all.flatMap((p) => p.images.slice(0, 1).map((i) => ({ img: i.pathBase, id: p.id }))).slice(0, 6);

  // extra parts, only for the layouts that use them
  const layoutUses = heroLayout(store.theme.heroStyle).uses;
  const pool = [...new Set([...slides, ...all.flatMap((p) => p.images.slice(0, 2).map((i) => i.pathBase))])].filter(Boolean);
  const others = pool.filter((x) => x !== slides[0]);
  const tileList = layoutUses.includes("lead") ? [slides[0], ...others].filter(Boolean) : others;
  while (tileList.length && tileList.length < 3) tileList.push(pool[tileList.length % pool.length]);
  const tiles = layoutUses.includes("tiles") && tileList.length
    ? html`<div class="hero-tiles" aria-hidden="true">${tileList.slice(0, 4).map((img, i) => html`<img${i === 0 && layoutUses.includes("lead") ? raw(' class="lead"') : ""} src="${imageUrl(img, 800)}" srcset="${imageSrcset(img)}" sizes="(min-width:900px) 30vw, 60vw" alt="" loading="${i < 2 ? "eager" : "lazy"}" width="800" height="1000" style="--i:${i}">`)}</div>`
    : "";
  const bandWords = [store.name, ...title.split(/\r?\n/).map((x) => x.trim()).filter(Boolean)].slice(0, 3);
  const bandHalf = html`${[0, 1, 2].map(() => bandWords.map((w) => html`<span>${w}</span><i>✦</i>`))}`;
  const band = layoutUses.includes("band") ? html`<div class="hero-band" aria-hidden="true"><div>${bandHalf}${bandHalf}</div></div>` : "";
  const ringText = `${store.name} • ${t(l, "home.shop_now")} • ${store.name} • ${t(l, "home.shop_now")} • `;
  const ring = layoutUses.includes("ring")
    ? html`<a class="hero-ring" href="/store" aria-label="${t(l, "home.shop_now")}"><svg class="ring-text" viewBox="0 0 120 120" direction="ltr" aria-hidden="true"><defs><path id="hl-ring-path" d="M60,60 m-50,0 a50,50 0 1,1 100,0 a50,50 0 1,1 -100,0"/></defs><text><textPath href="#hl-ring-path" textLength="312" lengthAdjust="spacing">${ringText}</textPath></text></svg>${icons.arrow(30)}</a>`
    : "";

  const hero = html`<section class="hero" data-hero>
    <div class="hero-grid">
      <figure class="hero-media${heroVideo ? " has-video" : ""}" ${slides.length > 1 && !heroVideo ? raw("data-slides") : ""}>
        ${heroVideo ? html`<video class="hero-video" src="/uploads/${heroVideo}" ${slides[0] ? raw(`poster="${imageUrl(slides[0], 1600)}"`) : ""} autoplay muted loop playsinline preload="metadata" aria-hidden="true"></video>` : ""}
        ${(heroVideo ? slides.slice(0, 1) : slides).map((img, i) => i
          ? html`<img class="slide" data-src="${imageUrl(img, 1600)}" data-srcset="${imageSrcset(img)}" sizes="(min-width:900px) 50vw, 100vw" alt="" width="1600" height="2000">`
          : html`<img class="slide is-on" src="${imageUrl(img, 1600)}" srcset="${imageSrcset(img)}" sizes="(min-width:900px) 50vw, 100vw" alt="" fetchpriority="high" width="1600" height="2000">`)}
        ${slides.length > 1 && !heroVideo ? html`<div class="slide-bars" aria-hidden="true">${slides.map(() => html`<i><b></b></i>`)}</div>` : ""}
      </figure>
      ${tiles}${band}
      <div class="hero-copy">
        ${store.theme.logoPath
          ? html`<h1 class="hero-name hero-logo"><span class="rise"><img src="/uploads/${store.theme.logoPath}-800.webp" alt="${store.name}" width="800" height="360"></span></h1>`
          : html`<h1 class="hero-name"><span><span class="rise">${store.name}</span></span></h1>`}
        <h2 class="hero-title">${lines(title)}</h2>
        <p class="lede">${subtitle}</p>
        <div class="hero-actions">
          <a class="btn btn-sweep" href="/store"><span>${t(l, "home.shop_now")}</span></a>
          ${onSale.length ? html`<a class="btn btn-ghost btn-sweep" href="/sales"><span>${t(l, "nav.sales")}</span></a>` : ""}
        </div>
      </div>
    </div>
    ${ring}
    <div class="hero-scroll" aria-hidden="true"><span></span></div>
  </section>`;

  const promises = pairLines(getPageContent(db, store.id, "promises", l)).slice(0, 4);
  const PROMISE_ICONS = [icons.truck, icons.check, icons.chat, icons.spark];
  const features = promises.length ? html`<section class="features wrap" data-reveal-group>
    ${promises.map((p, i) => html`<div class="feature" data-reveal>${PROMISE_ICONS[i](26)}<div><strong>${p.a}</strong>${p.b ? html`<span>${p.b}</span>` : ""}</div></div>`)}
  </section>` : html`<section class="features wrap" data-reveal-group>
    <div class="feature" data-reveal>${icons.bag(26)}<div><strong>${t(l, "feat.delivery")}</strong><span>${t(l, "feat.delivery_sub")}</span></div></div>
    <div class="feature" data-reveal>${icons.check(26)}<div><strong>${t(l, "feat.cod")}</strong><span>${t(l, "feat.cod_sub")}</span></div></div>
    ${wa ? html`<a class="feature" data-reveal href="${wa}" target="_blank" rel="noopener">${icons.whatsapp(26)}<div><strong>${t(l, "feat.whatsapp")}</strong><span>${t(l, "feat.whatsapp_sub")}</span></div></a>` : ""}
    ${serviceTitle ? html`<a class="feature" data-reveal href="#service">${icons.plus(26)}<div><strong>${serviceTitle}</strong><span>${serviceBody.split("\n")[0].slice(0, 60)}</span></div></a>` : ""}
  </section>`;

  const categories = cats.length
    ? html`<section class="wrap section">
        <div class="section-head" data-reveal><h2>${t(l, "home.categories")}</h2><a class="link-arrow" href="/store">${t(l, "home.see_all")}</a></div>
        <div class="cat-grid cat-${Math.min(cats.length, 4)}" data-reveal-group>${cats.map(({ c, count, img }, i) => html`<a class="cat-tile" data-reveal style="--i:${i}" href="/store?category=${c.slug}">
          ${img ? html`<img src="${imageUrl(img, 800)}" srcset="${imageSrcset(img)}" sizes="(min-width:760px) 33vw, 50vw" alt="" loading="lazy" width="800" height="1000">` : ""}
          <span class="cat-label"><strong>${categoryName(c, l)}</strong><small>${t(l, "home.cat_count", { n: count })}</small></span></a>`)}</div>
      </section>`
    : "";

  const rail = newIn.length
    ? html`<section class="section rail-section">
        <div class="wrap section-head" data-reveal>
          <h2>${t(l, "home.new_in")}</h2>
          <div class="rail-nav">
            <button class="rail-btn" type="button" data-rail-prev aria-label="${t(l, "home.prev")}">${raw(l === "ar" ? "&rarr;" : "&larr;")}</button>
            <button class="rail-btn" type="button" data-rail-next aria-label="${t(l, "home.next")}">${raw(l === "ar" ? "&larr;" : "&rarr;")}</button>
          </div>
        </div>
        <div class="rail" data-rail tabindex="0" aria-label="${t(l, "home.new_in")}">${newIn.map((p) => html`<div class="rail-item">${productCard(p, l, co)}</div>`)}
          <a class="rail-item rail-more" href="/store"><span>${t(l, "home.see_all")}</span></a></div>
      </section>`
    : html`<section class="wrap section empty"><p>${t(l, "store.empty_store")}</p></section>`;

  const lookbook = lookImage
    ? html`<section class="lookbook" data-reveal-group>
        <figure class="lookbook-media" data-reveal><img data-parallax src="${imageUrl(lookImage, 1600)}" srcset="${imageSrcset(lookImage)}" sizes="(min-width:900px) 55vw, 100vw" alt="" loading="lazy" width="1600" height="2000"></figure>
        <div class="lookbook-copy" data-reveal>
          ${lookTitle ? html`<h2>${lines(lookTitle)}</h2>` : ""}
          ${lookBody ? html`<p>${lookBody}</p>` : ""}
          <a class="btn btn-sweep" href="/store"><span>${t(l, "home.lookbook_cta")}</span></a>
        </div>
      </section>`
    : "";

  const sale = onSale.length
    ? html`<section class="sale-band">
        <div class="wrap section-head" data-reveal><h2>${t(l, "home.sale_band")}</h2><a class="link-arrow" href="/sales">${t(l, "home.sale_cta")}</a></div>
        <div class="wrap">${productGrid(onSale, l, co)}</div>
      </section>`
    : "";

  const service = serviceTitle
    ? html`<section class="service wrap section" id="service" data-reveal-group>
        ${serviceImage ? html`<figure class="service-media" data-reveal><img src="${imageUrl(serviceImage, 1600)}" srcset="${imageSrcset(serviceImage)}" sizes="(min-width:900px) 45vw, 100vw" alt="" loading="lazy" width="1600" height="2000"></figure>` : ""}
        <div class="service-copy" data-reveal>
          <h2>${serviceTitle}</h2>
          <p class="pre">${serviceBody}</p>
          ${wa ? html`<a class="btn btn-wa" href="${waLink(store.settings.whatsapp, serviceTitle)}" target="_blank" rel="noopener">${icons.whatsapp(18)} ${t(l, "home.service_cta")}</a>` : ""}
        </div>
      </section>`
    : "";

  const insta = ig && instaPhotos.length >= 4
    ? html`<section class="insta section wrap">
        <div class="section-head" data-reveal><h2>${t(l, "home.insta_title")}</h2><a class="link-arrow" href="${ig}" target="_blank" rel="noopener">${icons.instagram(18)} @${igHandle}</a></div>
        <div class="insta-grid" data-reveal-group>${instaPhotos.map((x, i) => html`<a class="insta-tile" data-reveal style="--i:${i}" href="${ig}" target="_blank" rel="noopener" aria-label="Instagram @${igHandle}">
          <img src="${imageUrl(x.img, 400)}" alt="" loading="lazy" width="400" height="500"><span>${icons.instagram(22)}</span></a>`)}</div>
      </section>`
    : "";

  // Best sellers: needs at least two pieces that sold, or it says nothing
  const best = bestSellers(db, store.id, 8);
  const bestSec = best.length >= 2
    ? html`<section class="wrap section best-section" data-section="best">
        <div class="section-head" data-reveal><h2>${t(l, "home.best")}</h2><a class="link-arrow" href="/store?sort=best">${t(l, "home.see_all")}</a></div>
        ${productGrid(best.slice(0, store.theme.gridCols === 3 ? 6 : 8), l, co)}
      </section>`
    : "";

  const cols = listCollections(db, store.id);
  const colName = (c: (typeof cols)[number]) => (l === "en" ? c.nameEn || c.nameAr : c.nameAr || c.nameEn);
  const colDesc = (c: (typeof cols)[number]) => (l === "en" ? c.descEn || c.descAr : c.descAr || c.descEn);
  const coverOf = (c: (typeof cols)[number]) => c.cover || all.find((p) => c.productIds.includes(p.id) && p.images.length)?.images[0]?.pathBase || null;
  const trending = cols.filter((c) => c.onHome && !isComing(c) && c.productIds.length).slice(0, 6);
  const collectionsSec = trending.length
    ? html`<section class="wrap section collections-section" data-section="collections">
        <div class="section-head" data-reveal><h2>${t(l, "home.collections")}</h2></div>
        <div class="col-grid col-${Math.min(trending.length, 3)}" data-reveal-group>${trending.map((c, i) => {
          const img = coverOf(c);
          return html`<a class="col-tile" data-reveal style="--i:${i}" href="/collections/${c.slug}">
            ${img ? html`<img src="${imageUrl(img, 800)}" srcset="${imageSrcset(img)}" sizes="(min-width:760px) 33vw, 100vw" alt="" loading="lazy" width="800" height="1000">` : ""}
            <span class="col-label"><strong>${colName(c)}</strong><small>${t(l, "home.cat_count", { n: c.productIds.length })}</small></span></a>`;
        })}</div>
      </section>`
    : "";

  const coming = cols.filter((c) => isComing(c)).sort((a, b) => Date.parse(a.launchAt!) - Date.parse(b.launchAt!));
  const comingFor = (next: (typeof cols)[number] | undefined) => {
    if (!next) return "";
    const nextImg = next.cover;
    return html`<section class="wrap section coming-section" data-section="coming">
        <div class="coming${nextImg ? " has-image" : ""}" data-reveal>
          ${nextImg ? html`<img class="coming-img" src="${imageUrl(nextImg, 1600)}" srcset="${imageSrcset(nextImg)}" sizes="(min-width:900px) 50vw, 100vw" alt="" loading="lazy" width="1600" height="2000">` : ""}
          <div class="coming-copy">
            <p class="coming-kicker">${t(l, "home.coming")}</p>
            <h2>${colName(next)}</h2>
            ${colDesc(next) ? html`<p>${colDesc(next)}</p>` : ""}
            ${countdown(next.launchAt!, l, "l")}
            <a class="btn btn-light" href="/collections/${next.slug}">${t(l, "coming.remind_me")}</a>
          </div>
        </div>
      </section>`;
  };
  const comingSec = comingFor(coming.find((c) => c.onHome));

  const said = homeReviews(db, store.id, 6);
  const reviewsSec = said.length && !store.settings.reviewsOff
    ? html`<section class="wrap section said-section" data-section="reviews">
        <div class="section-head" data-reveal><h2>${t(l, "home.reviews")}</h2></div>
        <div class="said-grid" data-reveal-group>${said.map((r, i) => html`<figure class="said" data-reveal style="--i:${i}">
          ${stars(r.rating)}
          <blockquote dir="auto">${r.body.length > 240 ? r.body.slice(0, 237) + "…" : r.body}</blockquote>
          <figcaption><strong dir="auto">${r.name}</strong>${r.verified ? html` · ${t(l, "reviews.verified")}` : ""}<a href="/store/${r.productId}">${productName({ nameAr: r.productNameAr, nameEn: r.productNameEn }, l)}</a></figcaption>
        </figure>`)}</div>
      </section>`
    : "";

  const sections: Record<HomeSection, unknown> = {
    features,
    intro: intro ? html`<section class="wrap section intro" data-reveal><p>${intro}</p></section>` : "",
    categories, rail, lookbook, sale, service, insta,
    best: bestSec, collections: collectionsSec, coming: comingSec, reviews: reviewsSec,
  };
  // the owner's extra sections from the page builder
  const promiseBlock = (text: string) => {
    const items = pairLines(text).slice(0, 4);
    return items.length ? html`<section class="features wrap" data-reveal-group>
      ${items.map((p, i) => html`<div class="feature" data-reveal>${PROMISE_ICONS[i](26)}<div><strong>${p.a}</strong>${p.b ? html`<span>${p.b}</span>` : ""}</div></div>`)}
    </section>` : "";
  };
  const blockHtml = (b: HomeBlock) => {
    const text = (l === "ar" ? b.textAr || b.textEn : b.textEn || b.textAr).trim();
    if (b.kind === "features") return promiseBlock(text);
    if (b.kind === "intro") return text ? html`<section class="wrap section intro" data-reveal><p>${text}</p></section>` : "";
    return comingFor(b.col ? coming.find((c) => c.slug === b.col) : coming[0]);
  };
  const render = (k: HomeKey) => {
    const b = k.startsWith("b_") ? store.theme.homeBlocks.find((x) => `b_${x.id}` === k) : undefined;
    const inner = b ? blockHtml(b) : sections[k as HomeSection];
    return inner ? styledSection(k, store.theme.sectionStyles[k], inner) : "";
  };
  const body = html`
    ${hero}
    ${store.theme.homeSections.map(render)}
  `;

  return page(ctx, t(l, "nav.home"), `${store.name} — ${subtitle}`, body, {
    image: heroImage ? ctx.origin + imageUrl(heroImage, 1600) : null,
  });
}

/** Wraps a home section in the owner's own background (colour, photo or video), spacing and alignment. */
function styledSection(k: HomeKey, st: SectionStyle | undefined, inner: unknown): unknown {
  if (!st) return inner;
  const cls = ["sec", `sec-pad-${st.pad}`, st.align === "center" ? "sec-center" : "", `sec-bg-${st.bg}`];
  let style = "";
  let media: SafeHtml | "" = "";
  if (st.bg === "color") {
    style = `--sec-bg:${st.color};--sec-text:${onColor(st.color)}`;
    cls.push(onColor(st.color) === "#ffffff" ? "sec-dark" : "sec-light");
  } else if (st.bg === "image" && st.media) {
    media = html`<img class="sec-media" src="${imageUrl(st.media, 1600)}" srcset="${imageSrcset(st.media)}" sizes="100vw" alt="" loading="lazy" width="1600" height="2000">`;
    cls.push("sec-dark");
  } else if (st.bg === "video" && st.media) {
    media = html`<video class="sec-video" src="/uploads/${st.media}" autoplay muted loop playsinline preload="metadata" aria-hidden="true"></video>`;
    cls.push("sec-dark");
  }
  return html`<div class="${cls.filter(Boolean).join(" ")}" data-sec="${k}" ${style ? raw(`style="${style}"`) : ""}>${media}<div class="sec-inner">${inner}</div></div>`;
}
