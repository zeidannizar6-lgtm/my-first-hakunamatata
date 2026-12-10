// Owner's page builder: a list of pages (limited by the plan) and a block editor for each one.
import { html, raw, type SafeHtml } from "../../render/html";
import { ta, type AdminKey } from "../../i18n/admin";
import { t } from "../../i18n/index";
import { imageUrl, saveUpload, UploadError } from "../../catalog/images";
import { saveVideo, isVideoPath, deleteMedia } from "../../catalog/media";
import { listCategories, categoryName } from "../../catalog/products";
import {
  BLOCK_TYPES, createSitePage, deleteSitePage, getSitePage, listSitePages, newBlockId, pageLimit, saveSitePage, PageLimitError,
  type Block, type BlockType, type SitePage,
} from "../../catalog/site-pages";
import { redirect } from "../context";
import { adminLayout, adminNotFound, csrfField, fstr, owner, type AdminCtx } from "./shared";

const ICON: Record<BlockType, string> = { heading: "H", text: "¶", image: "▣", video: "▶", image_text: "◧", banner: "▭", gallery: "▦", button: "⬭", faq: "?", products: "◫", spacer: "↕" };

function listView(ctx: AdminCtx, state: { error?: string; status?: number } = {}): Response {
  const l = ctx.locale;
  const pages = listSitePages(ctx.db, ctx.store.id);
  const limit = pageLimit(ctx.db, ctx.store.id);
  const full = pages.length >= limit;
  const body = html`
  <p class="a-lead">${ta(l, "a.sp.lead")}</p>
  <p class="sp-count"><strong>${ta(l, "a.sp.used", { n: pages.length, max: limit })}</strong>${full ? html` · <span class="a-muted">${ta(l, "a.sp.full")}</span>` : ""}</p>
  ${pages.length ? html`<ul class="sp-list">${pages.map((p) => html`<li class="a-card">
    <div><strong>${l === "ar" ? p.titleAr || p.titleEn : p.titleEn || p.titleAr}</strong> ${p.visible ? "" : html`<span class="a-pill">${ta(l, "a.sp.hidden")}</span>`}<br><code dir="ltr" class="a-muted">/p/${p.slug}</code> <span class="a-muted">· ${ta(l, "a.sp.blocks", { n: p.blocks.length })}</span></div>
    <span class="a-actions"><a class="a-btn a-ghost" href="/p/${p.slug}" target="_blank" rel="noopener">${ta(l, "a.view_site")}</a><a class="a-btn" href="/admin/site-pages/${p.id}">${ta(l, "a.sp.edit")}</a></span>
  </li>`)}</ul>` : html`<p class="a-card a-muted">${ta(l, "a.sp.none")}</p>`}
  ${full ? "" : html`<section class="a-card"><h2>${ta(l, "a.sp.new")}</h2>
    <form method="post" action="/admin/site-pages" class="a-grid2">${csrfField(ctx)}
      <label class="a-field"><span>${ta(l, "a.sp.title_ar")}</span><input name="title_ar" dir="rtl" maxlength="120" required></label>
      <label class="a-field"><span>${ta(l, "a.sp.title_en")}</span><input name="title_en" dir="ltr" maxlength="120"></label>
      <div><button class="a-btn" type="submit">${ta(l, "a.sp.create")}</button></div>
    </form></section>`}`;
  return adminLayout(ctx, { title: ta(l, "a.nav.site_pages"), body, active: "/admin/site-pages", status: state.status, error: state.error, flash: ctx.url.searchParams.get("ok") === "deleted" ? ta(l, "a.deleted") : null });
}

export const sitePagesList = owner((ctx) => listView(ctx));

export const sitePageCreate = owner((ctx) => {
  const titleAr = fstr(ctx.form, "title_ar", 120), titleEn = fstr(ctx.form, "title_en", 120);
  if (!titleAr && !titleEn) return listView(ctx, { error: ta(ctx.locale, "a.sp.need_title"), status: 400 });
  try {
    const id = createSitePage(ctx.db, ctx.store.id, { titleAr: titleAr || titleEn, titleEn });
    return redirect(`/admin/site-pages/${id}`);
  } catch (e) {
    if (e instanceof PageLimitError) return listView(ctx, { error: ta(ctx.locale, "a.sp.full"), status: 400 });
    throw e;
  }
});

