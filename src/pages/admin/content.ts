import { localInputToIso } from "../../catalog/time";
import { saveVideo, deleteMedia } from "../../catalog/media";
import { html } from "../../render/html";
import { ta } from "../../i18n/admin";
import { t } from "../../i18n/index";
import { applySale, clearSale, listCategories, listProducts, categoryName, productName } from "../../catalog/products";
import { effectivePrice, formatMoney, isOnSale } from "../../catalog/pricing";
import { getPageValue, setPageContent, type PageKey } from "../../catalog/content";
import { imageUrl, saveUpload, UploadError } from "../../catalog/images";
import { waLink } from "../../orders/whatsapp";
import { redirect } from "../context";
import { adminLayout, csrfField, fall, fmtDate, fstr, owner } from "./shared";

// ---------- sales ----------
export const salesAdmin = owner((ctx) => {
  const l = ctx.locale;
  const all = listProducts(ctx.db, ctx.store.id, {});
  const onSale = all.filter((p) => isOnSale(p));
  const cats = listCategories(ctx.db, ctx.store.id);
  const n = ctx.url.searchParams.get("n");
  const err = ctx.url.searchParams.get("err");
  const body = html`
  <p class="a-muted">${ta(l, "a.s.intro")}</p>
  <form method="post" action="/admin/sales" class="a-form a-card">
    ${csrfField(ctx)}<input type="hidden" name="action" value="apply">
    <div class="a-grid2">
      <label class="a-field"><span>${ta(l, "a.s.percent")}</span><input name="percent" inputmode="numeric" required placeholder="20" dir="ltr"></label>
      <label class="a-field"><span>${ta(l, "a.s.ends")}</span><input name="endsAt" type="date" dir="ltr"></label>
      ${cats.length ? html`<label class="a-field"><span>${ta(l, "a.s.category")}</span><select name="categoryId"><option value="">—</option>${cats.map((c) => html`<option value="${c.id}">${categoryName(c, l)}</option>`)}</select></label>` : ""}
    </div>
    <fieldset class="a-fieldset"><legend>${ta(l, "a.s.pick")}</legend>
      <div class="a-picks">${all.filter((p) => !isOnSale(p)).map((p) => html`<label class="a-pick"><input type="checkbox" name="product" value="${p.id}">
        ${p.images[0] ? html`<img src="${imageUrl(p.images[0].pathBase, 400)}" alt="" loading="lazy">` : html`<span class="a-ph"></span>`}
        <span>${productName(p, l)}<br><span class="a-muted">${formatMoney(effectivePrice(p), l)}</span></span></label>`)}</div>
    </fieldset>
    <div class="a-actions"><button class="a-btn" type="submit">${ta(l, "a.s.apply")}</button></div>
  </form>
  <section class="a-card"><h2>${ta(l, "a.s.current")}</h2>
    ${onSale.length ? html`<ul class="a-list">${onSale.map((p) => html`<li class="a-row">
        <span>${productName(p, l)} <span class="a-muted"><s>${formatMoney(p.oldPrice!, l)}</s> ${formatMoney(p.price, l)}${p.saleEndsAt ? ` · ${fmtDate(p.saleEndsAt, l)}` : ""}</span></span>
        <form method="post" action="/admin/sales">${csrfField(ctx)}<input type="hidden" name="action" value="clear"><input type="hidden" name="product" value="${p.id}"><button class="a-linkbtn" type="submit">${ta(l, "a.s.end")}</button></form>
      </li>`)}</ul>` : html`<p class="a-muted">${ta(l, "a.s.none")}</p>`}
  </section>`;
  return adminLayout(ctx, {
    title: ta(l, "a.s.title"), body, active: "/admin/sales",
    flash: n ? ta(l, "a.s.applied", { n }) : ctx.url.searchParams.get("ok") ? ta(l, "a.saved") : null,
    error: err ? ta(l, "a.s.err") : null,
  });
});

