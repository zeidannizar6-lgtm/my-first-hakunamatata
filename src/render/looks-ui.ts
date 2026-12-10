// A small live sample of a ready-made look: its page colour, heading font, button and sale tag.
import { html, raw, type SafeHtml } from "./html";
import { LOOKS, LOOK_FAMILIES, type Look } from "../catalog/looks";
import { FONTS, AR_FONTS, onColor } from "./theme";
import type { Locale } from "../types";

export function lookArt(look: Look, l: Locale): SafeHtml {
  const t = look.theme;
  const head = (l === "ar" ? AR_FONTS[t.fontArHeading] : FONTS[t.fontHeading])?.stack ?? "inherit";
  const style = `--lb:${t.bg};--lt:${t.text};--lp:${t.primary};--lo:${onColor(t.primary)};--la:${t.accent};--lao:${onColor(t.accent)};--lh:${head};--lr:${t.radius === "sharp" ? 3 : t.radius === "soft" ? 8 : 16}px`;
  return html`<span class="look-art btn-${t.buttonStyle}" style="${raw(style)}" aria-hidden="true">
    <b class="${t.headingCase === "upper" ? "is-upper" : ""}">${l === "ar" ? "أناقة" : "Style"}</b>
    <span class="look-row"><em>${l === "ar" ? "تسوّق" : "Shop"}</em><u>−20%</u></span>
  </span>`;
}

/** Filter chips for the look families (the script hides cards of other families). */
export function lookFilter(l: Locale, scope: string): SafeHtml {
  return html`<div class="look-filter" role="group" aria-label="${l === "ar" ? "النمط" : "Style"}" data-look-filter="${scope}">
    <button type="button" aria-pressed="true" data-family="">${l === "ar" ? "الكل" : "All"} (${LOOKS.length})</button>
    ${LOOK_FAMILIES.map((f) => html`<button type="button" aria-pressed="false" data-family="${f.id}">${l === "ar" ? f.ar : f.en}</button>`)}
  </div>`;
}

export const familyName = (look: Look, l: Locale) => { const f = LOOK_FAMILIES.find((x) => x.id === look.family)!; return l === "ar" ? f.ar : f.en; };