function blockEditor(ctx: AdminCtx, b: Block, i: number, n: number): SafeHtml {
  const l = ctx.locale;
  const k = (f: string) => `b_${b.id}_${f}`;
  const pair = (f: "text" | "title" | "label", label: string, area = false) => html`<div class="a-grid2">
    <label class="a-field"><span>${label} · ${ta(l, "a.pg.ar")}</span>${area ? html`<textarea name="${k(`${f}_ar`)}" rows="4" dir="rtl">${(b as any)[`${f}_ar`] ?? ""}</textarea>` : html`<input name="${k(`${f}_ar`)}" value="${(b as any)[`${f}_ar`] ?? ""}" dir="rtl">`}</label>
    <label class="a-field"><span>${label} · ${ta(l, "a.pg.en")}</span>${area ? html`<textarea name="${k(`${f}_en`)}" rows="4" dir="ltr">${(b as any)[`${f}_en`] ?? ""}</textarea>` : html`<input name="${k(`${f}_en`)}" value="${(b as any)[`${f}_en`] ?? ""}" dir="ltr">`}</label></div>`;
  const opts = (f: "size" | "side" | "align", values: [string, AdminKey][]) => html`<fieldset class="a-opts"><legend>${ta(l, `a.sp.f_${f}` as AdminKey)}</legend>
    ${values.map(([v, key]) => html`<label class="a-opt"><input type="radio" name="${k(f)}" value="${v}" ${(b as any)[f] === v ? raw("checked") : ""}><span>${ta(l, key)}</span></label>`)}</fieldset>`;
  const media = (accept: string, help: AdminKey) => html`<div class="a-field sp-media">
    ${b.media ? (isVideoPath(b.media) ? html`<video src="/uploads/${b.media}" muted playsinline preload="metadata"></video>` : html`<img src="${imageUrl(b.media, 400)}" alt="">`) : ""}
    <label>${ta(l, "a.sp.f_file")}<input type="file" name="${k("file")}" accept="${accept}"></label><small>${ta(l, help)}</small></div>`;
  const link = html`<div class="a-grid2">${pair("label", ta(l, "a.sp.f_label"))}</div><label class="a-field"><span>${ta(l, "a.sp.f_link")}</span><input name="${k("link")}" value="${b.link ?? ""}" dir="ltr" placeholder="/store  ·  /contact  ·  https://…"></label>`;
  const sizes: [string, AdminKey][] = [["s", "a.sp.s"], ["m", "a.sp.m"], ["l", "a.sp.l"]];
  const aligns: [string, AdminKey][] = [["start", "a.d.al_start"], ["center", "a.d.al_center"]];
  let fields: SafeHtml | string = "";
  switch (b.type) {
    case "heading": fields = html`${pair("text", ta(l, "a.sp.f_heading"))}${opts("size", sizes)}${opts("align", aligns)}`; break;
    case "text": fields = html`${pair("text", ta(l, "a.sp.f_text"), true)}<small class="a-muted">${ta(l, "a.sp.text_help")}</small>${opts("align", aligns)}`; break;
    case "image": fields = html`${media("image/*", "a.sp.photo_help")}${pair("text", ta(l, "a.sp.f_caption"))}${opts("size", sizes)}`; break;
    case "video": fields = html`${media("video/mp4,video/webm,video/quicktime", "a.pg.video_help")}${pair("text", ta(l, "a.sp.f_caption"))}`; break;
    case "image_text": fields = html`${media("image/*", "a.sp.photo_help")}${pair("title", ta(l, "a.sp.f_heading"))}${pair("text", ta(l, "a.sp.f_text"), true)}${link}${opts("side", [["start", "a.sp.side_start"], ["end", "a.sp.side_end"]])}`; break;
    case "banner": fields = html`${media("image/*,video/mp4,video/webm,video/quicktime", "a.sp.banner_help")}${pair("title", ta(l, "a.sp.f_heading"))}${pair("text", ta(l, "a.sp.f_text"))}${link}${opts("align", aligns)}${opts("size", sizes)}`; break;
    case "gallery": fields = html`<div class="sp-gallery">${(b.medias ?? []).map((m, j) => html`<label class="sp-thumb"><img src="${imageUrl(m, 400)}" alt=""><span class="a-check"><input type="checkbox" name="${k(`rm_${j}`)}" value="1"> ${ta(l, "a.d.remove")}</span></label>`)}</div>
      <label class="a-field"><span>${ta(l, "a.sp.f_photos")}</span><input type="file" name="${k("files")}" accept="image/*" multiple></label><small class="a-muted">${ta(l, "a.sp.gallery_help")}</small>`; break;
    case "button": fields = html`${link}${opts("align", aligns)}`; break;
    case "faq": fields = html`${pair("text", ta(l, "a.sp.f_faq"), true)}<small class="a-muted">${ta(l, "a.sp.faq_help")}</small>`; break;
    case "products": {
      const cats = listCategories(ctx.db, ctx.store.id);
      fields = html`<div class="a-grid2"><label class="a-field"><span>${ta(l, "a.sp.f_category")}</span><select name="${k("category")}"><option value="">${ta(l, "a.sp.newest")}</option>${cats.map((c) => html`<option value="${c.slug}" ${b.category === c.slug ? raw("selected") : ""}>${categoryName(c, l)}</option>`)}</select></label>
        <label class="a-field"><span>${ta(l, "a.sp.f_count")}</span><input type="number" name="${k("count")}" min="2" max="12" value="${b.count ?? 4}"></label></div>${pair("title", ta(l, "a.sp.f_heading"))}`;
      break;
    }
    case "spacer": fields = opts("size", sizes); break;
  }
  return html`<li class="a-card sp-block" id="b-${b.id}">
    <div class="sp-block-head"><span class="sp-icon" aria-hidden="true">${ICON[b.type]}</span><strong>${ta(l, `a.sp.t_${b.type}` as AdminKey)}</strong>
      <span class="a-actions">
        <button class="a-icon-btn" name="op" value="up:${b.id}" ${i === 0 ? raw("disabled") : ""} aria-label="${ta(l, "a.d.move_up")}">↑</button>
        <button class="a-icon-btn" name="op" value="down:${b.id}" ${i === n - 1 ? raw("disabled") : ""} aria-label="${ta(l, "a.d.move_down")}">↓</button>
        <button class="a-icon-btn" name="op" value="del:${b.id}" data-confirm-click="${ta(l, "a.sp.confirm_block")}" aria-label="${ta(l, "a.delete")}">×</button>
      </span></div>
    <div class="sp-block-body">${fields}</div>
  </li>`;
}

