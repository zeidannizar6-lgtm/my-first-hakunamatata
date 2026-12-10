import { saveVideo, isVideoPath, deleteMedia } from "../../catalog/media";
import { LOOKS } from "../../catalog/looks";
import { SEASONS, SEASON_KINDS, SEASON_KIND_NAMES, seasonById, activeSeason } from "../../catalog/seasons";
import { SHOP_TZ } from "../../catalog/time";
import { cleanRules } from "../../stores/rules";
import { lookArt, lookFilter, familyName } from "../../render/looks-ui";
import { html, raw, type SafeHtml } from "../../render/html";
import { ta } from "../../i18n/admin";
import { icons } from "../../render/icons";
import { AR_FONTS, FONTS, HOME_SECTIONS, accentSurface, fontChoice, onColor, sanitizeTheme } from "../../render/theme";
import { saveIcon, saveShareImage, saveUpload, UploadError } from "../../catalog/images";
import { deleteFontFile, FontError, MAX_FONT_BYTES, saveFont } from "../../catalog/fonts";
import { t } from "../../i18n/index";
import type { HomeSection, HomeKey, HomeBlock, BlockKind, SectionStyle, Theme } from "../../types";
import { listCollections } from "../../catalog/collections";
import { getPageValue } from "../../catalog/content";
import { HEADER_STYLES, FOOTER_STYLES, FX3D, BLOCK_KINDS } from "../../types";
import { redirect, type Ctx } from "../context";
import { adminLayout, csrfField, flashFrom, fstr, owner, type AdminCtx } from "./shared";
import { HERO_IDS, HERO_LAYOUTS } from "../../render/hero-layouts";
import { putDraft } from "../../render/drafts";

const HEX = /^#[0-9a-fA-F]{6}$/;

/** One-click starting points so every store looks different. */
/** Kept for older code: the ready-made looks. */
export const PRESETS = LOOKS;
const RADIUS_PX = { sharp: 8, soft: 16, round: 26 } as const;

const SECTION_LABEL: Record<HomeSection, string> = {
  features: "a.d.s_features", intro: "a.d.s_intro", categories: "a.d.s_categories", rail: "a.d.s_rail",
  lookbook: "a.d.s_lookbook", sale: "a.d.s_sale", service: "a.d.s_service", insta: "a.d.s_insta",
  coming: "a.d.s_coming", collections: "a.d.s_collections", best: "a.d.s_best", reviews: "a.d.s_reviews",
};

function saveTheme(ctx: Ctx, theme: Theme, name = ctx.store.name) {
  ctx.db.query("UPDATE stores SET theme_json = ?, name = ? WHERE id = ?").run(JSON.stringify(theme), name, ctx.store.id);
}

// ---- page builder: the built-in sections plus the owner's extra ones (promises, welcome text, countdown) ----
const homeKeys = (th: Theme): HomeKey[] => [...HOME_SECTIONS, ...th.homeBlocks.map((b) => `b_${b.id}` as HomeKey)];
const blockOf = (th: Theme, k: string): HomeBlock | undefined => (k.startsWith("b_") ? th.homeBlocks.find((b) => `b_${b.id}` === k) : undefined);
function keyLabel(l: "ar" | "en", th: Theme, k: HomeKey): string {
  const b = blockOf(th, k);
  if (!b) return ta(l, SECTION_LABEL[k as HomeSection] as any);
  const n = th.homeBlocks.filter((x) => x.kind === b.kind).indexOf(b) + 2;
  return `${ta(l, SECTION_LABEL[b.kind] as any)} ${n}`;
}
function blockEditor(l: "ar" | "en", b: HomeBlock, cols: { slug: string; nameAr: string; nameEn: string; launchAt: string | null }[]): SafeHtml {
  if (b.kind === "coming") return html`<label class="a-field a-blk-edit"><span>${ta(l, "a.d.blk_col")}</span><select name="blk_${b.id}_col">
    <option value="">${ta(l, "a.d.blk_col_next")}</option>
    ${cols.filter((c) => c.launchAt).map((c) => html`<option value="${c.slug}" ${b.col === c.slug ? raw("selected") : ""}>${l === "ar" ? c.nameAr || c.nameEn : c.nameEn || c.nameAr}</option>`)}
  </select></label>`;
  const help = b.kind === "features" ? ta(l, "a.pg.promises_help") : "";
  return html`<div class="a-grid2 a-blk-edit">
    <label class="a-field"><span>${ta(l, "a.d.blk_ar")}</span><textarea name="blk_${b.id}_ar" dir="rtl" rows="${b.kind === "features" ? 4 : 3}" maxlength="1200">${b.textAr}</textarea>${help ? html`<small>${help}</small>` : ""}</label>
    <label class="a-field"><span>${ta(l, "a.d.blk_en")}</span><textarea name="blk_${b.id}_en" dir="ltr" rows="${b.kind === "features" ? 4 : 3}" maxlength="1200">${b.textEn}</textarea></label>
  </div>`;
}
const newBlockId = () => Math.random().toString(36).slice(2, 9).replace(/[^a-z0-9]/g, "") || `b${Date.now().toString(36)}`;
/** A new block's starting text: a copy of the section it comes from, so it's never empty. */
function blockFrom(ctx: AdminCtx, kind: BlockKind, from?: HomeBlock): HomeBlock {
  if (from) return { ...from, id: newBlockId() };
  const v = kind === "features" ? getPageValue(ctx.db, ctx.store.id, "promises") : kind === "intro" ? getPageValue(ctx.db, ctx.store.id, "home_intro") : { ar: "", en: "" };
  return { id: newBlockId(), kind, textAr: v.ar, textEn: v.en, col: "" };
}
/** Applies Duplicate / Delete / Add from the page builder to a theme just read from the form. */
function applyBlockAction(ctx: AdminCtx, theme: Theme, action: string): { theme: Theme; focus: string } {
  const [verb, arg] = [action.slice(0, 4), action.slice(4)];
  let blocks = [...theme.homeBlocks], order = [...theme.homeSections];
  const styles = { ...theme.sectionStyles } as Record<string, SectionStyle>;
  if (verb === "del:") {
    blocks = blocks.filter((b) => b.id !== arg);
    order = order.filter((k) => k !== `b_${arg}`);
    if (styles[`b_${arg}`]?.media) deleteMedia(styles[`b_${arg}`].media);
    delete styles[`b_${arg}`];
    return { theme: { ...theme, homeBlocks: blocks, homeSections: order, sectionStyles: styles }, focus: "d-home" };
  }
  if (blocks.length >= 12) return { theme, focus: "d-home" };
  let nb: HomeBlock | null = null, after: string | null = null;
  if (verb === "add:" && (BLOCK_KINDS as readonly string[]).includes(arg)) nb = blockFrom(ctx, arg as BlockKind);
  if (verb === "dup:") {
    const src = blockOf(theme, arg);
    if (src) nb = blockFrom(ctx, src.kind, src);
    else if ((BLOCK_KINDS as readonly string[]).includes(arg)) nb = blockFrom(ctx, arg as BlockKind);
    after = arg;
    if (nb && styles[arg]) styles[`b_${nb.id}`] = { ...styles[arg], media: null, bg: styles[arg].bg === "image" || styles[arg].bg === "video" ? "none" : styles[arg].bg };
  }
  if (!nb) return { theme, focus: "d-home" };
  blocks.push(nb);
  const key = `b_${nb.id}` as HomeKey;
  const at = after ? order.indexOf(after as HomeKey) : -1;
  if (at >= 0) order.splice(at + 1, 0, key); else order.push(key);
  return { theme: { ...theme, homeBlocks: blocks, homeSections: order, sectionStyles: styles }, focus: `blk-${nb.id}` };
}

