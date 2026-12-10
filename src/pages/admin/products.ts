import { stockHistory } from "../../catalog/stock-log";
import { historyRows } from "./stock-history";
import { html, raw } from "../../render/html";
import { ta } from "../../i18n/admin";
import { t } from "../../i18n/index";
import { withActor, actorLabel } from "../../catalog/stock-log";
import {
  createProduct, updateProduct, deleteProduct, setPairs, getProduct, listProducts, listCategories, categoryName, productName,
  addImage, deleteImage, reorderImages, setImageColor, createCategory, deleteCategory, updateCategory, type ProductInput, type Product,
} from "../../catalog/products";
import { effectivePrice, formatMoney, parseShekels } from "../../catalog/pricing";
import { imageUrl, saveUpload, UploadError } from "../../catalog/images";
import { redirect } from "../context";
import { adminLayout, adminNotFound, csrfField, fall, flashFrom, fmtDate, fstr, owner, team, type AdminCtx } from "./shared";
import { waLink } from "../../orders/whatsapp";
import { isStaff } from "../../auth/guards";
import { colorLabel } from "../../catalog/colors";
import { icons } from "../../render/icons";

export const productsList = team((ctx) => {
  const l = ctx.locale;
  const q = ctx.url.searchParams.get("q")?.trim() ?? "";
  const products = listProducts(ctx.db, ctx.store.id, { query: q || undefined });
  const body = html`
  <div class="a-toolbar">
    <form method="get" class="a-search"><input name="q" value="${q}" placeholder="${ta(l, "a.products.search")}" aria-label="${ta(l, "a.products.search")}"></form>
    <div class="a-actions"><a class="a-btn a-ghost" href="/admin/stock">${ta(l, "a.nav.stock")}</a><a class="a-btn" href="/admin/products/new">${ta(l, "a.products.add")}</a></div>
  </div>
  ${products.length ? html`<ul class="a-plist">${products.map((p) => {
    const stock = p.variants.reduce((s, v) => s + v.stock, 0);
    return html`<li class="a-pitem"><form method="post" action="/admin/products/${p.id}/pin" class="a-pin">${csrfField(ctx)}<button type="submit" title="${ta(l, "a.p.pin")}" aria-label="${ta(l, "a.p.pin")}">${icons.arrow(16)}</button></form><a href="/admin/products/${p.id}/edit">
      ${p.images[0] ? html`<img src="${imageUrl(p.images[0].pathBase, 400)}" alt="" loading="lazy">` : html`<span class="a-ph"></span>`}
      <span class="a-pname"><strong>${productName(p, l)}</strong>${!p.visible ? html`<em class="a-pill">${ta(l, "a.products.hidden")}</em>` : ""}</span>
      <span>${formatMoney(effectivePrice(p), l)}</span>
      <span class="a-muted ${stock === 0 ? "a-warn" : ""}">${ta(l, "a.products.stock")}: ${stock}</span>
    </a></li>`;
  })}</ul>` : html`<p class="a-card a-muted">${ta(l, "a.products.empty")}</p>`}`;
  return adminLayout(ctx, { title: ta(l, "a.nav.products"), body, active: "/admin/products", flash: flashFrom(ctx) });
});

