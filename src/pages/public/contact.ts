import { html } from "../../render/html";
import { t } from "../../i18n/index";
import { icons } from "../../render/icons";
import { directionsUrl, instagramUrl, mapEmbedSrc, safeUrl, storeAddress, storeHours } from "../../render/layout";
import { getPageContent, pairLines } from "../../catalog/content";
import { telLink, waLink } from "../../orders/whatsapp";
import { banner, bannerVideo, page, pageHero } from "./common";
import { readForm, redirect, str, type Ctx } from "../context";

function contactBody(ctx: Ctx, state: { sent?: boolean; error?: boolean; values?: Record<string, string> }) {
  const { store, locale: l } = ctx;
  const s = store.settings;
  const wa = waLink(s.whatsapp, "");
  const tel = telLink(s.phone || s.whatsapp);
  const ig = instagramUrl(s.instagram);
  const map = safeUrl(s.mapUrl);
  const address = storeAddress(store, l);
  const hours = storeHours(store, l);
  const v = state.values ?? {};
  const intro = getPageContent(ctx.db, store.id, "contact_intro", l) || t(l, "contact.default_intro");
  const faq = pairLines(getPageContent(ctx.db, store.id, "faq", l) || t(l, "contact.default_faq"));
  const igHandle = s.instagram.replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/.*$/, "");
  const mapSrc = mapEmbedSrc(store);
  const dir = directionsUrl(store);
  return html`
  ${pageHero(ctx, { title: t(l, "contact.title"), image: banner(ctx, "contact_banner"), video: bannerVideo(ctx, "contact_video"), tone: banner(ctx, "contact_banner") ? "dark" : undefined, subtitle: intro, crumbs: [["/contact", t(l, "contact.title")]] })}
  <section class="wrap section tight">
    <div class="reach" data-reveal-group>
      ${wa ? html`<a class="reach-tile is-wa" href="${wa}" target="_blank" rel="noopener" data-reveal>${icons.whatsapp(26)}<strong>${t(l, "contact.whatsapp")}</strong><span dir="ltr">${s.whatsapp}</span></a>` : ""}
      ${tel ? html`<a class="reach-tile" href="${tel}" data-reveal>${icons.phone(26)}<strong>${t(l, "contact.call")}</strong><span dir="ltr">${s.phone || s.whatsapp}</span></a>` : ""}
      ${ig ? html`<a class="reach-tile" href="${ig}" target="_blank" rel="noopener" data-reveal>${icons.instagram(26)}<strong>${t(l, "contact.instagram")}</strong><span dir="ltr">@${igHandle}</span></a>` : ""}
      ${dir ? html`<a class="reach-tile" href="${dir}" target="_blank" rel="noopener" data-reveal>${icons.pin(26)}<strong>${t(l, "contact.map")}</strong><span>${address}</span></a>` : ""}
    </div>
  </section>
  <section class="wrap section tight contact-grid">
    <div class="contact-side" data-reveal>
      ${mapSrc ? html`<div class="contact-map"><iframe src="${mapSrc}" title="${t(l, "contact.map")}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe></div>` : ""}
      <ul class="contact-list">
        ${address ? html`<li>${icons.pin()}<div><strong>${t(l, "contact.address")}</strong>${address}${map || dir ? html`<br><a class="link" href="${map || dir}" target="_blank" rel="noopener">${t(l, "contact.map")}</a>` : ""}</div></li>` : ""}
        ${hours ? html`<li>${icons.clock()}<div><strong>${t(l, "contact.hours")}</strong><span class="pre">${hours}</span></div></li>` : ""}
      </ul>
    </div>
    <form class="stack contact-form" method="post" action="/contact" novalidate data-reveal>
      <h2>${t(l, "contact.form_title")}</h2>
      ${state.sent ? html`<p class="form-ok" role="status">${t(l, "contact.sent")}</p>` : ""}
      ${state.error ? html`<p class="form-error" role="alert">${t(l, "contact.error")}</p>` : ""}
      <div class="field"><label for="c-name">${t(l, "contact.name")}</label><input class="input" id="c-name" name="name" required maxlength="80" autocomplete="name" value="${v.name ?? ""}" ${state.error && !v.name ? html`aria-invalid="true"` : ""}></div>
      <div class="field"><label for="c-phone">${t(l, "contact.phone")}</label><input class="input" id="c-phone" name="phone" type="tel" inputmode="tel" maxlength="30" autocomplete="tel" value="${v.phone ?? ""}" dir="ltr"></div>
      <div class="field"><label for="c-body">${t(l, "contact.message")}</label><textarea class="input" id="c-body" name="body" required maxlength="2000" ${state.error && !v.body ? html`aria-invalid="true"` : ""}>${v.body ?? ""}</textarea></div>
      <div class="hp" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>
      <button class="btn btn-sweep" type="submit"><span>${t(l, "contact.send")}</span></button>
    </form>
  </section>
  ${faq.length ? html`<section class="wrap section faq" id="faq">
    <h2>${t(l, "contact.faq_title")}</h2>
    <div class="faq-list">${faq.map((f, i) => html`<details ${i === 0 ? html`open` : ""}><summary>${f.a}${icons.plus(18)}</summary>${f.b ? html`<p>${f.b}</p>` : ""}</details>`)}</div>
  </section>` : ""}`;
}

export function contactPage(ctx: Ctx): Response {
  return page(ctx, t(ctx.locale, "contact.title"), `${t(ctx.locale, "contact.title")} — ${ctx.store.name}`,
    contactBody(ctx, { sent: ctx.url.searchParams.get("sent") === "1" }));
}

export async function contactSubmit(ctx: Ctx): Promise<Response> {
  const form = await readForm(ctx.req);
  if (!form) return redirect("/contact");
  if (str(form, "website")) return redirect("/contact?sent=1");
  const values = { name: str(form, "name", 80), phone: str(form, "phone", 30), body: str(form, "body", 2000) };
  if (!values.name || !values.body) {
    return page(ctx, t(ctx.locale, "contact.title"), "", contactBody(ctx, { error: true, values }), { status: 400 });
  }
  ctx.db.query("INSERT INTO messages (store_id, name, phone, body) VALUES (?, ?, ?, ?)").run(ctx.store.id, values.name, values.phone, values.body);
  return redirect("/contact?sent=1");
}