// small drawings for the header and footer library (a page with its header on top / footer at the bottom)
const HEADER_ART: [string, string][] = [
  ["float", `<svg viewBox="0 0 60 40"><rect x="9" y="5" width="42" height="9" rx="4.5" class="ln"/><rect x="4" y="19" width="52" height="17" rx="3"/></svg>`],
  ["solid", `<svg viewBox="0 0 60 40"><rect x="0" y="3" width="60" height="10" rx="1" class="ln"/><rect x="4" y="19" width="52" height="17" rx="3"/></svg>`],
  ["glass", `<svg viewBox="0 0 60 40"><rect x="4" y="4" width="52" height="32" rx="3"/><rect x="4" y="4" width="52" height="10" rx="3" class="ln" opacity=".45"/></svg>`],
  ["bold", `<svg viewBox="0 0 60 40"><rect x="0" y="2" width="60" height="12" class="ac"/><rect x="4" y="19" width="52" height="17" rx="3"/></svg>`],
  ["line", `<svg viewBox="0 0 60 40"><rect x="6" y="6" width="12" height="4" rx="1" class="ln"/><rect x="40" y="6" width="14" height="4" rx="1" class="ln"/><rect x="0" y="13" width="60" height="1.2" class="ln"/><rect x="4" y="19" width="52" height="17" rx="3"/></svg>`],
  ["pill", `<svg viewBox="0 0 60 40"><rect x="16" y="5" width="28" height="8" rx="4" class="ln"/><rect x="4" y="18" width="52" height="18" rx="3"/></svg>`],
  ["stack", `<svg viewBox="0 0 60 40"><rect x="22" y="3" width="16" height="5" rx="1.5" class="ln"/><rect x="12" y="10" width="36" height="3" rx="1.5" class="ln" opacity=".6"/><rect x="4" y="18" width="52" height="18" rx="3"/></svg>`],
  ["minimal", `<svg viewBox="0 0 60 40"><rect x="6" y="6" width="7" height="1.6" class="ln"/><rect x="6" y="9" width="7" height="1.6" class="ln"/><rect x="24" y="5" width="12" height="6" rx="1.5" class="ln"/><rect x="4" y="18" width="52" height="18" rx="3"/></svg>`],
];
const FOOTER_ART: [string, string][] = [
  ["dark", `<svg viewBox="0 0 60 40"><rect x="4" y="4" width="52" height="14" rx="3"/><rect x="0" y="23" width="60" height="17" rx="4" class="ln"/></svg>`],
  ["light", `<svg viewBox="0 0 60 40"><rect x="4" y="4" width="52" height="14" rx="3"/><rect x="0" y="23" width="60" height="17" rx="4" class="ln" opacity=".25"/></svg>`],
  ["accent", `<svg viewBox="0 0 60 40"><rect x="4" y="4" width="52" height="14" rx="3"/><rect x="0" y="23" width="60" height="17" rx="4" class="ac"/></svg>`],
  ["boxed", `<svg viewBox="0 0 60 40"><rect x="4" y="4" width="52" height="14" rx="3"/><rect x="6" y="22" width="48" height="14" rx="5" class="ln"/></svg>`],
  ["center", `<svg viewBox="0 0 60 40"><rect x="4" y="4" width="52" height="12" rx="3"/><rect x="0" y="20" width="60" height="20" rx="4" class="ln"/><rect x="22" y="25" width="16" height="3" rx="1.5" fill="#fff"/><rect x="16" y="31" width="28" height="2" rx="1" fill="#fff" opacity=".7"/></svg>`],
  ["minimal", `<svg viewBox="0 0 60 40"><rect x="4" y="4" width="52" height="20" rx="3"/><rect x="14" y="30" width="32" height="2" rx="1" class="ln"/><rect x="20" y="35" width="20" height="1.5" rx=".75" class="ln" opacity=".5"/></svg>`],
  ["line", `<svg viewBox="0 0 60 40"><rect x="4" y="4" width="52" height="16" rx="3"/><rect x="0" y="25" width="60" height="1.2" class="ln"/><rect x="6" y="30" width="10" height="2" class="ln"/><rect x="24" y="30" width="10" height="2" class="ln"/><rect x="42" y="30" width="10" height="2" class="ln"/></svg>`],
];

