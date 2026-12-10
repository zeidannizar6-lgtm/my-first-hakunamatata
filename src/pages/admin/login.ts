import { assetVersion } from "../../render/assets";
import { html, render } from "../../render/html";
import { ta } from "../../i18n/admin";
import { dir } from "../../i18n/index";
import { verifyPassword } from "../../auth/password";
import { createSession, destroySession, sessionCookie, clearSessionCookie } from "../../auth/session";
import { loginAllowed, recordLoginFailure } from "../../auth/ratelimit";
import { readForm, redirect, str, type Ctx } from "../context";
import { owner } from "./shared";

const DUMMY_HASH = Bun.password.hashSync("not-a-real-password", { algorithm: "argon2id" });

function loginPage(ctx: Ctx, error: string | null, email = "", status = 200): Response {
  const l = ctx.locale;
  const doc = html`<!doctype html><html lang="${l}" dir="${dir(l)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${ta(l, "a.login.title")} | ${ctx.store.name}</title><link rel="stylesheet" href="/assets/admin.css?v=${assetVersion()}"></head>
<body class="a-login-body"><main class="a-login">
<p class="a-login-store">${ctx.store.name}</p>
<h1>${ta(l, "a.login.title")}</h1>
${error ? html`<p class="a-error" role="alert">${error}</p>` : ""}
<form method="post" action="/admin/login" class="a-form">
  <label class="a-field"><span>${ta(l, "a.login.email")}</span><input name="email" type="email" required autocomplete="username" value="${email}" dir="ltr"></label>
  <label class="a-field"><span>${ta(l, "a.login.password")}</span><input name="password" type="password" required autocomplete="current-password" dir="ltr"></label>
  <button class="a-btn" type="submit">${ta(l, "a.login.submit")}</button>
</form></main></body></html>`;
  return new Response(render(doc), { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

export function adminLoginPage(ctx: Ctx): Response {
  return loginPage(ctx, null);
}

export async function adminLoginSubmit(ctx: Ctx): Promise<Response> {
  const form = await readForm(ctx.req);
  const email = form ? str(form, "email", 200).toLowerCase() : "";
  const password = form ? str(form, "password", 200) : "";
  const ip = ctx.req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const key = `${ip}|${email}`;
  if (!loginAllowed(key)) return loginPage(ctx, ta(ctx.locale, "a.login.locked"), email, 429);
  const user = ctx.db.query("SELECT id, password_hash FROM users WHERE email = ? AND role = 'owner' AND store_id = ?").get(email, ctx.store.id) as any;
  // Verify against a dummy hash for unknown emails so response time doesn't reveal which emails exist.
  const ok = (await verifyPassword(password, user?.password_hash ?? DUMMY_HASH)) && !!user;
  if (!ok) {
    recordLoginFailure(key);
    return loginPage(ctx, ta(ctx.locale, "a.login.bad"), email, 401);
  }
  const s = createSession(ctx.db, user.id);
  return redirect("/admin", 303, { "set-cookie": sessionCookie(s.id) });
}

export const adminLogout = owner((ctx) => {
  destroySession(ctx.db, ctx.session.id);
  return redirect("/admin/login", 303, { "set-cookie": clearSessionCookie() });
});
