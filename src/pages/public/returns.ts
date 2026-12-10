// The shop's return and exchange policy: the owner's own words (Pages → Return policy), or a starting template.
import { html, type SafeHtml } from "../../render/html";
import { t } from "../../i18n/index";
import { getPageContent } from "../../catalog/content";
import { page, pageHero } from "./common";
import type { Ctx } from "../context";

/** Paragraphs split by blank lines; lines starting with "- " become a list. */
export function policyBlocks(text: string): SafeHtml {
  return html`${text.split(/\n\s*\n/).map((block) => block.trim()).filter(Boolean).map((block) => {
    const lines = block.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    const items = lines.filter((x) => /^[-•]\s+/.test(x));
    if (items.length === lines.length) return html`<ul>${items.map((x) => html`<li>${x.replace(/^[-•]\s+/, "")}</li>`)}</ul>`;
    if (items.length && !/^[-•]\s+/.test(lines[0])) return html`<p>${lines[0]}</p><ul>${lines.slice(1).map((x) => html`<li>${x.replace(/^[-•]\s+/, "")}</li>`)}</ul>`;
    return html`<p class="pre">${block}</p>`;
  })}`;
}

export function returnsPage(ctx: Ctx): Response {
  const l = ctx.locale;
  const text = getPageContent(ctx.db, ctx.store.id, "returns_policy", l) || t(l, "returns.default");
  return page(ctx, t(l, "returns.title"), text.slice(0, 160), html`
    ${pageHero(ctx, { title: t(l, "returns.title"), crumbs: [["/returns", t(l, "returns.title")]], tone: "plain" })}
    <section class="wrap section tight policy">${policyBlocks(text)}</section>`);
}