function readProductForm(ctx: AdminCtx): { input?: ProductInput; error?: string } {
  const f = ctx.form;
  const l = ctx.locale;
  const nameAr = fstr(f, "nameAr", 120), nameEn = fstr(f, "nameEn", 120);
  if (!nameAr && !nameEn) return { error: ta(l, "a.p.err_name") };
  const price = parseShekels(fstr(f, "price", 12));
  if (price == null) return { error: ta(l, "a.p.err_price") };
  const oldRaw = fstr(f, "oldPrice", 12);
  const oldPrice = oldRaw ? parseShekels(oldRaw) : null;
  if (oldRaw && oldPrice == null) return { error: ta(l, "a.p.err_price") };
  const sizes = fall(f, "v_size"), colors = fall(f, "v_color"), stocks = fall(f, "v_stock");
  const variants = sizes.map((s, i) => ({ size: s.slice(0, 30), color: (colors[i] ?? "").slice(0, 30), stock: Math.max(0, parseInt(stocks[i] ?? "0", 10) || 0) }))
    .filter((v, i) => v.size || v.color || (stocks[i] ?? "") !== "");
  const catId = parseInt(fstr(f, "categoryId", 12), 10);
  return {
    input: {
      nameAr: nameAr || nameEn, nameEn, descAr: fstr(f, "descAr", 4000), descEn: fstr(f, "descEn", 4000),
      price, oldPrice: oldPrice && oldPrice > price ? oldPrice : null, saleEndsAt: null,
      categoryId: Number.isInteger(catId) ? catId : null, visible: fstr(f, "visible") === "1",
      variants: variants.length ? variants : [{ size: "", color: "", stock: 0 }],
    },
  };
}

