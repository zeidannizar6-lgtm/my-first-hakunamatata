// The 3D gift card: front with the shop's logo and amount, back with the names, message and code.
// It tilts toward the pointer (or floats gently on phones) and flips; still for reduced motion.
import { html, raw, type SafeHtml } from "./html";
import { t } from "../i18n/index";
import { formatMoney } from "../catalog/pricing";
import type { Locale, Store } from "../types";
import { onColor } from "./theme";
import { assetVersion } from "./assets";
import type { GiftDesign } from "../orders/giftcards";

export type GiftFace = { design: GiftDesign; amount: number | null; toName?: string; fromName?: string; message?: string; code?: string | null };

export const giftAssets = () => html`<link rel="stylesheet" href="/assets/giftcard.css?v=${assetVersion()}"><script src="/assets/giftcard.js?v=${assetVersion()}" defer></script>`;

/** `tile`: the small front-only card used as a product picture in the shop list (assets added once by the page). */
export function giftCard3d(store: Store, l: Locale, g: GiftFace, opts: { live?: boolean; flip?: boolean; tile?: boolean } = {}): SafeHtml {
  const logo = store.theme.logoPath
    ? html`<img class="g3d-logo" src="/uploads/${store.theme.logoPath}-400.webp" alt="${store.name}">`
    : html`<span class="g3d-name">${store.name}</span>`;
  const initial = [...store.name.trim()][0] ?? "";
  const th = store.theme;
  // the card carries its own colours and assets, so it looks the same in the shop and in the owner's panel
  return html`${opts.tile ? "" : giftAssets()}
  <div class="g3d ${opts.tile ? "g3d-tile" : ""}" data-gift3d ${opts.live ? raw("data-gift-live") : ""} data-design="${g.design}" style="--gp:${th.primary};--gp-on:${onColor(th.primary)};--ga:${th.accent};--ga-on:${onColor(th.accent)};--g-initial:'${initial.replace(/['\\]/g, "")}'">
    <div class="g3d-float"><div class="g3d-card" data-g3d-card>
      <div class="g3d-face g3d-front">
        <span class="g3d-pattern" aria-hidden="true"></span>
        <div class="g3d-top">${logo}<span class="g3d-chip" aria-hidden="true"></span></div>
        <div class="g3d-bottom"><span class="g3d-label">${t(l, "gift.card")}</span><strong class="g3d-amount" data-g-amount>${g.amount ? formatMoney(g.amount, l) : ""}</strong></div>
        <span class="g3d-shine" aria-hidden="true"></span>
      </div>
      ${opts.tile ? "" : html`<div class="g3d-face g3d-back" ${opts.flip ? "" : raw('aria-hidden="true"')}>
        <span class="g3d-pattern" aria-hidden="true"></span>
        <p class="g3d-to"><small>${t(l, "gift.to")}</small> <span data-g-to>${g.toName ?? ""}</span></p>
        <p class="g3d-msg" data-g-msg dir="auto">${g.message ?? ""}</p>
        <p class="g3d-from"><small>${t(l, "gift.from")}</small> <span data-g-from>${g.fromName ?? ""}</span></p>
        ${g.code ? html`<p class="g3d-code" dir="ltr">${g.code}</p>` : ""}
      </div>`}
    </div></div>
    ${opts.flip ? html`<button type="button" class="btn btn-ghost a-btn a-ghost g3d-flip" data-g3d-flip aria-pressed="false">${t(l, "gift.flip")}</button>` : ""}
  </div>`;
}
