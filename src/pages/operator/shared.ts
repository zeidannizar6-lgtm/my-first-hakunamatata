import { isLocked, previewHost } from "../../stores/preview-lock";
import { assetVersion } from "../../render/assets";
import type { Database } from "bun:sqlite";
import { html, raw, render, type SafeHtml } from "../../render/html";
import { checkCsrf } from "../../auth/csrf";
import { requireOperator } from "../../auth/guards";
import type { SessionInfo } from "../../auth/session";
import type { Store } from "../../types";

export type OpCtx = { db: Database; req: Request; url: URL; params: Record<string, string> };

export const DUMMY = Bun.password.hashSync("not-a-real-password", { algorithm: "argon2id" });
export const handoffs = new Map<string, { sessionId: string; storeId: number; expires: number; next?: string }>();

export function page(title: string, body: SafeHtml, status = 200, session?: SessionInfo | null): Response {
  const doc = html`<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${title} | Operator</title><link rel="stylesheet" href="/assets/admin.css?v=${assetVersion()}"><script src="/assets/admin.js?v=${assetVersion()}" defer></script></head><body>
<header class="a-top"><a class="a-brand" href="/"><strong>Storefront operator</strong><span>All stores</span></a>
${session ? html`<nav class="a-top-actions" aria-label="Operator">
  <a href="/">Stores</a><a href="/stores/new">New store</a><a href="/stores/import">Upload a store</a><a href="/hosting">Hosting</a>
  <form method="post" action="/logout"><input type="hidden" name="_csrf" value="${session.csrf}"><button class="a-linkbtn" type="submit">Log out</button></form></nav>` : ""}</header>
<main class="a-main a-center">${body}</main></body></html>`;
  return new Response(render(doc), { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
export const redirect = (to: string, headers: Record<string, string> = {}) => new Response(null, { status: 303, headers: { location: to, ...headers } });

/** The one login page for everyone: the operator, every shop owner and every staff member. */
export function loginForm(error: string | null, status = 200, email = "") {
  const doc = html`<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Log in · تسجيل الدخول</title><link rel="stylesheet" href="/assets/admin.css?v=${assetVersion()}"></head>
<body class="a-login-body"><main class="a-login a-login-one">
  <p class="a-login-store">Control panel · لوحة التحكم</p>
  <h1>Log in <span lang="ar" dir="rtl">تسجيل الدخول</span></h1>
  <p class="a-muted a-login-help">Enter your email or username and password, and you'll land in the right place: your panel or the shop.<br><span lang="ar" dir="rtl">أدخل بريدك أو اسم المستخدم وكلمة السر، وستصل إلى مكانك: لوحة التحكم أو المتجر.</span></p>
  ${error ? html`<p class="a-error" role="alert">${error}</p>` : ""}
  <form method="post" action="/login" class="a-form">
    <label class="a-field"><span>Email or username · البريد أو اسم المستخدم</span><input name="email" type="text" required autocomplete="username" autocapitalize="none" spellcheck="false" dir="ltr" value="${email}" ${email ? "" : raw("autofocus")}></label>
    <label class="a-field"><span>Password · كلمة السر</span><input name="password" type="password" required autocomplete="current-password" dir="ltr" ${email ? raw("autofocus") : ""}></label>
    <button class="a-btn" type="submit">Log in · دخول</button>
  </form>
</main></body></html>`;
  return new Response(render(doc), { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

export async function form(req: Request): Promise<FormData | null> {
  try { return await req.formData(); } catch { return null; }
}
export const f = (fd: FormData | null, k: string, max = 500) => { const v = fd?.get(k); return typeof v === "string" ? v.trim().slice(0, max) : ""; };

export type Guarded = (ctx: OpCtx, s: SessionInfo, fd: FormData | null) => Response | Promise<Response>;
export function op(h: Guarded) {
  return async (ctx: OpCtx) => {
    const s = requireOperator(ctx.db, ctx.req);
    if (s instanceof Response) return s;
    let fd: FormData | null = null;
    if (ctx.req.method === "POST") {
      fd = await form(ctx.req);
      if (!fd || !checkCsrf(s, fd)) return new Response("Invalid form. Refresh and try again.", { status: 403 });
    }
    return h(ctx, s, fd);
  };
}

export function storeDomains(db: Database, id: number): string[] {
  return (db.query("SELECT domain FROM store_domains WHERE store_id = ? ORDER BY rowid").all(id) as any[]).map((r) => r.domain);
}

export function storeUrl(db: Database, store: Store, path: string): string {
  const opHost = process.env.OPERATOR_HOST ?? "admin.localhost";
  if (opHost.endsWith(".localhost") || opHost.startsWith("admin.localhost")) {
    const envPort = process.env.PORT ?? "3000"; // same default as the server
    const port = opHost.includes(":") ? `:${opHost.split(":")[1]}` : envPort !== "80" ? `:${envPort}` : "";
    return `http://${store.slug}.localhost${port}${path}`;
  }
  // a shop that isn't sold yet lives on the shared preview address, when there is one
  const shared = previewHost();
  if (shared && isLocked(db, store.id)) return `https://${shared}${path}`;
  const d = storeDomains(db, store.id)[0];
  return d ? `https://${d}${path}` : shared ? `https://${shared}${path}` : `http://${store.slug}.localhost${path}`;
}

export function parseDomains(raw: string): string[] {
  return [...new Set(raw.split(/[\s,]+/).map((d) => d.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "")).filter(Boolean))];
}