function productForm(ctx: AdminCtx, p: Partial<Product> & { variants?: { size: string; color: string; stock: number }[] }, opts: { action: string; error?: string | null; status?: number; isNew: boolean }) {
  const l = ctx.locale;
  const cats = listCategories(ctx.db, ctx.store.id);
  const money = (v: number | null | undefined) => (v == null ? "" : (v / 100).toString());
  const variants = p.variants?.length ? p.variants : [{ size: "", color: "", stock: 1 }];
  const uploadErr = ctx.url.searchParams.get("err");
  const productColors = [...new Set((p.variants ?? []).map((v) => v.color).filter(Boolean))];
  const others = listProducts(ctx.db, ctx.store.id, {}).filter((o) => o.id !== p.id).slice(0, 60);
  // Shoppers' phone numbers are customer data: owners only, never staff logins.
  const moves = p.id && !isStaff(ctx.session) ? stockHistory(ctx.db, ctx.store.id, { productId: p.id, limit: 8 }) : [];
  const restock = p.id && !isStaff(ctx.session) ? (ctx.db.query("SELECT phone, size, color, created_at FROM restock_requests WHERE store_id = ? AND product_id = ? ORDER BY id DESC LIMIT 50").all(ctx.store.id, p.id) as any[]) : [];
  const row = (v: { size: string; color: string; stock: number }) => html`<div class="a-vrow">
      <input name="v_size" value="${v.size}" placeholder="${ta(l, "a.p.size")}" aria-label="${ta(l, "a.p.size")}">
      <input name="v_color" value="${v.color}" placeholder="${ta(l, "a.p.color")}" aria-label="${ta(l, "a.p.color")}">
      <input name="v_stock" value="${v.stock}" inputmode="numeric" aria-label="${ta(l, "a.p.stock")}">
      <button type="button" class="a-icon" data-remove-row aria-label="${ta(l, "a.delete")}">×</button></div>`;

  const body = html`
  <form method="post" action="${opts.action}" class="a-form a-card">
    ${csrfField(ctx)}
    <div class="a-grid2">
      <label class="a-field"><span>${ta(l, "a.p.name_ar")}</span><input name="nameAr" value="${p.nameAr ?? ""}" maxlength="120" dir="rtl"></label>
      <label class="a-field"><span>${ta(l, "a.p.name_en")}</span><input name="nameEn" value="${p.nameEn ?? ""}" maxlength="120" dir="ltr"></label>
      <label class="a-field"><span>${ta(l, "a.p.price")}</span><input name="price" value="${money(p.price)}" inputmode="decimal" required dir="ltr"></label>
      <label class="a-field"><span>${ta(l, "a.p.old_price")}</span><input name="oldPrice" value="${money(p.oldPrice)}" inputmode="decimal" dir="ltr"><small>${ta(l, "a.p.old_price_help")}</small></label>
      <label class="a-field"><span>${ta(l, "a.p.category")}</span><select name="categoryId"><option value="">${ta(l, "a.p.no_category")}</option>
        ${cats.map((c) => html`<option value="${c.id}" ${p.categoryId === c.id ? raw("selected") : ""}>${categoryName(c, l)}</option>`)}</select></label>
      <label class="a-check"><input type="checkbox" name="visible" value="1" ${p.visible !== false ? raw("checked") : ""}> ${ta(l, "a.p.visible")}</label>
    </div>
    <fieldset class="a-fieldset"><legend>${ta(l, "a.p.variants")}</legend><small>${ta(l, "a.p.variants_help")}</small>
      <div class="a-vrow a-vhead"><span>${ta(l, "a.p.size")}</span><span>${ta(l, "a.p.color")}</span><span>${ta(l, "a.p.stock")}</span><span></span></div>
      <div data-rows>${variants.map(row)}</div>
      <template data-row-template>${row({ size: "", color: "", stock: 1 })}</template>
      <button type="button" class="a-btn a-ghost" data-add-row>${ta(l, "a.p.add_row")}</button>
    </fieldset>
    ${others.length ? html`<fieldset class="a-fieldset"><legend>${ta(l, "a.p.pairs")}</legend><small>${ta(l, "a.p.pairs_help")}</small>
      <input type="hidden" name="pairs_present" value="1">
      <div class="a-picks">${others.map((o) => html`<label class="a-pick"><input type="checkbox" name="pairs" value="${o.id}" ${(p.pairs ?? []).includes(o.id) ? raw("checked") : ""}>
        ${o.images[0] ? html`<img src="${imageUrl(o.images[0].pathBase, 400)}" alt="" loading="lazy">` : html`<span class="a-ph"></span>`}<span>${productName(o, l)}</span></label>`)}</div>
    </fieldset>` : ""}
    <div class="a-grid2">
      <label class="a-field"><span>${ta(l, "a.p.desc_ar")}</span><textarea name="descAr" rows="5" dir="rtl">${p.descAr ?? ""}</textarea></label>
      <label class="a-field"><span>${ta(l, "a.p.desc_en")}</span><textarea name="descEn" rows="5" dir="ltr">${p.descEn ?? ""}</textarea></label>
    </div>
    <div class="a-actions"><button class="a-btn" type="submit">${ta(l, "a.save")}</button>
      ${!opts.isNew ? html`<a class="a-btn a-ghost" href="/store/${p.id}" target="_blank" rel="noopener">${ta(l, "a.p.view")}</a>
        <button class="a-btn a-ghost" type="submit" formaction="/admin/products/${p.id}/duplicate" formnovalidate>${ta(l, "a.p.duplicate")}</button>
        ${(p.images ?? []).length ? html`<button class="a-btn a-ghost" type="button" data-status-card data-img="/uploads/${p.images![0].pathBase}-1600.webp" data-name="${productName(p as any, l)}" data-price="${p.price != null ? formatMoney(effectivePrice(p as any), l) : ""}" data-old="${p.oldPrice && p.oldPrice > (p.price ?? 0) ? formatMoney(p.oldPrice, l) : ""}" data-store="${ctx.store.name}" data-url="${ctx.origin.replace(/^https?:\/\//, "")}/store/${p.id}" data-color="${ctx.store.theme.primary}" data-accent="${ctx.store.theme.accent}" data-file="${ctx.store.slug}-${p.id}.png">${icons.upload(16)} ${ta(l, "a.p.card")}</button>` : ""}` : ""}</div>
  </form>
  ${moves.length ? html`<section class="a-card"><div class="a-toolbar"><h2>${ta(l, "a.sh.recent")}</h2><a href="/admin/stock/history?product=${p.id}">${ta(l, "a.sh.all")}</a></div>${historyRows(moves, l, false)}</section>` : ""}
  ${restock.length ? html`<section class="a-card"><h2>${ta(l, "a.p.restock")} (${restock.length})</h2><p class="a-muted a-small">${ta(l, "a.p.restock_help")}</p>
    <ul class="a-list">${restock.map((r) => html`<li class="a-row"><span><strong dir="ltr">+${r.phone}</strong> <span class="a-muted">${[r.size, r.color].filter(Boolean).join(" / ")} · ${fmtDate(r.created_at, l)}</span></span>
      <a class="a-btn a-green a-sm" href="${waLink(r.phone, ta(l, "a.p.restock_msg", { name: productName(p as any, l), url: `${ctx.origin}/store/${p.id}` }))}" target="_blank" rel="noopener">WhatsApp</a></li>`)}</ul></section>` : ""}
  <section class="a-card">
    <h2>${ta(l, "a.p.photos")}</h2>
    ${opts.isNew ? html`<p class="a-muted">${ta(l, "a.p.save_first")}</p>` : html`
      ${uploadErr ? html`<p class="a-error" role="alert">${t(l, uploadErr as any)}</p>` : ""}
      <p class="a-muted">${ta(l, "a.p.photos_help")}</p>
      <form method="post" action="/admin/products/${p.id}/images/order" data-photo-order>
        ${csrfField(ctx)}
        <ul class="a-photos" data-sortable>${(p.images ?? []).map((img) => html`<li draggable="true"><input type="hidden" name="ids" value="${img.id}"><img src="${imageUrl(img.pathBase, 400)}" alt="">
          <button class="a-icon" type="submit" formaction="/admin/products/${p.id}/images/${img.id}/delete" aria-label="${ta(l, "a.delete")}">×</button>
          ${productColors.length > 1 ? html`<select class="a-photo-color" form="color-${img.id}" name="color" aria-label="${ta(l, "a.p.color")}" data-autosubmit-select>
            <option value="">${ta(l, "a.p.photo_any")}</option>${productColors.map((c) => html`<option value="${c}" ${img.color === c ? raw("selected") : ""}>${c}</option>`)}</select>` : ""}</li>`)}</ul>
        <noscript><button class="a-btn a-ghost" type="submit">${ta(l, "a.save")}</button></noscript>
      </form>
      ${productColors.length > 1 ? (p.images ?? []).map((img) => html`<form id="color-${img.id}" method="post" action="/admin/products/${p.id}/images/${img.id}/color" hidden>${csrfField(ctx)}</form>`) : ""}
      <form method="post" action="/admin/products/${p.id}/images" enctype="multipart/form-data" class="a-upload">
        ${csrfField(ctx)}
        <label class="a-btn a-ghost"><input type="file" name="photos" accept="image/*" multiple data-autosubmit hidden> ${ta(l, "a.p.upload")}</label>
      </form>
      ${isStaff(ctx.session) ? "" : html`<form method="post" action="/admin/products/${p.id}/delete" class="a-danger" data-confirm="${ta(l, "a.confirm_delete")}">
        ${csrfField(ctx)}<button class="a-btn a-red" type="submit">${icons.trash(16)} ${ta(l, "a.delete")}</button>
      </form>`}`}
  </section>`;
  return adminLayout(ctx, { title: opts.isNew ? ta(l, "a.p.new_title") : ta(l, "a.p.edit_title"), body, active: "/admin/products", error: opts.error, status: opts.status, flash: flashFrom(ctx) });
}