export const designPage = owner((ctx) => {
  const l = ctx.locale;
  const th = ctx.store.theme;
  const err = ctx.url.searchParams.get("err");
  const ok = ctx.url.searchParams.get("ok");
  const flash = ok === "font_added" ? ta(l, "a.d.font_added") : ok === "font_removed" ? ta(l, "a.d.font_removed") : flashFrom(ctx);
  const uploadedOpts = (name: keyof Theme, arabic: boolean) => th.customFonts.length
    ? html`<optgroup label="${ta(l, "a.d.fonts_uploaded")}">${th.customFonts.map((f) => html`<option value="u:${f.id}" data-stack="${fontChoice(`u:${f.id}`, th, arabic).stack}" ${th[name] === `u:${f.id}` ? raw("selected") : ""}>${f.name || f.id}</option>`)}</optgroup>`
    : "";
  const sel = (name: keyof Theme, opts: Record<string, { label: string; stack: string }>, arabic: boolean) => html`<select name="${name}" data-font>
    <optgroup label="${ta(l, "a.d.fonts_builtin")}">${Object.entries(opts).map(([k, f]) => html`<option value="${k}" data-stack="${f.stack}" ${th[name] === k ? raw("selected") : ""}>${f.label}</option>`)}</optgroup>
    ${uploadedOpts(name, arabic)}</select>`;
  const color = (name: keyof Theme, label: string) => html`<label class="a-color"><input type="color" name="${name}" value="${th[name] as string}"><span><strong>${label}</strong><code dir="ltr" data-hex>${th[name] as string}</code></span></label>`;
  const choice = (name: keyof Theme, value: string, label: string, art: string) => html`<label class="a-choice"><input type="radio" name="${name}" value="${value}" ${String(th[name]) === value ? raw("checked") : ""}><span class="a-choice-art">${raw(art)}</span><span>${label}</span></label>`;
  const pill = (name: keyof Theme, value: string, label: string) => html`<label class="a-opt"><input type="radio" name="${name}" value="${value}" ${String(th[name]) === value ? raw("checked") : ""}><span>${label}</span></label>`;
  const imageRow = (field: string, label: string, help: string, src: string | null, removeName: string, accept = "image/png,image/jpeg,image/webp", fallback = "") => html`<div class="a-logo-row">
      <span class="a-logo-box">${src || fallback ? html`<img src="${src || fallback}" alt="">` : html`<em>${ctx.store.name.slice(0, 1)}</em>`}</span>
      <div class="a-field"><label for="d-${field}">${label}</label><input id="d-${field}" type="file" name="${field}" accept="${accept}"><small>${help}</small>
        ${src ? html`<label class="a-check"><input type="checkbox" name="${removeName}" value="1"> ${ta(l, "a.d.remove")}</label>` : ""}</div>
    </div>`;
  const faces = Object.values(FONTS).map((f) => f.face ?? "").join("") + Object.values(AR_FONTS).map((f) => f.face).join("")
    + th.customFonts.map((f) => fontChoice(`u:${f.id}`, th, false).face).join("");
  const allKeys = homeKeys(th);
  const order = [...th.homeSections, ...allKeys.filter((k) => !th.homeSections.includes(k))];
  const cols = listCollections(ctx.db, ctx.store.id);

  const body = html`
  <style>${raw(faces)}</style>
  ${err ? html`<p class="a-error" role="alert">${t(l, err as any)}</p>` : ""}
  <form method="post" action="/admin/design" enctype="multipart/form-data" class="a-design" data-design>
    ${csrfField(ctx)}
    <div class="a-design-form">
      <nav class="a-tabs" aria-label="${ta(l, "a.d.title")}">
        <a href="#d-presets">${ta(l, "a.d.presets")}</a><a href="#d-brand">${ta(l, "a.d.brand")}</a><a href="#d-colors">${ta(l, "a.d.colors")}</a><a href="#fonts">${ta(l, "a.d.type")}</a><a href="#d-layout">${ta(l, "a.d.layout")}</a><a href="#d-home">${ta(l, "a.d.home")}</a><a href="#d-fx">${ta(l, "a.d.fx")}</a><a href="#d-season">${ta(l, "a.d.season")}</a>
      </nav>
      <section class="a-card" id="d-presets">
        <h2>${ta(l, "a.d.presets")}</h2>
        <p class="a-muted a-small">${ta(l, "a.d.presets_help")}</p>
        ${lookFilter(l, "design")}
        <div class="look-grid" data-looks="design">${LOOKS.map((p) => html`<button type="button" class="look-card" data-preset="${JSON.stringify(p.theme)}" data-family="${p.family}">
          ${lookArt(p, l)}<strong>${l === "ar" ? p.ar : p.en}</strong><small>${familyName(p, l)}</small></button>`)}</div>
      </section>
      <section class="a-card" id="d-brand">
        <h2>${ta(l, "a.d.brand")}</h2>
        <label class="a-field"><span>${ta(l, "a.d.name")}</span><input name="name" value="${ctx.store.name}" maxlength="60" required data-p-name></label>
        ${imageRow("logo", ta(l, "a.d.logo"), ta(l, "a.d.logo_help"), th.logoPath ? `/uploads/${th.logoPath}-400.webp` : null, "removeLogo", "image/*")}
        ${imageRow("favicon", ta(l, "a.d.tab_icon"), ta(l, "a.d.tab_icon_help"), th.faviconPath ? `/uploads/${th.faviconPath}-180.png` : null, "removeFavicon", undefined, "/favicon.svg")}
        ${imageRow("share", ta(l, "a.d.share"), ta(l, "a.d.share_help"), th.sharePath ? `/uploads/${th.sharePath}-share.jpg` : null, "removeShare")}
      </section>
      <section class="a-card" id="d-colors">
        <h2>${ta(l, "a.d.colors")}</h2>
        <div class="a-colors">
          ${color("primary", ta(l, "a.d.primary"))}
          ${color("accent", ta(l, "a.d.accent"))}
          ${color("bg", ta(l, "a.d.bg"))}
          ${color("text", ta(l, "a.d.text"))}
        </div>
      </section>
      <section class="a-card" id="fonts">
        <h2>${ta(l, "a.d.type")}</h2>
        <div class="a-grid2">
          <label class="a-field"><span>${ta(l, "a.d.f_head")}</span>${sel("fontHeading", FONTS, false)}</label>
          <label class="a-field"><span>${ta(l, "a.d.f_body")}</span>${sel("fontBody", FONTS, false)}</label>
          <label class="a-field"><span>${ta(l, "a.d.f_arhead")}</span>${sel("fontArHeading", AR_FONTS, true)}</label>
          <label class="a-field"><span>${ta(l, "a.d.f_arbody")}</span>${sel("fontArBody", AR_FONTS, true)}</label>
        </div>
        <h3 class="a-sub">${ta(l, "a.d.your_fonts")}</h3>
        <p class="a-muted a-small">${ta(l, "a.d.your_fonts_help")}</p>
        ${th.customFonts.length ? html`<ul class="a-fontlist">${th.customFonts.map((f) => html`<li>
          <span class="a-font-sample" style="font-family:'cf-${f.id}'" aria-hidden="true">Aa أب</span>
          <strong>${f.name || f.id}</strong><code dir="ltr">.${f.file.split(".").pop()}</code>
          <button class="a-btn a-ghost a-small" type="submit" form="font-del-${f.id}">${ta(l, "a.d.font_delete")}</button></li>`)}</ul>` : ""}
        <div class="a-font-add">
          <label class="a-field"><span>${ta(l, "a.d.font_name")}</span><input name="fontName" form="font-add" maxlength="40"></label>
          <label class="a-field"><span>${ta(l, "a.d.font_file")}</span><input type="file" name="font" form="font-add" accept=".woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf" data-max="${MAX_FONT_BYTES}"></label>
          <button class="a-btn a-ghost" type="submit" form="font-add">${ta(l, "a.d.font_upload")}</button>
        </div>
      </section>
      <section class="a-card" id="d-layout">
        <h2>${ta(l, "a.d.layout")}</h2>
        <p class="a-label">${ta(l, "a.d.radius")}</p>
        <div class="a-choices">
          ${choice("radius", "sharp", ta(l, "a.d.r_sharp"), `<svg viewBox="0 0 60 40"><rect x="8" y="6" width="44" height="28" rx="4"/></svg>`)}
          ${choice("radius", "soft", ta(l, "a.d.r_soft"), `<svg viewBox="0 0 60 40"><rect x="8" y="6" width="44" height="28" rx="9"/></svg>`)}
          ${choice("radius", "round", ta(l, "a.d.r_round"), `<svg viewBox="0 0 60 40"><rect x="8" y="6" width="44" height="28" rx="14"/></svg>`)}
        </div>
        <p class="a-label">${ta(l, "a.d.hero")} <small class="a-muted">(${HERO_LAYOUTS.length})</small></p>
        <div class="a-choices a-choices-lib a-heroes" data-more="9" data-pv-hero>
          ${HERO_LAYOUTS.map((h) => choice("heroStyle", h.id, l === "ar" ? h.ar : h.en, `<svg viewBox="0 0 60 40">${h.thumb}</svg>`))}
        </div>
        <p class="a-label">${ta(l, "a.d.header")}</p>
        <div class="a-choices a-choices-lib">
          ${HEADER_ART.map(([v, art]) => choice("headerStyle", v, ta(l, `a.d.hs_${v}` as any), art))}
        </div>
        <p class="a-label">${ta(l, "a.d.logo_place")}</p>
        <div class="a-choices a-choices-2">
          ${choice("logoPlace", "center", ta(l, "a.d.lp_center"), `<svg viewBox="0 0 60 40"><rect x="4" y="15" width="52" height="10" rx="3"/><rect class="ln" x="23" y="17" width="14" height="6" rx="2"/></svg>`)}
          ${choice("logoPlace", "start", ta(l, "a.d.lp_start"), `<svg viewBox="0 0 60 40"><rect x="4" y="15" width="52" height="10" rx="3"/><rect class="ln" x="7" y="17" width="14" height="6" rx="2"/></svg>`)}
        </div>
        <p class="a-label">${ta(l, "a.d.footer")}</p>
        <div class="a-choices a-choices-lib">
          ${FOOTER_ART.map(([v, art]) => choice("footerStyle", v, ta(l, `a.d.fs_${v}` as any), art))}
        </div>
        <p class="a-label">${ta(l, "a.d.cards")}</p>
        <div class="a-choices">
          ${choice("cardShape", "portrait", ta(l, "a.d.c_portrait"), `<svg viewBox="0 0 60 40"><rect x="22" y="5" width="16" height="20" rx="3"/><rect class="ln" x="22" y="29" width="16" height="4" rx="2"/></svg>`)}
          ${choice("cardShape", "square", ta(l, "a.d.c_square"), `<svg viewBox="0 0 60 40"><rect x="21" y="6" width="18" height="18" rx="3"/><rect class="ln" x="21" y="28" width="18" height="4" rx="2"/></svg>`)}
          ${choice("cardShape", "tall", ta(l, "a.d.c_tall"), `<svg viewBox="0 0 60 40"><rect x="23" y="3" width="14" height="24" rx="3"/><rect class="ln" x="23" y="31" width="14" height="4" rx="2"/></svg>`)}
        </div>
        <div class="a-grid2">
          <fieldset class="a-opts"><legend>${ta(l, "a.d.cols")}</legend>${pill("gridCols", "3", "3")}${pill("gridCols", "4", "4")}</fieldset>
          <fieldset class="a-opts"><legend>${ta(l, "a.d.pcols")}</legend>${pill("phoneCols", "1", "1")}${pill("phoneCols", "2", "2")}</fieldset>
          <fieldset class="a-opts"><legend>${ta(l, "a.d.f_name")}</legend>${pill("footerName", "true", ta(l, "a.d.show"))}${pill("footerName", "false", ta(l, "a.d.hide"))}</fieldset>
          <fieldset class="a-opts"><legend>${ta(l, "a.d.text_size")}</legend>${pill("textSize", "s", ta(l, "a.d.ts_s"))}${pill("textSize", "m", ta(l, "a.d.ts_m"))}${pill("textSize", "l", ta(l, "a.d.ts_l"))}</fieldset>
          <fieldset class="a-opts"><legend>${ta(l, "a.d.motion")}</legend>${pill("motion", "full", ta(l, "a.d.m_full"))}${pill("motion", "calm", ta(l, "a.d.m_calm"))}${pill("motion", "off", ta(l, "a.d.m_off"))}<small>${ta(l, "a.d.motion_help")}</small></fieldset>
          <fieldset class="a-opts"><legend>${ta(l, "a.d.dark")}</legend>${pill("darkMode", "off", ta(l, "a.d.dark_off"))}${pill("darkMode", "auto", ta(l, "a.d.dark_auto"))}${pill("darkMode", "switch", ta(l, "a.d.dark_switch"))}<small>${ta(l, "a.d.dark_help")}</small></fieldset>
          <fieldset class="a-opts"><legend>${ta(l, "a.d.buttons")}</legend>${pill("buttonStyle", "solid", ta(l, "a.d.b_solid"))}${pill("buttonStyle", "outline", ta(l, "a.d.b_outline"))}${pill("buttonStyle", "soft", ta(l, "a.d.b_soft"))}</fieldset>
          <fieldset class="a-opts"><legend>${ta(l, "a.d.spacing")}</legend>${pill("spacing", "compact", ta(l, "a.d.sp_compact"))}${pill("spacing", "normal", ta(l, "a.d.sp_normal"))}${pill("spacing", "airy", ta(l, "a.d.sp_airy"))}</fieldset>
          <fieldset class="a-opts"><legend>${ta(l, "a.d.card_style")}</legend>${pill("cardStyle", "plain", ta(l, "a.d.cs_plain"))}${pill("cardStyle", "framed", ta(l, "a.d.cs_framed"))}${pill("cardStyle", "shadow", ta(l, "a.d.cs_shadow"))}</fieldset>
          <fieldset class="a-opts"><legend>${ta(l, "a.d.hover")}</legend>${pill("imageHover", "swap", ta(l, "a.d.hv_swap"))}${pill("imageHover", "zoom", ta(l, "a.d.hv_zoom"))}${pill("imageHover", "none", ta(l, "a.d.hv_none"))}<small>${ta(l, "a.d.hover_help")}</small></fieldset>
          <fieldset class="a-opts"><legend>${ta(l, "a.d.heading_case")}</legend>${pill("headingCase", "normal", ta(l, "a.d.hc_normal"))}${pill("headingCase", "upper", ta(l, "a.d.hc_upper"))}<small>${ta(l, "a.d.hc_help")}</small></fieldset>
          <fieldset class="a-opts a-icon-styles"><legend>${ta(l, "a.d.icons")}</legend>${(["thin", "line", "bold", "classic"] as const).map((v) => html`<label class="a-opt"><input type="radio" name="iconStyle" value="${v}" ${th.iconStyle === v ? raw("checked") : ""}><span class="icons-${v}">${icons.bag(20)}${icons.search(20)}${icons.truck(20)} ${ta(l, `a.d.ic_${v}` as any)}</span></label>`)}<small>${ta(l, "a.d.icons_help")}</small></fieldset>
          <fieldset class="a-opts"><legend>${ta(l, "a.d.social")}</legend>${pill("socialStyle", "brand", ta(l, "a.d.social_brand"))}${pill("socialStyle", "mono", ta(l, "a.d.social_mono"))}<small>${ta(l, "a.d.social_help")}</small></fieldset>
        </div>
      </section>
      <section class="a-card" id="d-fx">
        <h2>${ta(l, "a.d.fx")}</h2>
        <p class="a-muted a-small">${ta(l, "a.d.fx_help")}</p>
        <input type="hidden" name="fxForm" value="1">
        <div class="a-fx-grid">${FX3D.map((x) => html`<label class="a-fx"><input type="checkbox" name="fx3d" value="${x}" ${th.fx3d.includes(x) ? raw("checked") : ""}>
          <span class="a-fx-demo fx-demo-${x}" aria-hidden="true"><i></i><i></i><i></i></span>
          <strong>${ta(l, `a.d.fx_${x}` as any)}</strong><small>${ta(l, `a.d.fx_${x}_help` as any)}</small></label>`)}</div>
      </section>
      ${seasonSection(ctx)}
      <section class="a-card" id="d-home">
        <h2>${ta(l, "a.d.home")}</h2>
        <p class="a-muted a-small">${ta(l, "a.d.home_help")}</p>
        <input type="hidden" name="homeForm" value="1">
        <ol class="a-sections" data-sections>${order.map((k, i) => {
          const blk = blockOf(th, k);
          const canCopy = blk || (BLOCK_KINDS as readonly string[]).includes(k);
          return html`<li data-key="${k}" id="${blk ? `blk-${blk.id}` : `sec-${k}`}" class="${blk ? "is-extra" : ""}">
          <label class="a-check"><input type="checkbox" name="show_${k}" value="1" ${th.homeSections.includes(k) ? raw("checked") : ""}> ${keyLabel(l, th, k)}</label>
          <label class="a-order"><span class="visually-hidden">${ta(l, "a.d.position")}</span><select name="order_${k}">${allKeys.map((_, n) => html`<option value="${n + 1}" ${n === i ? raw("selected") : ""}>${n + 1}</option>`)}</select></label>
          <span class="a-move"><button type="button" class="a-icon-btn" data-move="-1" aria-label="${ta(l, "a.d.move_up")}">↑</button><button type="button" class="a-icon-btn" data-move="1" aria-label="${ta(l, "a.d.move_down")}">↓</button></span>
          ${canCopy ? html`<span class="a-blk-actions">
            <button class="a-btn a-ghost a-sm" name="blockAction" value="dup:${k}">${ta(l, "a.d.blk_dup")}</button>
            ${blk ? html`<button class="a-btn a-ghost a-sm a-danger-text" name="blockAction" value="del:${blk.id}">${ta(l, "a.d.blk_del")}</button>` : ""}
          </span>` : ""}
          ${blk ? blockEditor(l, blk, cols) : ""}
          ${sectionStyleBox(ctx, k)}
        </li>`; })}</ol>
        <div class="a-blk-add">
          <p class="a-label">${ta(l, "a.d.blk_add")}</p>
          ${BLOCK_KINDS.map((kind) => html`<button class="a-btn a-ghost" name="blockAction" value="add:${kind}">+ ${ta(l, SECTION_LABEL[kind] as any)}</button>`)}
          <small class="a-muted">${ta(l, "a.d.blk_help")}</small>
        </div>
      </section>
    </div>
    <aside class="a-design-preview">
      <p class="a-label">${ta(l, "a.d.preview")}</p>
      <div class="a-preview" data-preview style="--p-primary:${th.primary};--p-on-primary:${onColor(th.primary)};--p-accent:${accentSurface(th.accent)};--p-on-accent:${onColor(accentSurface(th.accent))};--p-bg:${th.bg};--p-text:${th.text};--p-r:${RADIUS_PX[th.radius]}px;--p-ratio:${th.cardShape === "square" ? "1" : th.cardShape === "tall" ? "2/3" : "4/5"};--p-head:${fontChoice(l === "ar" ? th.fontArHeading : th.fontHeading, th, l === "ar").stack};--p-body:${fontChoice(l === "ar" ? th.fontArBody : th.fontBody, th, l === "ar").stack}" data-lang="${l}">
        <div class="p-head"><span class="p-logo" data-p-logo>${ctx.store.name}</span><span class="p-dots"><i></i><i></i></span></div>
        <div class="p-hero"><span class="p-hero-title" data-p-title>${ctx.store.name}</span><span class="p-btn">${t(l, "home.see_all")}</span></div>
        <div class="p-cards">
          <div class="p-card"><span class="p-img"></span><span class="p-tag">${ta(l, "a.d.preview_sale")}</span><span class="p-name">${t(l, "nav.store")}</span></div>
          <div class="p-card"><span class="p-img alt"></span><span class="p-name">${t(l, "nav.sales")}</span></div>
        </div>
        <span class="p-btn p-btn-block">${ta(l, "a.d.preview_btn")}</span>
      </div>
      <p class="a-muted">${ta(l, "a.d.help")}</p>
      <button class="a-btn a-btn-block" type="submit">${ta(l, "a.save")}</button>
    </aside>
  </form>
  <form id="font-add" method="post" action="/admin/design/fonts" enctype="multipart/form-data">${csrfField(ctx)}</form>
  ${th.customFonts.map((f) => html`<form id="font-del-${f.id}" method="post" action="/admin/design/fonts/${f.id}/delete">${csrfField(ctx)}</form>`)}`;
  return adminLayout(ctx, { title: ta(l, "a.d.title"), body, active: "/admin/design", flash,
    actions: html`<a class="a-btn a-ghost" href="/" target="_blank" rel="noopener">${ta(l, "a.view_site")}</a>` });
});

