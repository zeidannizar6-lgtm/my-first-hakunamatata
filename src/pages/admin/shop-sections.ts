// Owner pages for the round-3 shop sections: collections (incl. a coming collection with a countdown),
// customer reviews, and the small settings behind the "New" badge and reviews.
import { html, raw, type SafeHtml } from "../../render/html";
import { ta } from "../../i18n/admin";
import { imageUrl, saveUpload, UploadError } from "../../catalog/images";
import { listProducts, productName } from "../../catalog/products";
import { deleteCollection, getCollection, isComing, listCollections, saveCollection, signups, type Collection } from "../../catalog/collections";
import { listReviews, pendingReviewCount, reviewAction } from "../../catalog/reviews";
import { isoToLocalInput, localInputToIso } from "../../catalog/time";
import { waLink } from "../../orders/whatsapp";
import { t } from "../../i18n/index";
import { redirect } from "../context";
import { adminLayout, adminNotFound, csrfField, fstr, owner, type AdminCtx } from "./shared";

const cname = (c: Pick<Collection, "nameAr" | "nameEn">, l: string) => (l === "ar" ? c.nameAr || c.nameEn : c.nameEn || c.nameAr);
const when = (iso: string, l: string) => new Date(iso).toLocaleString(l === "ar" ? "ar-PS" : "en-GB", { timeZone: "Asia/Hebron", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

function collectionForm(ctx: AdminCtx, c: Collection | null): SafeHtml {
  const l = ctx.locale;
  const products = listProducts(ctx.db, ctx.store.id, { sort: "new" });
  const chosen = new Set(c?.productIds ?? []);
  const coming = c ? isComing(c) : false;
  return html`<form method="post" action="${c ? `/admin/collections/${c.id}` : "/admin/collections"}" enctype="multipart/form-data" class="a-form">
    ${csrfField(ctx)}
    <section class="a-card">
      <div class="a-grid2">
        <label class="a-field"><span>${ta(l, "a.col.name_ar")}</span><input name="name_ar" value="${c?.nameAr ?? ""}" dir="rtl" maxlength="80" required></label>
        <label class="a-field"><span>${ta(l, "a.col.name_en")}</span><input name="name_en" value="${c?.nameEn ?? ""}" dir="ltr" maxlength="80"></label>
        <label class="a-field"><span>${ta(l, "a.col.desc_ar")}</span><textarea name="desc_ar" rows="2" dir="rtl" maxlength="400">${c?.descAr ?? ""}</textarea></label>
        <label class="a-field"><span>${ta(l, "a.col.desc_en")}</span><textarea name="desc_en" rows="2" dir="ltr" maxlength="400">${c?.descEn ?? ""}</textarea></label>
      </div>
      <div class="a-field sp-media">${c?.cover ? html`<img src="${imageUrl(c.cover, 400)}" alt="">` : ""}
        <label>${ta(l, "a.col.cover")}<input type="file" name="cover" accept="image/*"></label><small>${ta(l, "a.col.cover_help")}</small></div>
      <input type="hidden" name="on_home" value="0"><label class="a-check"><input type="checkbox" name="on_home" value="1" ${!c || c.onHome ? raw("checked") : ""}> ${ta(l, "a.col.on_home")}</label>
    </section>
    <section class="a-card"><h2>${ta(l, "a.col.launch")}</h2>
      <p class="a-muted">${ta(l, "a.col.launch_help")}</p>
      <div class="a-grid2">
        <label class="a-field"><span>${ta(l, "a.col.launch_at")}</span><input type="datetime-local" name="launch_at" value="${isoToLocalInput(c?.launchAt ?? null)}"></label>
        <div><input type="hidden" name="hold" value="0"><label class="a-check"><input type="checkbox" name="hold" value="1" ${!c || coming ? raw("checked") : ""}> ${ta(l, "a.col.hold")}</label></div>
      </div>
    </section>
    <section class="a-card"><h2>${ta(l, "a.col.pieces")} <span class="a-muted" data-count-checked>${chosen.size || ""}</span></h2>
      ${products.length ? html`<input class="a-input col-filter" type="search" placeholder="${ta(l, "a.col.search")}" data-filter-list="col-pick" aria-label="${ta(l, "a.col.search")}">
      <ul class="col-pick" id="col-pick">${products.map((p) => html`<li><label class="a-check"><input type="checkbox" name="product" value="${p.id}" ${chosen.has(p.id) ? raw("checked") : ""}>
        ${p.images[0] ? html`<img src="${imageUrl(p.images[0].pathBase, 400)}" alt="" width="36" height="45" loading="lazy">` : html`<span class="col-noimg"></span>`}
        <span>${productName(p, l as any)}${p.visible ? "" : html` <span class="a-pill">${ta(l, "a.sp.hidden")}</span>`}</span></label></li>`)}</ul>`
      : html`<p class="a-muted">${ta(l, "a.col.no_products")}</p>`}
    </section>
    <div class="a-actions a-sticky"><button class="a-btn" type="submit">${ta(l, c ? "a.save" : "a.col.create")}</button>${c ? html`<a class="a-btn a-ghost" href="/collections/${c.slug}" target="_blank" rel="noopener">${ta(l, "a.view_site")}</a>` : ""}</div>
  </form>`;
}

function listView(ctx: AdminCtx, state: { error?: string; status?: number } = {}): Response {
  const l = ctx.locale;
  const cols = listCollections(ctx.db, ctx.store.id);
  const newDays = ctx.store.settings.newDays ?? 14;
  const body = html`
  <p class="a-lead">${ta(l, "a.col.lead")}</p>
  ${cols.length ? html`<ul class="sp-list">${cols.map((c) => {
    const coming = isComing(c);
    const n = signups(ctx.db, c.id).length;
    return html`<li class="a-card">
      <div>${c.cover ? html`<img class="col-thumb" src="${imageUrl(c.cover, 400)}" alt="" width="48" height="60">` : ""}<strong>${cname(c, l)}</strong>
        ${coming ? html`<span class="a-pill a-pill-warn">${ta(l, "a.col.coming", { when: when(c.launchAt!, l) })}</span>` : ""}${c.onHome ? "" : html` <span class="a-pill">${ta(l, "a.col.not_home")}</span>`}
        <br><span class="a-muted">${ta(l, "a.sp.blocks_pieces", { n: c.productIds.length })}${n ? html` · ${ta(l, coming ? "a.col.signups" : "a.col.signups_open", { n })}` : ""}</span></div>
      <span class="a-actions"><a class="a-btn a-ghost" href="/collections/${c.slug}" target="_blank" rel="noopener">${ta(l, "a.view_site")}</a><a class="a-btn" href="/admin/collections/${c.id}">${ta(l, "a.sp.edit")}</a></span>
      ${n ? signupList(ctx, c) : ""}
    </li>`;
  })}</ul>` : html`<p class="a-card a-muted">${ta(l, "a.col.none")}</p>`}
  <details class="a-card" ${cols.length ? "" : raw("open")}><summary><h2 class="a-inline">${ta(l, "a.col.new")}</h2></summary>${collectionForm(ctx, null)}</details>
  <section class="a-card"><h2>${ta(l, "a.col.extras")}</h2>
    <form method="post" action="/admin/shop-sections">${csrfField(ctx)}<input type="hidden" name="extrasForm" value="1">
      <label class="a-field a-narrow"><span>${ta(l, "a.col.new_days")}</span><input type="number" name="newDays" min="0" max="120" value="${newDays}"></label>
      <small class="a-muted">${ta(l, "a.col.new_days_help")}</small>
      <label class="a-check"><input type="checkbox" name="proofPopups" value="1" ${ctx.store.settings.proofPopups ? raw("checked") : ""}> ${ta(l, "a.col.proof")}</label>
      <small class="a-muted">${ta(l, "a.col.proof_help")}</small>
      <p><button class="a-btn a-ghost" type="submit">${ta(l, "a.save")}</button></p></form>
  </section>`;
  return adminLayout(ctx, { title: ta(l, "a.nav.collections"), body, active: "/admin/collections", status: state.status, error: state.error, flash: flashOf(ctx) });
}

function signupList(ctx: AdminCtx, c: Collection): SafeHtml {
  const l = ctx.locale;
  const msg = t(l === "ar" ? "ar" : "en", "coming.wa_text", { name: cname(c, l), url: `${ctx.origin}/collections/${c.slug}` });
  return html`<details class="col-signups"><summary>${ta(l, "a.col.show_signups")}</summary>
    <ul>${signups(ctx.db, c.id).map((s) => html`<li><span dir="ltr">+${s.phone}</span> <a class="a-btn a-ghost a-sm" href="${waLink(s.phone, msg)}" target="_blank" rel="noopener">WhatsApp</a></li>`)}</ul></details>`;
}

const flashOf = (ctx: AdminCtx) => {
  const ok = ctx.url.searchParams.get("ok");
  return ok === "deleted" ? ta(ctx.locale, "a.deleted") : ok === "saved" ? ta(ctx.locale, "a.saved") : null;
};

/** A checkbox with a hidden "0" before it posts both values when ticked. */
const ticked = (f: FormData | null, k: string) => (f?.getAll(k) ?? []).includes("1");

async function readCollection(ctx: AdminCtx, existing: Collection | null) {
  const f = ctx.form;
  const ids = (f?.getAll("product") ?? []).map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0);
  const launchRaw = fstr(f, "launch_at", 30);
  let cover: string | null | undefined = undefined;
  const file = f?.get("cover");
  if (file instanceof File && file.size > 0) cover = (await saveUpload(ctx.store.id, file)).pathBase;
  return {
    nameAr: fstr(f, "name_ar", 80), nameEn: fstr(f, "name_en", 80), descAr: fstr(f, "desc_ar", 400), descEn: fstr(f, "desc_en", 400),
    cover: existing ? cover : cover ?? null, onHome: ticked(f, "on_home"), launchAt: launchRaw ? localInputToIso(launchRaw) : null,
    hold: ticked(f, "hold"), productIds: ids,
  };
}

export const collectionsList = owner((ctx) => listView(ctx));

export const collectionCreate = owner(async (ctx) => {
  try {
    const c = await readCollection(ctx, null);
    if (!c.nameAr && !c.nameEn) return listView(ctx, { error: ta(ctx.locale, "a.col.need_name"), status: 400 });
    saveCollection(ctx.db, ctx.store.id, null, { ...c, nameAr: c.nameAr || c.nameEn });
    return redirect("/admin/collections?ok=saved");
  } catch (e) {
    if (e instanceof UploadError) return listView(ctx, { error: t(ctx.locale, e.messageKey), status: 400 });
    throw e;
  }
});

function editView(ctx: AdminCtx, c: Collection, state: { error?: string; status?: number } = {}): Response {
  const l = ctx.locale;
  const body = html`${collectionForm(ctx, c)}
    <form method="post" action="/admin/collections/${c.id}/delete" class="a-danger" data-confirm="${ta(l, "a.col.confirm_delete")}">${csrfField(ctx)}<button class="a-btn a-ghost" type="submit">${ta(l, "a.col.delete")}</button></form>`;
  return adminLayout(ctx, { title: cname(c, l), body, active: "/admin/collections", status: state.status, error: state.error, flash: flashOf(ctx) });
}

export const collectionEdit = owner((ctx) => {
  const c = getCollection(ctx.db, ctx.store.id, Number(ctx.params.id));
  return c ? editView(ctx, c) : adminNotFound(ctx);
});

export const collectionSave = owner(async (ctx) => {
  const cur = getCollection(ctx.db, ctx.store.id, Number(ctx.params.id));
  if (!cur) return adminNotFound(ctx);
  try {
    const c = await readCollection(ctx, cur);
    if (!c.nameAr && !c.nameEn) return editView(ctx, cur, { error: ta(ctx.locale, "a.col.need_name"), status: 400 });
    saveCollection(ctx.db, ctx.store.id, cur.id, { ...c, nameAr: c.nameAr || c.nameEn });
    return redirect(`/admin/collections/${cur.id}?ok=saved`);
  } catch (e) {
    if (e instanceof UploadError) return editView(ctx, cur, { error: t(ctx.locale, e.messageKey), status: 400 });
    throw e;
  }
});

export const collectionDelete = owner((ctx) => {
  deleteCollection(ctx.db, ctx.store.id, Number(ctx.params.id));
  return redirect("/admin/collections?ok=deleted");
});

/** Small switches: how many days a piece counts as new; reviews on/off and auto-approve. */
export const shopSectionsSave = owner((ctx) => {
  const f = ctx.form;
  const set = (k: string, v: unknown) => ctx.db.query(`UPDATE stores SET settings_json = json_set(COALESCE(settings_json, '{}'), '$.${k}', json(?)) WHERE id = ?`).run(JSON.stringify(v), ctx.store.id);
  const days = fstr(f, "newDays", 4);
  if (/^\d+$/.test(days)) set("newDays", Math.min(120, Number(days)));
  if (fstr(f, "extrasForm", 2) === "1") set("proofPopups", ticked(f, "proofPopups"));
  if (fstr(f, "reviewsForm", 2) === "1") {
    set("reviewsOff", !ticked(f, "reviewsOn"));
    set("reviewsAuto", ticked(f, "reviewsAuto"));
  } else if (f?.has("reviewsAuto")) set("reviewsAuto", fstr(f, "reviewsAuto", 2) === "1");
  const back = fstr(f, "back", 40);
  return redirect(back === "reviews" ? "/admin/reviews?ok=saved" : "/admin/collections?ok=saved");
});

export const reviewsList = owner((ctx) => {
  const l = ctx.locale;
  const tab = ["pending", "approved", "hidden"].includes(ctx.url.searchParams.get("show") ?? "") ? ctx.url.searchParams.get("show")! : pendingReviewCount(ctx.db, ctx.store.id) ? "pending" : "approved";
  const rows = listReviews(ctx.db, ctx.store.id, tab);
  const s = ctx.store.settings;
  const btn = (id: number, action: string, label: string, ghost = true) => html`<button class="a-btn ${ghost ? "a-ghost" : ""} a-sm" name="action" value="${action}">${label}</button>`;
  const body = html`
  <p class="a-lead">${ta(l, "a.rv.lead")}</p>
  <nav class="a-tabs">${(["pending", "approved", "hidden"] as const).map((k) => html`<a href="/admin/reviews?show=${k}" ${tab === k ? raw('aria-current="page"') : ""}>${ta(l, `a.rv.${k}`)}${k === "pending" && pendingReviewCount(ctx.db, ctx.store.id) ? html` <span class="a-badge">${pendingReviewCount(ctx.db, ctx.store.id)}</span>` : ""}</a>`)}</nav>
  ${rows.length ? html`<ul class="rv-list">${rows.map((r) => html`<li class="a-card rv">
    <form method="post" action="/admin/reviews/${r.id}">${csrfField(ctx)}
      <p class="rv-top"><span class="rv-stars" aria-label="${r.rating} / 5">${"★".repeat(r.rating)}<span class="a-muted">${"★".repeat(5 - r.rating)}</span></span>
        <strong>${r.name}</strong>${r.verified ? html`<span class="a-pill a-pill-ok">${ta(l, "a.rv.verified")}</span>` : ""}${r.featured ? html`<span class="a-pill">${ta(l, "a.rv.featured")}</span>` : ""}
        <span class="a-muted">· <a href="/store/${r.productId}" target="_blank" rel="noopener">${productName({ nameAr: r.productNameAr, nameEn: r.productNameEn }, l as any)}</a> · ${when(r.createdAt, l)}${r.phone ? html` · <span dir="ltr">+${r.phone}</span>` : ""}</span></p>
      <p class="rv-body pre" dir="auto">${r.body}</p>
      <span class="a-actions">
        ${r.status !== "approved" ? btn(r.id, "approve", ta(l, "a.rv.approve"), false) : ""}
        ${r.featured ? btn(r.id, "unfeature", ta(l, "a.rv.unfeature")) : btn(r.id, "feature", ta(l, "a.rv.feature"))}
        ${r.status !== "hidden" ? btn(r.id, "hide", ta(l, "a.rv.hide")) : ""}
        <button class="a-btn a-ghost a-sm" name="action" value="delete" data-confirm-click="${ta(l, "a.rv.confirm_delete")}">${ta(l, "a.delete")}</button>
      </span>
    </form></li>`)}</ul>` : html`<p class="a-card a-muted">${ta(l, "a.rv.none")}</p>`}
  <section class="a-card"><h2>${ta(l, "a.rv.settings")}</h2>
    <form method="post" action="/admin/shop-sections">${csrfField(ctx)}<input type="hidden" name="reviewsForm" value="1"><input type="hidden" name="back" value="reviews">
      <label class="a-check"><input type="checkbox" name="reviewsOn" value="1" ${s.reviewsOff ? "" : raw("checked")}> ${ta(l, "a.rv.on")}</label>
      <label class="a-check"><input type="checkbox" name="reviewsAuto" value="1" ${s.reviewsAuto ? raw("checked") : ""}> ${ta(l, "a.rv.auto")}</label>
      <p><button class="a-btn a-ghost" type="submit">${ta(l, "a.save")}</button></p>
    </form></section>`;
  return adminLayout(ctx, { title: ta(l, "a.nav.reviews"), body, active: "/admin/reviews", flash: flashOf(ctx) });
});

export const reviewDo = owner((ctx) => {
  reviewAction(ctx.db, ctx.store.id, Number(ctx.params.id), fstr(ctx.form, "action", 12));
  let show: string | null = null;
  try { show = new URL(ctx.req.headers.get("referer") ?? "").searchParams.get("show"); } catch {}
  return redirect(`/admin/reviews${show && /^(pending|approved|hidden)$/.test(show) ? `?show=${show}` : ""}`);
});