export const productNew = team((ctx) => productForm(ctx, {}, { action: "/admin/products/new", isNew: true }));

export const productCreate = team((ctx) => {
  const r = readProductForm(ctx);
  if (!r.input) return productForm(ctx, formEcho(ctx), { action: "/admin/products/new", isNew: true, error: r.error, status: 400 });
  const id = withActor(ctx.db, { label: actorLabel(ctx.session), reason: "New product" }, () => createProduct(ctx.db, ctx.store.id, r.input));
  setPairs(ctx.db, ctx.store.id, id, readPairs(ctx));
  return redirect(`/admin/products/${id}/edit?ok=saved`);
});

function readPairs(ctx: AdminCtx): number[] {
  return fall(ctx.form, "pairs").map((x) => parseInt(x, 10)).filter((n) => Number.isInteger(n) && n > 0);
}

function formEcho(ctx: AdminCtx): any {
  const f = ctx.form;
  const sizes = fall(f, "v_size"), colors = fall(f, "v_color"), stocks = fall(f, "v_stock");
  return {
    nameAr: fstr(f, "nameAr"), nameEn: fstr(f, "nameEn"), descAr: fstr(f, "descAr"), descEn: fstr(f, "descEn"),
    price: parseShekels(fstr(f, "price")) ?? undefined, oldPrice: parseShekels(fstr(f, "oldPrice")) ?? null,
    visible: fstr(f, "visible") === "1", variants: sizes.map((s, i) => ({ size: s, color: colors[i] ?? "", stock: parseInt(stocks[i] ?? "0", 10) || 0 })),
  };
}

