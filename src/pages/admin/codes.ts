import { html } from "../../render/html";
import { ta } from "../../i18n/admin";
import { createCode, deleteCode, listCodes } from "../../orders/codes";
import { icons } from "../../render/icons";
import { redirect } from "../context";
import { adminLayout, csrfField, flashFrom, fstr, owner } from "./shared";

export const codesPage = owner((ctx) => {
  const l = ctx.locale;
  const codes = listCodes(ctx.db, ctx.store.id);
  const err = ctx.url.searchParams.get("err");
  const today = new Date().toISOString().slice(0, 10);
  const body = html`
  <div class="a-dash">
    <section class="a-card a-span2">
      <p class="a-lead">${ta(l, "a.c.help")}</p>
      ${codes.length ? html`<div class="a-table-wrap"><table class="a-table"><tbody>${codes.map((c) => {
        const expired = !!c.endsAt && c.endsAt < today, usedUp = c.maxUses != null && c.uses >= c.maxUses;
        return html`<tr><td><code class="a-code">${c.code}</code></td><td class="a-num">${c.percent}%</td>
          <td class="a-muted">${c.uses === 1 ? ta(l, "a.c.used_once") : ta(l, "a.c.used", { n: c.uses })}${c.maxUses ? ` / ${c.maxUses}` : ""}</td>
          <td>${expired || usedUp ? html`<span class="a-pill">${ta(l, expired ? "a.c.expired" : "a.c.used_up")}</span>` : html`<span class="a-pill s-delivered">${ta(l, "a.c.active")}</span>`}${c.endsAt ? html` <span class="a-muted a-small">${ta(l, "a.c.until")} ${c.endsAt}</span>` : ""}</td>
          <td><form method="post" action="/admin/codes/${c.id}/delete" data-confirm="${ta(l, "a.confirm_delete")}">${csrfField(ctx)}<button class="a-btn a-ghost a-sm" type="submit">${icons.trash(16)}</button></form></td></tr>`;
      })}</tbody></table></div>` : html`<p class="a-muted">${ta(l, "a.c.empty")}</p>`}
    </section>
    <section class="a-card">
      <h2>${ta(l, "a.c.add")}</h2>
      ${err ? html`<p class="a-error" role="alert">${ta(l, "a.c.err")}</p>` : ""}
      <form method="post" action="/admin/codes" class="a-form">
        ${csrfField(ctx)}
        <label class="a-field"><span>${ta(l, "a.c.code")}</span><input name="code" required maxlength="30" dir="ltr" placeholder="INSTA10" style="text-transform:uppercase"></label>
        <label class="a-field"><span>${ta(l, "a.c.percent")}</span><input name="percent" required inputmode="numeric" dir="ltr" placeholder="10"></label>
        <label class="a-field"><span>${ta(l, "a.c.max")}</span><input name="maxUses" inputmode="numeric" dir="ltr"></label>
        <label class="a-field"><span>${ta(l, "a.c.ends")}</span><input name="endsAt" type="date" dir="ltr"></label>
        <button class="a-btn" type="submit">${icons.plus(18)} ${ta(l, "a.c.create")}</button>
      </form>
    </section>
  </div>`;
  return adminLayout(ctx, { title: ta(l, "a.nav.codes"), body, active: "/admin/codes", flash: flashFrom(ctx) });
});

export const codeCreate = owner((ctx) => {
  try {
    createCode(ctx.db, ctx.store.id, {
      code: fstr(ctx.form, "code", 30), percent: Number(fstr(ctx.form, "percent", 3)),
      maxUses: Number(fstr(ctx.form, "maxUses", 6)) || null, endsAt: fstr(ctx.form, "endsAt", 10) || null,
    });
  } catch {
    return redirect("/admin/codes?err=1");
  }
  return redirect("/admin/codes?ok=saved");
});

export const codeDelete = owner((ctx) => {
  deleteCode(ctx.db, ctx.store.id, Number(ctx.params.id));
  return redirect("/admin/codes?ok=deleted");
});