export const salesSubmit = owner((ctx) => {
  const ids = fall(ctx.form, "product").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (fstr(ctx.form, "action") === "clear") {
    clearSale(ctx.db, ctx.store.id, ids);
    return redirect("/admin/sales?ok=saved");
  }
  const percent = parseInt(fstr(ctx.form, "percent", 3), 10);
  const catId = parseInt(fstr(ctx.form, "categoryId", 12), 10);
  const endsRaw = fstr(ctx.form, "endsAt", 10);
  const endsAt = /^\d{4}-\d{2}-\d{2}$/.test(endsRaw) ? localInputToIso(`${endsRaw}T23:59`) : null;
  if (!(percent >= 1 && percent <= 90) || (!ids.length && !Number.isInteger(catId))) return redirect("/admin/sales?err=1");
  const n = applySale(ctx.db, ctx.store.id, ids.length ? { productIds: ids, percent, endsAt } : { categoryId: catId, percent, endsAt });
  return redirect(`/admin/sales?n=${n}`);
});

// ---------- pages ----------
const TEXT_KEYS: PageKey[] = ["hero_title", "hero_subtitle", "home_intro", "about_body", "announcement", "lookbook_title", "lookbook_body", "service_title", "service_body", "about_tagline", "about_values", "contact_intro", "faq", "promises", "size_guide", "returns_policy"];
const VIDEO_KEYS: PageKey[] = ["hero_video", "store_video", "sales_video", "contact_video"];
const IMAGE_KEYS: PageKey[] = ["hero_image", "hero2_image", "hero3_image", "about_image", "lookbook_image", "service_image", "store_banner", "sales_banner", "contact_banner"];