function loadOwn(ctx: AdminCtx) {
  const id = Number(ctx.params.id);
  return Number.isInteger(id) ? getProduct(ctx.db, ctx.store.id, id) : null;
}

export const productEdit = team((ctx) => {
  const p = loadOwn(ctx);
  if (!p) return adminNotFound(ctx);
  return productForm(ctx, p, { action: `/admin/products/${p.id}/edit`, isNew: false });
});

export const productUpdate = team((ctx) => {
  const p = loadOwn(ctx);
  if (!p) return adminNotFound(ctx);
  const r = readProductForm(ctx);
  if (!r.input) return productForm(ctx, { ...p, ...formEcho(ctx) }, { action: `/admin/products/${p.id}/edit`, isNew: false, error: r.error, status: 400 });
  // Keep a running sale's end date when the owner edits other fields.
  withActor(ctx.db, { label: actorLabel(ctx.session), reason: "Product edited" }, () => updateProduct(ctx.db, ctx.store.id, p.id, { ...r.input, saleEndsAt: r.input.oldPrice ? p.saleEndsAt : null }));
  if (ctx.form?.has("pairs_present")) setPairs(ctx.db, ctx.store.id, p.id, readPairs(ctx));
  return redirect(`/admin/products/${p.id}/edit?ok=saved`);
});

export const productDelete = owner((ctx) => {
  const p = loadOwn(ctx);
  if (!p) return adminNotFound(ctx);
  withActor(ctx.db, { label: actorLabel(ctx.session), reason: "Product deleted" }, () => deleteProduct(ctx.db, ctx.store.id, p.id));
  return redirect("/admin/products?ok=deleted");
});

export const productImagesUpload = team(async (ctx) => {
  const p = loadOwn(ctx);
  if (!p) return adminNotFound(ctx);
  const files = (ctx.form?.getAll("photos") ?? []).filter((f): f is File => f instanceof File && f.size > 0).slice(0, 12);
  for (const file of files) {
    try {
      const { pathBase } = await saveUpload(ctx.store.id, file, { crop45: true });
      addImage(ctx.db, ctx.store.id, p.id, pathBase);
    } catch (e) {
      if (e instanceof UploadError) return redirect(`/admin/products/${p.id}/edit?err=${e.messageKey}`);
      throw e;
    }
  }
  return redirect(`/admin/products/${p.id}/edit?ok=saved`);
});

export const productImagesOrder = team((ctx) => {
  const p = loadOwn(ctx);
  if (!p) return adminNotFound(ctx);
  reorderImages(ctx.db, ctx.store.id, p.id, fall(ctx.form, "ids").map(Number).filter(Number.isInteger));
  return redirect(`/admin/products/${p.id}/edit?ok=saved`);
});

export const productImageColor = team((ctx) => {
  const p = loadOwn(ctx);
  if (!p) return adminNotFound(ctx);
  if (!setImageColor(ctx.db, ctx.store.id, p.id, Number(ctx.params.imageId), fstr(ctx.form, "color", 30))) return adminNotFound(ctx);
  return redirect(`/admin/products/${p.id}/edit?ok=saved`);
});

export const productImageDelete = team((ctx) => {
  const p = loadOwn(ctx);
  if (!p) return adminNotFound(ctx);
  deleteImage(ctx.db, ctx.store.id, p.id, Number(ctx.params.imageId));
  return redirect(`/admin/products/${p.id}/edit?ok=deleted`);
});

