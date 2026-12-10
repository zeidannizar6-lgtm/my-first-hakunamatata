import { html, raw } from "../../render/html";
import { recordPassword } from "../../stores/folder";
import { ta } from "../../i18n/admin";
import { createUser } from "../../auth/session";
import { icons } from "../../render/icons";
import { redirect } from "../context";
import { adminLayout, adminNotFound, csrfField, fstr, owner, type AdminCtx } from "./shared";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function teamView(ctx: AdminCtx, state: { error?: string; email?: string; status?: number } = {}): Response {
  const l = ctx.locale;
  const users = ctx.db.query("SELECT id, email, access, perms FROM users WHERE store_id = ? AND role = 'owner' ORDER BY access = 'staff', id").all(ctx.store.id) as { id: number; email: string; access: string; perms: string }[];
  const loginUrl = `${ctx.origin}/admin/login`;
  const body = html`
  <div class="a-dash">
    <section class="a-card a-span2">
      <p class="a-lead">${ta(l, "a.t.help")}</p>
      <ul class="a-team">${users.map((u) => html`<li>
        <span class="a-avatar ${u.access === "staff" ? "staff" : ""}">${u.email.slice(0, 1).toUpperCase()}</span>
        <span class="a-team-who"><strong dir="ltr">${u.email}</strong><span class="a-pill ${u.access === "staff" ? "" : "s-confirmed"}">${u.access === "staff" ? ta(l, "a.t.staff") : ta(l, "a.t.owner")}</span>${u.id === ctx.session.user.id ? html` <span class="a-muted">(${ta(l, "a.t.you")})</span>` : ""}</span>
        ${u.access === "staff" ? html`<form method="post" action="/admin/team/${u.id}/perms" class="a-perms">${csrfField(ctx)}
          <span class="a-muted a-small">${ta(l, "a.t.can")}</span>
          <label class="a-check"><input type="checkbox" checked disabled> <span>${ta(l, "a.t.p_products")}</span></label>
          <label class="a-check"><input type="checkbox" name="perm" value="orders" ${u.perms.split(",").includes("orders") ? raw("checked") : ""}> <span>${ta(l, "a.t.p_orders")}</span></label>
          <label class="a-check"><input type="checkbox" name="perm" value="sell" ${u.perms.split(",").includes("sell") ? raw("checked") : ""}> <span>${ta(l, "a.t.p_sell")}</span></label>
          <button class="a-btn a-ghost a-sm" type="submit">${ta(l, "a.save")}</button></form>` : ""}
        ${u.access === "staff" ? html`<form method="post" action="/admin/team/${u.id}/delete" data-confirm="${ta(l, "a.t.confirm")}">${csrfField(ctx)}<button class="a-btn a-ghost a-sm" type="submit">${icons.trash(16)} ${ta(l, "a.t.remove")}</button></form>` : ""}
      </li>`)}</ul>
    </section>
    <section class="a-card">
      <h2>${ta(l, "a.t.add")}</h2>
      ${state.error ? html`<p class="a-error" role="alert">${state.error}</p>` : ""}
      <form method="post" action="/admin/team" class="a-form">
        ${csrfField(ctx)}
        <label class="a-field"><span>${ta(l, "a.t.email")}</span><input name="email" type="email" required value="${state.email ?? ""}" dir="ltr" autocomplete="off"></label>
        <label class="a-field"><span>${ta(l, "a.t.password")}</span><input name="password" type="text" required minlength="8" dir="ltr" autocomplete="new-password"></label>
        <button class="a-btn" type="submit">${icons.plus(18)} ${ta(l, "a.t.create")}</button>
      </form>
      <p class="a-muted a-small">${ta(l, "a.t.share")} <code dir="ltr">${loginUrl}</code></p>
    </section>
  </div>`;
  const ok = ctx.url.searchParams.get("ok");
  return adminLayout(ctx, { title: ta(l, "a.t.title"), body, active: "/admin/team", status: state.status,
    flash: ok === "created" ? ta(l, "a.t.created") : ok === "deleted" ? ta(l, "a.deleted") : ok === "saved" ? ta(l, "a.saved") : null });
}

export const teamPage = owner((ctx) => teamView(ctx));

export const teamCreate = owner(async (ctx) => {
  const l = ctx.locale;
  const email = fstr(ctx.form, "email", 120).toLowerCase();
  const password = fstr(ctx.form, "password", 200);
  if (!EMAIL.test(email)) return teamView(ctx, { error: ta(l, "a.t.err_email"), email, status: 400 });
  if (password.length < 8) return teamView(ctx, { error: ta(l, "a.st.err_password"), email, status: 400 });
  if (ctx.db.query("SELECT id FROM users WHERE email = ?").get(email)) return teamView(ctx, { error: ta(l, "a.t.err_taken"), email, status: 400 });
  await createUser(ctx.db, { storeId: ctx.store.id, email, password, role: "owner", access: "staff" });
  recordPassword(ctx.store.slug, email, password, "staff, added by the owner");
  return redirect("/admin/team?ok=created");
});

export const teamDelete = owner((ctx) => {
  const id = Number(ctx.params.id);
  const u = ctx.db.query("SELECT id, access FROM users WHERE id = ? AND store_id = ? AND role = 'owner'").get(id, ctx.store.id) as any;
  if (!u) return adminNotFound(ctx);
  // Only staff logins can be removed here; the owner's own login is managed in Settings.
  if (u.access === "staff") ctx.db.query("DELETE FROM users WHERE id = ?").run(id);
  return redirect("/admin/team?ok=deleted");
});

export const teamPerms = owner((ctx) => {
  const id = Number(ctx.params.id);
  const u = ctx.db.query("SELECT id FROM users WHERE id = ? AND store_id = ? AND access = 'staff'").get(id, ctx.store.id) as any;
  if (!u) return adminNotFound(ctx);
  const perms = (ctx.form?.getAll("perm") ?? []).map(String).filter((p) => p === "orders" || p === "sell");
  ctx.db.query("UPDATE users SET perms = ? WHERE id = ?").run([...new Set(perms)].join(","), id);
  return redirect("/admin/team?ok=saved");
});