/** Seasonal styles: 5 ready-made versions per season, laid over the shop's look. */
function seasonSection(ctx: AdminCtx): SafeHtml {
  const l = ctx.locale, st = ctx.store.settings;
  const cur = seasonById(st.season)?.id ?? "";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: SHOP_TZ }).format(new Date());
  const live = activeSeason(st.season, st.seasonUntil, today);
  const decoName = (d: string) => ta(l, `a.d.sd_${d}` as any);
  return html`<section class="a-card" id="d-season">
    <h2>${ta(l, "a.d.season")}</h2>
    <p class="a-muted a-small">${ta(l, "a.d.season_help")}</p>
    <input type="hidden" name="seasonForm" value="1">
    ${cur && !live ? html`<p class="a-muted">${ta(l, "a.d.season_ended")}</p>` : ""}
    <label class="a-season-off"><input type="radio" name="season" value="" ${cur ? "" : raw("checked")}> ${ta(l, "a.d.season_none")}</label>
    ${SEASON_KINDS.map((k) => html`<fieldset class="a-season-kind"><legend>${l === "ar" ? SEASON_KIND_NAMES[k].ar : SEASON_KIND_NAMES[k].en}</legend>
      <div class="a-season-grid">${SEASONS.filter((x) => x.kind === k).map((x) => html`<label class="a-season s-${k}">
        <input type="radio" name="season" value="${x.id}" ${cur === x.id ? raw("checked") : ""}>
        <span class="a-season-art" aria-hidden="true"><i></i></span>
        <strong>${l === "ar" ? x.ar : x.en}</strong>
        <small>${x.deco.map(decoName).join(" · ")}</small>
        <a href="/?season=${x.id}" target="_blank" rel="noopener" class="a-season-try">${ta(l, "a.d.season_preview")}</a>
      </label>`)}</div></fieldset>`)}
    <div class="a-grid3">
      <label class="a-field"><span>${ta(l, "a.d.season_until")}</span><input type="date" name="seasonUntil" value="${st.seasonUntil ?? ""}"><small>${ta(l, "a.d.season_until_help")}</small></label>
      <label class="a-field"><span>${ta(l, "a.d.season_text_ar")}</span><input name="seasonTextAr" maxlength="90" dir="rtl" value="${st.seasonTextAr ?? ""}"></label>
      <label class="a-field"><span>${ta(l, "a.d.season_text_en")}</span><input name="seasonTextEn" maxlength="90" dir="ltr" value="${st.seasonTextEn ?? ""}"></label>
    </div>
  </section>`;
}