// ---------- categories ----------
export const categoriesPage = owner((ctx) => {
  const l = ctx.locale;
  const cats = listCategories(ctx.db, ctx.store.id);
  const body = html`
  <section class="a-card">
    ${cats.length ? html`<p class="a-muted a-small">${ta(l, "a.cat.help")}</p><ul class="a-cats">${cats.map((c) => html`<li>
      <form method="post" action="/admin/categories/${c.id}" class="a-cat-row">${csrfField(ctx)}
        <label class="a-field a-cat-sort"><span>${ta(l, "a.cat.order")}</span><input name="sort" value="${c.sort}" inputmode="numeric"></label>
        <label class="a-field"><span>${ta(l, "a.p.name_ar")}</span><input name="nameAr" value="${c.nameAr}" required maxlength="60" dir="rtl"></label>
        <label class="a-field"><span>${ta(l, "a.p.name_en")}</span><input name="nameEn" value="${c.nameEn}" maxlength="60" dir="ltr"></label>
        <button class="a-btn a-ghost" type="submit">${ta(l, "a.save")}</button>
        <button class="a-btn a-ghost a-red-text" type="submit" form="del-cat-${c.id}">${icons.trash(16)}<span class="visually-hidden">${ta(l, "a.delete")}</span></button>
      </form>
      <form id="del-cat-${c.id}" method="post" action="/admin/categories/${c.id}/delete" data-confirm="${ta(l, "a.confirm_delete")}" hidden>${csrfField(ctx)}</form></li>`)}</ul>`
      : html`<p class="a-muted">${ta(l, "a.cat.empty")}</p>`}
  </section>
  <form method="post" action="/admin/categories" class="a-form a-card">
    ${csrfField(ctx)}<h2>${ta(l, "a.cat.add")}</h2>
    <div class="a-grid2">
      <label class="a-field"><span>${ta(l, "a.p.name_ar")}</span><input name="nameAr" required maxlength="60" dir="rtl"></label>
      <label class="a-field"><span>${ta(l, "a.p.name_en")}</span><input name="nameEn" maxlength="60" dir="ltr"></label>
    </div>
    <div class="a-actions"><button class="a-btn" type="submit">${ta(l, "a.cat.add")}</button></div>
  </form>`;
  return adminLayout(ctx, { title: ta(l, "a.cat.title"), body, active: "/admin/categories", flash: flashFrom(ctx) });
});

export const categoryCreate = owner((ctx) => {
  const nameAr = fstr(ctx.form, "nameAr", 60), nameEn = fstr(ctx.form, "nameEn", 60);
  if (nameAr || nameEn) {
    try {
      createCategory(ctx.db, ctx.store.id, { nameAr: nameAr || nameEn, nameEn });
    } catch {
      createCategory(ctx.db, ctx.store.id, { nameAr: nameAr || nameEn, nameEn, slug: `c-${Date.now().toString(36)}` });
    }
  }
  return redirect("/admin/categories?ok=saved");
});

export const categoryUpdate = owner((ctx) => {
  const nameAr = fstr(ctx.form, "nameAr", 60), nameEn = fstr(ctx.form, "nameEn", 60);
  if (!nameAr && !nameEn) return redirect("/admin/categories");
  const ok = updateCategory(ctx.db, ctx.store.id, Number(ctx.params.id), { nameAr: nameAr || nameEn, nameEn, sort: Number(fstr(ctx.form, "sort", 4)) });
  return ok ? redirect("/admin/categories?ok=saved") : adminNotFound(ctx);
});

export const categoryDelete = owner((ctx) => {
  deleteCategory(ctx.db, ctx.store.id, Number(ctx.params.id));
  return redirect("/admin/categories?ok=deleted");
});