function editView(ctx: AdminCtx, p: SitePage): Response {
  const l = ctx.locale;
  const body = html`
  <form method="post" action="/admin/site-pages/${p.id}" enctype="multipart/form-data" class="a-form sp-edit">
    ${csrfField(ctx)}
    <section class="a-card"><h2>${ta(l, "a.sp.settings")}</h2>
      <div class="a-grid2">
        <label class="a-field"><span>${ta(l, "a.sp.title_ar")}</span><input name="title_ar" value="${p.titleAr}" dir="rtl" maxlength="120"></label>
        <label class="a-field"><span>${ta(l, "a.sp.title_en")}</span><input name="title_en" value="${p.titleEn}" dir="ltr" maxlength="120"></label>
        <label class="a-field"><span>${ta(l, "a.sp.address")}</span><span class="sp-slug" dir="ltr"><span>/p/</span><input name="slug" value="${p.slug}" maxlength="60" pattern="[a-z0-9\\-]+"></span></label>
        <div class="sp-flags">
          <input type="hidden" name="visible" value="0"><label class="a-check"><input type="checkbox" name="visible" value="1" ${p.visible ? raw("checked") : ""}> ${ta(l, "a.sp.visible")}</label>
          <input type="hidden" name="in_menu" value="0"><label class="a-check"><input type="checkbox" name="in_menu" value="1" ${p.inMenu ? raw("checked") : ""}> ${ta(l, "a.sp.in_menu")}</label>
          <input type="hidden" name="in_footer" value="0"><label class="a-check"><input type="checkbox" name="in_footer" value="1" ${p.inFooter ? raw("checked") : ""}> ${ta(l, "a.sp.in_footer")}</label>
        </div>
      </div>
    </section>
    ${p.blocks.length ? html`<ol class="sp-blocks">${p.blocks.map((b, i) => blockEditor(ctx, b, i, p.blocks.length))}</ol>` : html`<p class="a-card a-muted">${ta(l, "a.sp.empty")}</p>`}
    <section class="a-card sp-add"><h2>${ta(l, "a.sp.add")}</h2>
      <div class="sp-add-grid">${BLOCK_TYPES.map((type) => html`<button class="sp-add-btn" type="submit" name="op" value="add:${type}"><span aria-hidden="true">${ICON[type]}</span>${ta(l, `a.sp.t_${type}` as AdminKey)}</button>`)}</div>
    </section>
    <div class="a-actions a-sticky"><button class="a-btn" type="submit">${ta(l, "a.save")}</button><a class="a-btn a-ghost" href="/p/${p.slug}" target="_blank" rel="noopener">${ta(l, "a.view_site")}</a></div>
  </form>
  <form method="post" action="/admin/site-pages/${p.id}/delete" class="a-danger" data-confirm="${ta(l, "a.sp.confirm_page")}">${csrfField(ctx)}<button class="a-btn a-ghost" type="submit">${ta(l, "a.sp.delete")}</button></form>`;
  return adminLayout(ctx, { title: l === "ar" ? p.titleAr || p.titleEn : p.titleEn || p.titleAr, body, active: "/admin/site-pages",
    flash: ctx.url.searchParams.get("ok") ? ta(l, "a.saved") : null, error: ctx.url.searchParams.get("err") ? t(l, ctx.url.searchParams.get("err") as any) : null });
}