/** Background, spacing and alignment for one home section. */
function sectionStyleBox(ctx: AdminCtx, k: HomeKey): SafeHtml {
  const l = ctx.locale;
  const st = ctx.store.theme.sectionStyles[k] ?? { bg: "none", color: "#ffffff", media: null, pad: "m", align: "start" };
  const opt = (name: string, v: string, label: string, cur: string) => html`<label class="a-opt"><input type="radio" name="${name}_${k}" value="${v}" ${cur === v ? raw("checked") : ""}><span>${label}</span></label>`;
  const media = st.media ? (isVideoPath(st.media) ? html`<video src="/uploads/${st.media}" muted playsinline preload="metadata" class="a-sec-thumb"></video>` : html`<img src="/uploads/${st.media}-400.webp" alt="" class="a-sec-thumb">`) : "";
  return html`<details class="a-sec-style" ${st.bg !== "none" || st.pad !== "m" || st.align !== "start" ? raw("open") : ""}>
    <summary>${ta(l, "a.d.sec_style")}${st.bg !== "none" ? html` <span class="a-pill">${ta(l, `a.d.sbg_${st.bg}` as any)}</span>` : ""}</summary>
    <div class="a-sec-grid" data-sec-style>
      <fieldset class="a-opts"><legend>${ta(l, "a.d.sec_bg")}</legend>${opt("sbg", "none", ta(l, "a.d.sbg_none"), st.bg)}${opt("sbg", "color", ta(l, "a.d.sbg_color"), st.bg)}${opt("sbg", "image", ta(l, "a.d.sbg_image"), st.bg)}${opt("sbg", "video", ta(l, "a.d.sbg_video"), st.bg)}</fieldset>
      <label class="a-color a-sec-color"><input type="color" name="scolor_${k}" value="${st.color}"><span><strong>${ta(l, "a.d.sbg_color")}</strong></span></label>
      <div class="a-field a-sec-media">${media}<label>${ta(l, "a.d.sec_media")}<input type="file" name="smedia_${k}" accept="image/*,video/mp4,video/webm,video/quicktime"></label><small>${ta(l, "a.d.sec_media_help")}</small>
        ${st.media ? html`<label class="a-check"><input type="checkbox" name="sremove_${k}" value="1"> ${ta(l, "a.d.remove")}</label>` : ""}</div>
      <fieldset class="a-opts"><legend>${ta(l, "a.d.sec_pad")}</legend>${opt("spad", "s", ta(l, "a.d.sp_compact"), st.pad)}${opt("spad", "m", ta(l, "a.d.sp_normal"), st.pad)}${opt("spad", "l", ta(l, "a.d.sp_airy"), st.pad)}</fieldset>
      <fieldset class="a-opts"><legend>${ta(l, "a.d.sec_align")}</legend>${opt("salign", "start", ta(l, "a.d.al_start"), st.align)}${opt("salign", "center", ta(l, "a.d.al_center"), st.align)}</fieldset>
    </div>
  </details>`;
}