export const pagesAdmin = owner((ctx) => {
  const l = ctx.locale;
  const v = (k: PageKey) => getPageValue(ctx.db, ctx.store.id, k);
  const err = ctx.url.searchParams.get("err");
  const pair = (k: PageKey, label: string, area = false, help = "") => {
    const val = v(k);
    return html`<fieldset class="a-fieldset"><legend>${label}</legend>${help ? html`<small class="a-help">${help}</small>` : ""}<div class="a-grid2">
      <label class="a-field"><span>${ta(l, "a.pg.ar")}</span>${area ? html`<textarea name="${k}_ar" rows="6" dir="rtl">${val.ar}</textarea>` : html`<input name="${k}_ar" value="${val.ar}" dir="rtl">`}</label>
      <label class="a-field"><span>${ta(l, "a.pg.en")}</span>${area ? html`<textarea name="${k}_en" rows="6" dir="ltr">${val.en}</textarea>` : html`<input name="${k}_en" value="${val.en}" dir="ltr">`}</label>
    </div></fieldset>`;
  };
  const imageField = (k: PageKey, label: string) => {
    const cur = v(k).ar;
    return html`<div class="a-field"><label for="pg-${k}">${label}</label>
      ${cur ? html`<img class="a-thumb" src="${imageUrl(cur, 400)}" alt="">` : ""}
      <input id="pg-${k}" type="file" name="${k}" accept="image/*">
      ${cur ? html`<label class="a-check"><input type="checkbox" name="remove_${k}" value="1"> ${ta(l, "a.pg.remove_photo")}</label>` : ""}</div>`;
  };
  const videoField = (k: PageKey, label: string) => {
    const cur = v(k).ar;
    return html`<div class="a-field a-video-field"><label for="pg-${k}">${label}</label>
      ${cur ? html`<video class="a-thumb" src="/uploads/${cur}" muted playsinline preload="metadata"></video>` : ""}
      <input id="pg-${k}" type="file" name="${k}" accept="video/mp4,video/webm,video/quicktime">
      <small>${ta(l, "a.pg.video_help")}</small>
      ${cur ? html`<label class="a-check"><input type="checkbox" name="remove_${k}" value="1"> ${ta(l, "a.pg.remove_video")}</label>` : ""}</div>`;
  };
  const body = html`
  ${err ? html`<p class="a-error" role="alert">${t(l, err as any)}</p>` : ""}
  <form method="post" action="/admin/pages" enctype="multipart/form-data" class="a-form a-pages">
    ${csrfField(ctx)}
    <nav class="a-tabs" aria-label="${ta(l, "a.pg.title")}">
      <a href="#pg-home">${ta(l, "a.pg.home")}</a><a href="#pg-about">${ta(l, "a.pg.about")}</a><a href="#pg-contact">${ta(l, "a.pg.contact")}</a><a href="#pg-banners">${ta(l, "a.pg.banners")}</a><a href="#pg-announce">${ta(l, "a.pg.announce")}</a>
    </nav>
    <section class="a-card" id="pg-home"><h2>${ta(l, "a.pg.home")}</h2>
      <h3 class="a-sub">${ta(l, "a.pg.hero")}</h3>
      ${pair("hero_title", ta(l, "a.pg.hero_title"))}
      ${pair("hero_subtitle", ta(l, "a.pg.hero_subtitle"))}
      <div class="a-grid3">${imageField("hero_image", ta(l, "a.pg.hero_image"))}${imageField("hero2_image", ta(l, "a.pg.hero_image") + " 2")}${imageField("hero3_image", ta(l, "a.pg.hero_image") + " 3")}</div>
      ${videoField("hero_video", ta(l, "a.pg.hero_video"))}
      ${pair("home_intro", ta(l, "a.pg.home_intro"), true)}
      <h3 class="a-sub">${ta(l, "a.pg.lookbook")}</h3>
      ${pair("lookbook_title", ta(l, "a.pg.hero_title"))}
      ${pair("lookbook_body", ta(l, "a.pg.text"), true)}
      ${imageField("lookbook_image", ta(l, "a.pg.photo"))}
      <h3 class="a-sub">${ta(l, "a.pg.service")}</h3>
      ${pair("service_title", ta(l, "a.pg.hero_title"))}
      ${pair("service_body", ta(l, "a.pg.text"), true)}
      ${imageField("service_image", ta(l, "a.pg.photo"))}
    </section>
    <section class="a-card" id="pg-about"><h2>${ta(l, "a.pg.about")}</h2>
      ${pair("about_tagline", ta(l, "a.pg.about_tagline"), false, ta(l, "a.pg.default_help"))}
      ${pair("about_body", ta(l, "a.pg.about_body"), true)}
      ${pair("about_values", ta(l, "a.pg.values"), true, `${ta(l, "a.pg.values_help")} — ${ta(l, "a.pg.default_help")}`)}
      ${imageField("about_image", ta(l, "a.pg.about_image"))}
    </section>
    <section class="a-card" id="pg-contact"><h2>${ta(l, "a.pg.contact")}</h2>
      ${pair("contact_intro", ta(l, "a.pg.contact_intro"), false, ta(l, "a.pg.default_help"))}
      ${pair("faq", ta(l, "a.pg.faq"), true, `${ta(l, "a.pg.pairs_help")} — ${ta(l, "a.pg.default_help")}`)}
      ${pair("size_guide", ta(l, "a.pg.size_guide"), true, `${ta(l, "a.pg.size_help")} — ${ta(l, "a.pg.default_help")}`)}
    </section>
    <section class="a-card" id="pg-returns"><h2>${ta(l, "a.pg.returns")}</h2>
      ${pair("returns_policy", ta(l, "a.pg.returns_text"), true, `${ta(l, "a.pg.returns_help")} — ${ta(l, "a.pg.default_help")}`)}
    </section>
    <section class="a-card" id="pg-banners"><h2>${ta(l, "a.pg.banners")}</h2>
      <p class="a-muted a-small">${ta(l, "a.pg.banners_help")}</p>
      <div class="a-grid3">${imageField("store_banner", ta(l, "a.pg.store_banner"))}${imageField("sales_banner", ta(l, "a.pg.sales_banner"))}${imageField("contact_banner", ta(l, "a.pg.contact_banner"))}</div>
      <div class="a-grid3">${videoField("store_video", ta(l, "a.pg.store_banner") + " · " + ta(l, "a.pg.video"))}${videoField("sales_video", ta(l, "a.pg.sales_banner") + " · " + ta(l, "a.pg.video"))}${videoField("contact_video", ta(l, "a.pg.contact_banner") + " · " + ta(l, "a.pg.video"))}</div>
    </section>
    <section class="a-card" id="pg-announce"><h2>${ta(l, "a.pg.announce")}</h2>
      ${pair("announcement", ta(l, "a.pg.announce_help"))}
      ${pair("promises", ta(l, "a.pg.promises"), true, `${ta(l, "a.pg.promises_help")} — ${ta(l, "a.pg.default_help")}`)}
    </section>
    <div class="a-actions a-sticky"><button class="a-btn" type="submit">${ta(l, "a.save")}</button></div>
  </form>`;
  return adminLayout(ctx, { title: ta(l, "a.pg.title"), body, active: "/admin/pages", flash: ctx.url.searchParams.get("ok") ? ta(l, "a.saved") : null });
});