/** Copies a piece with its sizes, stock and photos, hidden until the owner edits and shows it. */
export const productDuplicate = team((ctx) => {
  const p = loadOwn(ctx);
  if (!p) return adminNotFound(ctx);
  const l = ctx.locale;
  const id = withActor(ctx.db, { label: actorLabel(ctx.session), reason: "Product duplicated" }, () => createProduct(ctx.db, ctx.store.id, {
    categoryId: p.categoryId, nameAr: `${p.nameAr} (${ta("ar", "a.p.copy")})`, nameEn: p.nameEn ? `${p.nameEn} (${ta("en", "a.p.copy")})` : "",
    descAr: p.descAr, descEn: p.descEn, price: p.price, oldPrice: p.oldPrice, saleEndsAt: p.saleEndsAt, visible: false,
    variants: p.variants.map((v) => ({ size: v.size, color: v.color, stock: v.stock })),
  }));
  for (const img of p.images) addImage(ctx.db, ctx.store.id, id, img.pathBase, img.color);
  setPairs(ctx.db, ctx.store.id, id, p.pairs);
  void l;
  return redirect(`/admin/products/${id}/edit?ok=saved`);
});

/** Moves a piece to the front of the shop. */
export const productPin = team((ctx) => {
  const p = loadOwn(ctx);
  if (!p) return adminNotFound(ctx);
  const min = (ctx.db.query("SELECT COALESCE(MIN(sort), 0) n FROM products WHERE store_id = ?").get(ctx.store.id) as any).n;
  ctx.db.query("UPDATE products SET sort = ? WHERE id = ? AND store_id = ?").run(min - 1, p.id, ctx.store.id);
  return redirect("/admin/products?ok=saved");
});

/** Every size of every piece on one page, to update stock quickly after a delivery or a count. */
export const stockPage = team((ctx) => {
  const l = ctx.locale;
  const products = listProducts(ctx.db, ctx.store.id, {});
  const body = html`
  <form method="post" action="/admin/stock" class="a-form">
    ${csrfField(ctx)}
    <p class="a-lead">${ta(l, "a.stock.help")}${isStaff(ctx.session) ? "" : html` <a href="/admin/stock/history">${ta(l, "a.sh.title")}</a>`}</p>
    <div class="a-stock">${products.map((p) => html`<section class="a-card a-stock-item">
      <div class="a-stock-head">${p.images[0] ? html`<img src="${imageUrl(p.images[0].pathBase, 400)}" alt="" loading="lazy">` : html`<span class="a-ph"></span>`}
        <a href="/admin/products/${p.id}/edit"><strong>${productName(p, l)}</strong></a></div>
      <div class="a-stock-rows">${p.variants.map((v) => html`<label class="a-stock-row"><span>${[v.size, colorLabel(v.color, l)].filter(Boolean).join(" / ") || "—"}</span>
        <input name="v_${v.id}" value="${v.stock}" inputmode="numeric" dir="ltr" class="${v.stock === 0 ? "is-zero" : ""}" aria-label="${productName(p, l)} ${v.size} ${v.color}"></label>`)}</div>
    </section>`)}</div>
    <div class="a-actions a-sticky"><button class="a-btn" type="submit">${ta(l, "a.save")}</button></div>
  </form>`;
  return adminLayout(ctx, { title: ta(l, "a.nav.stock"), body, active: "/admin/stock", flash: flashFrom(ctx) });
});

export const stockSubmit = team((ctx) => {
  const upd = ctx.db.query("UPDATE variants SET stock = ? WHERE id = ? AND product_id IN (SELECT id FROM products WHERE store_id = ?)");
  withActor(ctx.db, { label: actorLabel(ctx.session), reason: "Stock page" }, () => {
    for (const [k, v] of ctx.form?.entries() ?? []) {
      const m = /^v_(\d+)$/.exec(k);
      if (!m || typeof v !== "string") continue;
      const n = parseInt(v, 10);
      if (Number.isInteger(n) && n >= 0 && n < 100000) upd.run(n, Number(m[1]), ctx.store.id);
    }
  });
  return redirect("/admin/stock?ok=saved");
});