export const sitePageEdit = owner((ctx) => {
  const p = getSitePage(ctx.db, ctx.store.id, Number(ctx.params.id));
  return p ? editView(ctx, p) : adminNotFound(ctx);
});

/** Reads each block's fields from the form (and saves any new photo or video). */
async function readBlocks(ctx: AdminCtx, blocks: Block[]): Promise<Block[]> {
  const f = ctx.form;
  const out: Block[] = [];
  for (const b of blocks) {
    const k = (x: string) => `b_${b.id}_${x}`;
    const nb: Block = { ...b };
    for (const x of ["text_ar", "text_en", "title_ar", "title_en", "label_ar", "label_en", "link", "category"] as const) if (f?.has(k(x))) (nb as any)[x] = fstr(f, k(x), 6000);
    for (const x of ["size", "side", "align"] as const) if (f?.has(k(x))) (nb as any)[x] = fstr(f, k(x), 10);
    if (f?.has(k("count"))) nb.count = Number(fstr(f, k("count"), 3));
    const file = f?.get(k("file"));
    if (file instanceof File && file.size > 0) {
      const video = b.type === "video" || (b.type === "banner" && /^video\//.test(file.type)) || (b.type === "banner" && /\.(mp4|mov|webm)$/i.test(file.name));
      nb.media = video ? await saveVideo(ctx.store.id, file) : (await saveUpload(ctx.store.id, file)).pathBase;
      if (isVideoPath(b.media)) deleteMedia(b.media); // the old video is replaced
    }
    if (b.type === "gallery") {
      const keep = (b.medias ?? []).filter((_, j) => fstr(f, k(`rm_${j}`)) !== "1");
      for (const g of f?.getAll(k("files")) ?? []) if (g instanceof File && g.size > 0 && keep.length < 12) keep.push((await saveUpload(ctx.store.id, g)).pathBase);
      nb.medias = keep;
    }
    out.push(nb);
  }
  return out;
}

export const sitePageSave = owner(async (ctx) => {
  const p = getSitePage(ctx.db, ctx.store.id, Number(ctx.params.id));
  if (!p) return adminNotFound(ctx);
  const f = ctx.form;
  let blocks: Block[];
  try {
    blocks = await readBlocks(ctx, p.blocks);
  } catch (e) {
    if (e instanceof UploadError) return redirect(`/admin/site-pages/${p.id}?err=${e.messageKey}`);
    throw e;
  }
  const op = fstr(f, "op", 40);
  const [what, arg] = op.split(":");
  let anchor = "";
  const at = blocks.findIndex((b) => b.id === arg);
  if (what === "add" && (BLOCK_TYPES as readonly string[]).includes(arg)) {
    const nb: Block = { id: newBlockId(), type: arg as BlockType, size: "m", side: "start", align: arg === "button" || arg === "heading" ? "center" : "start", count: 4 };
    blocks.push(nb); anchor = `#b-${nb.id}`;
  } else if (what === "up" && at > 0) { [blocks[at - 1], blocks[at]] = [blocks[at], blocks[at - 1]]; anchor = `#b-${arg}`; }
  else if (what === "down" && at >= 0 && at < blocks.length - 1) { [blocks[at + 1], blocks[at]] = [blocks[at], blocks[at + 1]]; anchor = `#b-${arg}`; }
  else if (what === "del" && at >= 0) { if (isVideoPath(blocks[at].media)) deleteMedia(blocks[at].media); blocks.splice(at, 1); }
  const flag = (name: string, cur: boolean) => (f?.has(name) ? f.getAll(name).map(String).includes("1") : cur);
  saveSitePage(ctx.db, ctx.store.id, p.id, {
    titleAr: f?.has("title_ar") ? fstr(f, "title_ar", 120) || p.titleAr : p.titleAr,
    titleEn: f?.has("title_en") ? fstr(f, "title_en", 120) : p.titleEn,
    slug: f?.has("slug") ? fstr(f, "slug", 60) : undefined,
    visible: flag("visible", p.visible), inMenu: flag("in_menu", p.inMenu), inFooter: flag("in_footer", p.inFooter),
    blocks,
  });
  return redirect(`/admin/site-pages/${p.id}?ok=saved${anchor}`);
});

export const sitePageDelete = owner((ctx) => {
  const p = getSitePage(ctx.db, ctx.store.id, Number(ctx.params.id));
  for (const b of p?.blocks ?? []) if (isVideoPath(b.media)) deleteMedia(b.media);
  deleteSitePage(ctx.db, ctx.store.id, Number(ctx.params.id));
  return redirect("/admin/site-pages?ok=deleted");
});