export const pagesSubmit = owner(async (ctx) => {
  for (const k of TEXT_KEYS) {
    // only touch fields that were on the submitted form
    if (!ctx.form?.has(`${k}_ar`) && !ctx.form?.has(`${k}_en`)) continue;
    setPageContent(ctx.db, ctx.store.id, k, fstr(ctx.form, `${k}_ar`, 4000), fstr(ctx.form, `${k}_en`, 4000));
  }
  for (const k of IMAGE_KEYS) {
    if (fstr(ctx.form, `remove_${k}`) === "1") setPageContent(ctx.db, ctx.store.id, k, "", "");
    const f = ctx.form?.get(k);
    if (f instanceof File && f.size > 0) {
      try {
        const { pathBase } = await saveUpload(ctx.store.id, f);
        setPageContent(ctx.db, ctx.store.id, k, pathBase, pathBase);
      } catch (e) {
        if (e instanceof UploadError) return redirect(`/admin/pages?err=${e.messageKey}`);
        throw e;
      }
    }
  }
  for (const k of VIDEO_KEYS) {
    const old = getPageValue(ctx.db, ctx.store.id, k).ar;
    if (fstr(ctx.form, `remove_${k}`) === "1") { deleteMedia(old); setPageContent(ctx.db, ctx.store.id, k, "", ""); }
    const f = ctx.form?.get(k);
    if (f instanceof File && f.size > 0) {
      try {
        const rel = await saveVideo(ctx.store.id, f);
        deleteMedia(old);
        setPageContent(ctx.db, ctx.store.id, k, rel, rel);
      } catch (e) {
        if (e instanceof UploadError) return redirect(`/admin/pages?err=${e.messageKey}`);
        throw e;
      }
    }
  }
  return redirect("/admin/pages?ok=saved");
});

// ---------- messages ----------
export const messagesAdmin = owner((ctx) => {
  const l = ctx.locale;
  const rows = ctx.db.query("SELECT * FROM messages WHERE store_id = ? ORDER BY id DESC LIMIT 200").all(ctx.store.id) as any[];
  ctx.db.query("UPDATE messages SET read = 1 WHERE store_id = ? AND read = 0").run(ctx.store.id);
  const body = rows.length
    ? html`<ul class="a-msgs">${rows.map((m) => {
        const wa = m.phone ? waLink(m.phone, "") : null;
        return html`<li class="a-card ${m.read ? "" : "unread"}"><p><strong>${m.name}</strong> ${m.phone ? html`<span class="a-muted" dir="ltr">${m.phone}</span>` : ""} <span class="a-muted">· ${fmtDate(m.created_at, l)}</span></p>
          <p class="a-msg-body">${m.body}</p>${wa ? html`<a class="a-btn a-green" href="${wa}" target="_blank" rel="noopener">${ta(l, "a.m.reply")}</a>` : ""}</li>`;
      })}</ul>`
    : html`<p class="a-card a-muted">${ta(l, "a.m.empty")}</p>`;
  return adminLayout(ctx, { title: ta(l, "a.m.title"), body, active: "/admin/messages" });
});
