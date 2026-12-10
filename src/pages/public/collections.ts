// A collection's own page. Before launch: the teaser, a countdown and "remind me" (no pieces shown).
import { html, raw } from "../../render/html";
import { t } from "../../i18n/index";
import { collectionBySlug, isComing, tidyStore, addSignup } from "../../catalog/collections";
import { getProductsByIds } from "../../catalog/products";
import { imageUrl } from "../../catalog/images";
import { normalizePhone } from "../../orders/whatsapp";
import { readForm, redirect, str, type Ctx } from "../context";
import { cardOpts, countdown, notFound, page, pageHero, productGrid } from "./common";

export function collectionPage(ctx: Ctx): Response {
  const { db, store, locale: l } = ctx;
  tidyStore(db, store.id);
  const c = collectionBySlug(db, store.id, ctx.params.slug ?? "");
  if (!c) return notFound(ctx);
  const name = (l === "en" ? c.nameEn || c.nameAr : c.nameAr || c.nameEn) || store.name;
  const desc = l === "en" ? c.descEn || c.descAr : c.descAr || c.descEn;
  const coming = isComing(c);
  const products = coming ? [] : getProductsByIds(db, store.id, c.productIds);
  const msg = ctx.url.searchParams.get("signed");
  const crumbs: [string, string][] = [[`/collections/${c.slug}`, name]];
  const body = coming
    ? html`${pageHero(ctx, { title: name, subtitle: desc || undefined, image: c.cover, tone: c.cover ? "dark" : "accent", crumbs })}
      <section class="wrap section coming-page">
        <p class="coming-kicker">${t(l, "coming.opens_in")}</p>
        ${countdown(c.launchAt!, l, "l")}
        ${msg === "1" ? html`<p class="form-ok" role="status">${t(l, "coming.signed")}</p>` : msg === "0" ? html`<p class="form-error" role="alert">${t(l, "product.notify_bad")}</p>` : ""}
        <form method="post" action="/collections/${c.slug}/notify" class="coming-form">
          <label class="field"><span class="label">${t(l, "coming.phone_q")}</span><input class="input" name="phone" type="tel" inputmode="tel" dir="ltr" required placeholder="059…" autocomplete="tel"></label>
          <button class="btn" type="submit">${t(l, "coming.remind_me")}</button>
        </form>
        <p class="muted small">${t(l, "coming.privacy")}</p>
      </section>`
    : html`${pageHero(ctx, { title: name, subtitle: desc || undefined, image: c.cover, tone: c.cover ? "dark" : "plain", crumbs })}
      <section class="wrap section tight">
        ${products.length ? productGrid(products, l, cardOpts(ctx)) : html`<div class="empty"><p>${t(l, "store.empty_store")}</p><a class="btn btn-ghost" href="/store">${t(l, "home.see_all")}</a></div>`}
      </section>`;
  return page(ctx, name, desc?.slice(0, 160) || `${name} — ${store.name}`, body, { image: c.cover ? ctx.origin + imageUrl(c.cover, 1600) : null });
}

export async function collectionSignup(ctx: Ctx): Promise<Response> {
  const c = collectionBySlug(ctx.db, ctx.store.id, ctx.params.slug ?? "");
  if (!c || !isComing(c)) return c ? redirect(`/collections/${c.slug}`) : notFound(ctx);
  const form = await readForm(ctx.req);
  const phone = form ? normalizePhone(str(form, "phone", 30)) : null;
  if (!phone) return redirect(`/collections/${c.slug}?signed=0`);
  const n = (ctx.db.query("SELECT COUNT(*) n FROM coming_signups WHERE collection_id = ?").get(c.id) as any).n;
  if (n < 5000) addSignup(ctx.db, ctx.store.id, c.id, phone);
  return redirect(`/collections/${c.slug}?signed=1`);
}
void raw;
