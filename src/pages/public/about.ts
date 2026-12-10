import { html } from "../../render/html";
import { t } from "../../i18n/index";
import { getPageContent, pairLines } from "../../catalog/content";
import { imageSrcset, imageUrl } from "../../catalog/images";
import { listProducts, productName } from "../../catalog/products";
import { icons } from "../../render/icons";
import { waLink } from "../../orders/whatsapp";
import { storeAddress } from "../../render/layout";
import { page, pageHero } from "./common";
import type { Ctx } from "../context";

const VALUE_ICONS = [icons.spark, icons.check, icons.chat, icons.tag, icons.truck, icons.pin];

export function aboutPage(ctx: Ctx): Response {
  const { db, store, locale: l } = ctx;
  const body = getPageContent(db, store.id, "about_body", l) || t(l, "about.default_body");
  const tagline = getPageContent(db, store.id, "about_tagline", l) || t(l, "about.default_tagline");
  const img = getPageContent(db, store.id, "about_image", l) || getPageContent(db, store.id, "lookbook_image", l) || null;
  const values = pairLines(getPageContent(db, store.id, "about_values", l) || t(l, "about.default_values"));
  const photos = listProducts(db, store.id, { visibleOnly: true, limit: 8 }).filter((p) => p.images[0]).slice(0, 4);
  const paras = body.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  const wa = waLink(store.settings.whatsapp, "");
  const address = storeAddress(store, l);
  return page(ctx, t(l, "about.title"), body.slice(0, 160), html`
    ${pageHero(ctx, { title: t(l, "about.title"), subtitle: tagline, image: img, crumbs: [["/about", t(l, "about.title")]], tone: "dark" })}
    <section class="wrap section about-story">
      <p class="about-lead" data-reveal>${paras[0] ?? ""}</p>
      <div class="about-rest" data-reveal>${paras.slice(1).map((x) => html`<p>${x}</p>`)}</div>
    </section>
    ${values.length ? html`<section class="wrap section tight">
      <div class="values" data-reveal-group>
        ${values.map((v, i) => html`<article class="value" data-reveal><span class="value-icon">${VALUE_ICONS[i % VALUE_ICONS.length](22)}</span><h3>${v.a}</h3>${v.b ? html`<p>${v.b}</p>` : ""}</article>`)}
      </div>
    </section>` : ""}
    ${photos.length >= 3 ? html`<section class="wrap section tight">
      <div class="mosaic" data-reveal-group>
        ${photos.map((p) => html`<a href="/store/${p.id}" data-reveal><img src="${imageUrl(p.images[0].pathBase, 800)}" srcset="${imageSrcset(p.images[0].pathBase)}" sizes="(min-width:900px) 25vw, 50vw" alt="${productName(p, l)}" loading="lazy"></a>`)}
      </div>
    </section>` : ""}
    <section class="wrap section">
      <div class="cta-band" data-reveal>
        <div><h2>${t(l, "about.visit_title")}</h2>${address ? html`<p>${address}</p>` : ""}</div>
        <div class="cta-actions">
          <a class="btn btn-sweep" href="/store"><span>${t(l, "home.see_all")}</span></a>
          ${wa ? html`<a class="btn btn-wa" href="${wa}" target="_blank" rel="noopener">${icons.whatsapp(18)} ${t(l, "contact.whatsapp")}</a>` : ""}
        </div>
      </div>
    </section>`);
}