/** Reads every section's background settings; uploads a new photo or video when one was chosen. */
/** dry = for the live preview: nothing is uploaded or deleted */
async function sectionStylesFrom(ctx: AdminCtx, dry = false): Promise<Theme["sectionStyles"]> {
  const f = ctx.form;
  const cur = ctx.store.theme.sectionStyles;
  const out: Theme["sectionStyles"] = {};
  for (const k of homeKeys(ctx.store.theme)) {
    const old = cur[k];
    let media = old?.media ?? null;
    if (fstr(f, `sremove_${k}`) === "1") { if (!dry) deleteMedia(media); media = null; }
    const bg = (["none", "color", "image", "video"].includes(fstr(f, `sbg_${k}`)) ? fstr(f, `sbg_${k}`) : old?.bg ?? "none") as SectionStyle["bg"];
    const file = f?.get(`smedia_${k}`);
    if (!dry && file instanceof File && file.size > 0) {
      const video = bg === "video" || (bg !== "image" && /^video\//.test(file.type));
      const fresh = video ? await saveVideo(ctx.store.id, file) : (await saveUpload(ctx.store.id, file)).pathBase;
      if (isVideoPath(media)) deleteMedia(media);
      media = fresh;
    }
    const pad = (["s", "m", "l"].includes(fstr(f, `spad_${k}`)) ? fstr(f, `spad_${k}`) : old?.pad ?? "m") as SectionStyle["pad"];
    const align = (fstr(f, `salign_${k}`) === "center" ? "center" : fstr(f, `salign_${k}`) === "start" ? "start" : old?.align ?? "start") as SectionStyle["align"];
    const color = HEX.test(fstr(f, `scolor_${k}`)) ? fstr(f, `scolor_${k}`).toLowerCase() : old?.color ?? "#ffffff";
    // the background follows the file that's there: a new file with "Page colour"/"Colour" picked shows it, a video in a photo slot plays
    const uploaded = !dry && file instanceof File && file.size > 0;
    const kind = (bg === "none" || bg === "color") && uploaded ? (isVideoPath(media) ? "video" : "image")
      : bg === "image" && isVideoPath(media) ? "video" : bg === "video" && media && !isVideoPath(media) ? "image" : bg;
    if (kind !== "none" || pad !== "m" || align !== "start" || media) out[k] = { bg: kind, color, media, pad, align };
  }
  return out;
}

/** Ticked home sections, in the order the owner chose (ties keep the usual order). */
function sectionsFrom(f: FormData | null, keys: readonly HomeKey[] = HOME_SECTIONS): HomeKey[] {
  return keys.filter((k) => fstr(f, `show_${k}`) === "1")
    .map((k, i) => ({ k, n: Number(fstr(f, `order_${k}`)) || 99, i }))
    .sort((a, b) => a.n - b.n || a.i - b.i)
    .map((x) => x.k);
}

/** The look as the Design form describes it. dry = for the live preview (no uploads, nothing deleted). */
async function themeFromForm(ctx: AdminCtx, dry: boolean): Promise<Theme> {
  const f = ctx.form;
  const cur = ctx.store.theme;
  const pick = <K extends keyof Theme>(k: K, ok: (v: string) => boolean): Theme[K] => {
    const v = fstr(f, k, 40);
    return (v && ok(v) ? (k === "primary" || k === "accent" || k === "bg" || k === "text" ? v.toLowerCase() : v) : cur[k]) as Theme[K];
  };
  const among = <K extends keyof Theme>(k: K, options: readonly string[]): Theme[K] => {
    const v = fstr(f, k, 20);
    if (!options.includes(v)) return cur[k];
    return (v === "true" ? true : v === "false" ? false : /^\d+$/.test(v) ? Number(v) : v) as Theme[K];
  };
  const fontOk = (list: Record<string, unknown>) => (v: string) => v in list || cur.customFonts.some((x) => `u:${x.id}` === v);
  let theme: Theme = sanitizeTheme({
    ...cur,
    primary: pick("primary", (v) => HEX.test(v)),
    accent: pick("accent", (v) => HEX.test(v)),
    bg: pick("bg", (v) => HEX.test(v)),
    text: pick("text", (v) => HEX.test(v)),
    fontHeading: pick("fontHeading", fontOk(FONTS)),
    fontBody: pick("fontBody", fontOk(FONTS)),
    fontArHeading: pick("fontArHeading", fontOk(AR_FONTS)),
    fontArBody: pick("fontArBody", fontOk(AR_FONTS)),
    radius: pick("radius", (v) => v in RADIUS_PX),
    heroStyle: pick("heroStyle", (v) => HERO_IDS.includes(v)),
    headerStyle: among("headerStyle", HEADER_STYLES),
    logoPlace: among("logoPlace", ["center", "start"]),
    footerStyle: among("footerStyle", FOOTER_STYLES),
    footerName: fstr(f, "footerName") === "0" ? false : fstr(f, "footerName") === "1" ? true : among("footerName", ["true", "false"]),
    cardShape: among("cardShape", ["portrait", "square", "tall"]),
    gridCols: among("gridCols", ["3", "4"]),
    phoneCols: among("phoneCols", ["1", "2"]),
    textSize: among("textSize", ["s", "m", "l"]),
    motion: among("motion", ["full", "calm", "off"]),
    darkMode: among("darkMode", ["off", "auto", "switch"]),
    homeSections: fstr(f, "homeForm") === "1" ? sectionsFrom(f, homeKeys(cur)) : cur.homeSections,
    homeBlocks: fstr(f, "homeForm") === "1" ? cur.homeBlocks.map((b) => ({ ...b,
      textAr: f?.has(`blk_${b.id}_ar`) ? fstr(f, `blk_${b.id}_ar`, 1200) : b.textAr,
      textEn: f?.has(`blk_${b.id}_en`) ? fstr(f, `blk_${b.id}_en`, 1200) : b.textEn,
      col: f?.has(`blk_${b.id}_col`) ? fstr(f, `blk_${b.id}_col`, 80) : b.col })) : cur.homeBlocks,
    buttonStyle: among("buttonStyle", ["solid", "outline", "soft"]),
    spacing: among("spacing", ["compact", "normal", "airy"]),
    cardStyle: among("cardStyle", ["plain", "framed", "shadow"]),
    imageHover: among("imageHover", ["swap", "zoom", "none"]),
    headingCase: among("headingCase", ["normal", "upper"]),
    socialStyle: among("socialStyle", ["brand", "mono"]),
    iconStyle: among("iconStyle", ["thin", "line", "bold", "classic"]),
    fx3d: fstr(f, "fxForm") === "1" ? FX3D.filter((x) => (f?.getAll("fx3d") ?? []).includes(x)) : cur.fx3d,
  });
  if (fstr(f, "homeForm") === "1") theme = sanitizeTheme({ ...theme, sectionStyles: await sectionStylesFrom(ctx, dry) });
  if (fstr(f, "removeLogo") === "1") theme = { ...theme, logoPath: null };
  if (fstr(f, "removeFavicon") === "1") theme = { ...theme, faviconPath: null };
  if (fstr(f, "removeShare") === "1") theme = { ...theme, sharePath: null };
  return theme;
}

/** The seasonal style as the form describes it (kept in settings, not the look). */
function seasonFromForm(f: FormData | null) {
  if (fstr(f, "seasonForm") !== "1") return null;
  const id = fstr(f, "season", 20);
  const r = cleanRules({ season: seasonById(id) ? id : undefined, seasonUntil: fstr(f, "seasonUntil", 10), seasonTextAr: fstr(f, "seasonTextAr", 90), seasonTextEn: fstr(f, "seasonTextEn", 90) });
  return { season: r.season ?? null, seasonUntil: r.season ? r.seasonUntil ?? null : null, seasonTextAr: r.seasonTextAr ?? null, seasonTextEn: r.seasonTextEn ?? null };
}

/** Live preview: the unsaved design goes to the phone preview under a short-lived code; nothing is saved. */
export const designPreview = owner(async (ctx) => {
  const theme = sanitizeTheme(await themeFromForm(ctx, true));
  const name = fstr(ctx.form, "name", 60).replace(/[<>]/g, "");
  const token = putDraft(ctx.store.id, { theme, name: name || null, settings: seasonFromForm(ctx.form) });
  return new Response(JSON.stringify({ token }), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
});

export const designSubmit = owner(async (ctx) => {
  const f = ctx.form;
  let theme: Theme;
  try {
    theme = await themeFromForm(ctx, false);
  } catch (e) {
    if (e instanceof UploadError) return redirect(`/admin/design?err=${e.messageKey}`);
    throw e;
  }
  const uploads: [string, (id: number, file: Blob) => Promise<{ pathBase: string }>, "logoPath" | "faviconPath" | "sharePath"][] = [
    ["logo", (id, file) => saveUpload(id, file), "logoPath"], ["favicon", saveIcon, "faviconPath"], ["share", saveShareImage, "sharePath"],
  ];
  for (const [field, save, key] of uploads) {
    const file = f?.get(field);
    if (!(file instanceof File) || file.size === 0) continue;
    try {
      theme = { ...theme, [key]: (await save(ctx.store.id, file)).pathBase };
    } catch (e) {
      if (e instanceof UploadError) return redirect(`/admin/design?err=${e.messageKey}`);
      throw e;
    }
  }
  // page builder buttons (Duplicate / Delete / Add) save everything typed, then change the section list
  let focus = "";
  const action = fstr(f, "blockAction", 40);
  if (action) ({ theme, focus } = applyBlockAction(ctx, sanitizeTheme(theme), action));
  theme = sanitizeTheme(theme);
  const name = fstr(f, "name", 60).replace(/[<>]/g, "");
  saveTheme(ctx, theme, name || ctx.store.name);
  // seasonal style: kept in the shop's settings, apart from the look, so changing the look never removes it
  const patch = seasonFromForm(f);
  if (patch) {
    ctx.db.query("UPDATE stores SET settings_json = json_patch(COALESCE(settings_json, '{}'), ?) WHERE id = ?").run(JSON.stringify(patch), ctx.store.id);
  }
  return redirect(`/admin/design?ok=saved${focus ? `#${focus}` : ""}`);
});

export const designFontAdd = owner(async (ctx) => {
  const file = ctx.form?.get("font");
  if (!(file instanceof File) || file.size === 0) return redirect("/admin/design?err=font.not_font#fonts");
  const theme = ctx.store.theme;
  try {
    const label = fstr(ctx.form, "fontName", 40) || file.name.replace(/\.[^.]*$/, "");
    const font = await saveFont(ctx.store.id, file, label, theme.customFonts);
    saveTheme(ctx, sanitizeTheme({ ...theme, customFonts: [...theme.customFonts, font] }));
    return redirect("/admin/design?ok=font_added#fonts");
  } catch (e) {
    if (e instanceof FontError) return redirect(`/admin/design?err=${e.messageKey}#fonts`);
    throw e;
  }
});

export const designFontDelete = owner((ctx) => {
  const theme = ctx.store.theme;
  const font = theme.customFonts.find((x) => x.id === ctx.params.id);
  if (font) {
    deleteFontFile(font);
    // choices that used this font fall back to the defaults
    saveTheme(ctx, sanitizeTheme({ ...theme, customFonts: theme.customFonts.filter((x) => x !== font) }));
  }
  return redirect("/admin/design?ok=font_removed#fonts");
});
