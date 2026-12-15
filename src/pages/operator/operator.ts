import { PLANS, initialPaidUntil, type Plan } from "../../stores/billing";
import { clientIp } from "../../auth/client-ip";
import { recordPassword, writeStoreInfo, writeStoreBackup } from "../../stores/folder";
import { assetVersion } from "../../render/assets";
import type { Database } from "bun:sqlite";
import { html, raw, render, type SafeHtml } from "../../render/html";
import { FONTS, AR_FONTS, sanitizeTheme } from "../../render/theme";
import { verifyPassword } from "../../auth/password";
import { createSession, destroySession, randomToken, sessionCookie, clearSessionCookie, type SessionInfo } from "../../auth/session";
import { checkCsrf } from "../../auth/csrf";
import { loginAllowed, recordLoginFailure } from "../../auth/ratelimit";
import { requireOperator } from "../../auth/guards";
import { hashPassword } from "../../auth/password";
import { getStoreById } from "../../stores/resolve";
import { findPreviewLogin, makeHandover, previewUsername, cleanUsername, validUsername, setPreviewLogin, clearPreviewLogin } from "../../stores/preview-lock";
import { createZone, DEFAULT_ZONES } from "../../orders/zones";
import { saveUpload, UploadError } from "../../catalog/images";
import { DEFAULT_SETTINGS, DEFAULT_THEME, type Store, type Theme } from "../../types";
import { Router } from "../../router";
import { page, redirect, form, f, op, storeDomains, storeUrl, parseDomains, loginForm, DUMMY, handoffs, type OpCtx } from "./shared";
import { registerManage, newStoreStart, presetTheme, applyCopy, storeList, storeTabs } from "./manage-pages";
import { HERO_LAYOUTS } from "../../render/hero-layouts";
import { NAV_GROUPS, hiddenHrefs } from "../admin/shared";
import { ta } from "../../i18n/admin";

/** What the owner (and staff) see in the shop's control panel: every menu group and item, ticked = shown. */
function panelAccess(st: Store | undefined, v: Record<string, string>): SafeHtml {
  const hidden = v.panelHidden !== undefined ? new Set(v.panelHidden.split(",").filter(Boolean)) : st ? hiddenHrefs(st) : new Set<string>();
  return html`<section class="a-card o-access" data-access><h2>Owner panel: what the owner can see</h2>
    <p class="a-muted">Untick anything the shop owner and staff shouldn't see. Hidden sections disappear from their menu and their pages are blocked. You always see everything when you open the panel (hidden ones are marked).</p>
    <input type="hidden" name="panelAccessForm" value="1">
    <div class="o-access-grid">${NAV_GROUPS.map(([g, items]) => html`<fieldset class="o-access-group">
      <legend><label><input type="checkbox" data-group ${items.every(([h]) => !hidden.has(h)) ? raw("checked") : ""}> <strong>${ta("en", g)}</strong></label></legend>
      ${items.map(([h, key]) => html`<label class="o-access-item"><input type="checkbox" name="panelShow" value="${h}" ${hidden.has(h) ? "" : raw("checked")}> ${ta("en", key)}</label>`)}
    </fieldset>`)}</div>
    <p class="o-access-btns"><button type="button" class="a-btn a-ghost" data-access-all="1">Show all</button> <button type="button" class="a-btn a-ghost" data-access-all="0">Hide all</button></p>
    <script>${raw(`(()=>{const r=document.querySelector('[data-access]');if(!r)return;const sync=()=>r.querySelectorAll('.o-access-group').forEach(g=>{const b=[...g.querySelectorAll('[name=panelShow]')],c=b.filter(x=>x.checked).length,h=g.querySelector('[data-group]');h.checked=c===b.length;h.indeterminate=c>0&&c<b.length});r.addEventListener('change',e=>{if(e.target.matches('[data-group]'))e.target.closest('fieldset').querySelectorAll('[name=panelShow]').forEach(x=>x.checked=e.target.checked);sync()});r.querySelectorAll('[data-access-all]').forEach(b=>b.addEventListener('click',()=>{r.querySelectorAll('[name=panelShow]').forEach(x=>x.checked=b.dataset.accessAll==='1');sync()}));sync()})()`)}</script>
  </section>`;
}

/** Operator panel: runs on OPERATOR_HOST, separate from every store. English only (it's for the platform owner). */
function storeForm(db: Database, s: SessionInfo, opts: { store?: Store; values?: Record<string, string>; error?: string; status?: number; from?: string | null }): Response {
  const st = opts.store;
  const v = opts.values ?? {};
  const theme: Theme = st?.theme ?? DEFAULT_THEME;
  const val = (k: string, fallback: string) => v[k] ?? fallback;
  const owner = st ? (db.query("SELECT email FROM users WHERE store_id = ? AND role = 'owner' AND access = 'full' ORDER BY id LIMIT 1").get(st.id) as any)?.email ?? "" : "";
  const sel = (name: string, options: [string, string][], current: string) =>
    html`<select name="${name}">${options.map(([value, label]) => html`<option value="${value}" ${value === current ? raw("selected") : ""}>${label}</option>`)}</select>`;
  const color = (k: keyof Theme, label: string) => html`<label class="a-field"><span>${label}</span><input type="color" name="${k}" value="${val(k, theme[k] as string)}"></label>`;
  const fontOpts = Object.entries(FONTS).map(([k, x]) => [k, x.label] as [string, string]);
  const arOpts = Object.entries(AR_FONTS).map(([k, x]) => [k, x.label] as [string, string]);
  const body = html`
  ${st ? storeTabs(st, "details") : html`<h1>New store</h1>`}
  ${opts.error ? html`<p class="a-error" role="alert">${opts.error}</p>` : ""}
  <form method="post" action="${st ? `/stores/${st.id}` : "/stores/new"}" enctype="multipart/form-data" class="a-form">
    <input type="hidden" name="_csrf" value="${s.csrf}">
    ${st ? "" : newStoreStart(db, v, opts.from ?? null)}
    <section class="a-card"><h2>Store</h2><div class="a-grid2">
      <label class="a-field"><span>Store name</span><input name="name" required value="${val("name", st?.name ?? "")}"></label>
      <label class="a-field"><span>Short id (letters, numbers, dashes)</span><input name="slug" required pattern="[a-z0-9\\-]+" value="${val("slug", st?.slug ?? "")}" ${st ? raw("readonly") : ""}><small>Preview at http://&lt;id&gt;.localhost while testing.</small></label>
      <label class="a-field"><span>Domains (one per line)</span><textarea name="domains" rows="3" dir="ltr">${val("domains", st ? storeDomains(db, st.id).join("\n") : "")}</textarea><small>Point each domain's DNS A record to this server first.</small></label>
      <label class="a-field"><span>Default language</span>${sel("defaultLocale", [["ar", "Arabic"], ["en", "English"]], val("defaultLocale", st?.defaultLocale ?? "en"))}</label>
    </div></section>
    <section class="a-card" data-look><h2>Look</h2>${st ? "" : html`<p class="a-muted o-look-note">Used for a blank store. A ready-made look or a copied store brings its own; you can change everything later in the store's Design page.</p>`}<div class="a-grid2">
      ${color("primary", "Main color (buttons, footer)")}${color("accent", "Accent (sale tags, highlights)")}
      ${color("bg", "Background")}${color("text", "Text")}
      <label class="a-field"><span>Heading font</span>${sel("fontHeading", fontOpts, val("fontHeading", theme.fontHeading))}</label>
      <label class="a-field"><span>Body font</span>${sel("fontBody", fontOpts, val("fontBody", theme.fontBody))}</label>
      <label class="a-field"><span>Arabic heading font</span>${sel("fontArHeading", arOpts, val("fontArHeading", theme.fontArHeading))}</label>
      <label class="a-field"><span>Arabic body font</span>${sel("fontArBody", arOpts, val("fontArBody", theme.fontArBody))}</label>
      <label class="a-field"><span>Corners</span>${sel("radius", [["sharp", "Sharp"], ["soft", "Soft"], ["round", "Round"]], val("radius", theme.radius))}</label>
      <label class="a-field"><span>Home banner style</span>${sel("heroStyle", HERO_LAYOUTS.map((h) => [h.id, h.en] as [string, string]), val("heroStyle", theme.heroStyle))}</label>
      <label class="a-field"><span>Logo (optional)</span>${theme.logoPath ? html`<img class="a-thumb" src="${st ? storeUrl(db, st, `/uploads/${theme.logoPath}-400.webp`) : ""}" alt="">` : ""}<input type="file" name="logo" accept="image/*"></label>
    </div></section>
    ${st ? "" : html`<section class="a-card"><h2>Plan</h2><label class="a-field"><span>How long the client has paid for</span><select name="plan">${PLANS.map((p) => html`<option value="${p.id}" ${(v.plan ?? "month") === p.id ? raw("selected") : ""}>${p.label}</option>`)}</select></label>
      <p class="a-muted">The shop closes by itself (shoppers see "back soon") the day after the plan ends. Renew it any time on the store's page.</p></section>`}
    <section class="a-card"><h2>Owner login</h2><div class="a-grid2">
      <label class="a-field"><span>Owner email</span><input name="ownerEmail" type="email" required value="${val("ownerEmail", owner)}" dir="ltr"></label>
      <label class="a-field"><span>${st ? "New password (leave empty to keep)" : "Password (at least 8 characters)"}</span><input name="ownerPassword" type="text" autocomplete="off" dir="ltr" ${st ? "" : raw("required")}></label>
    </div></section>
    <section class="a-card"><h2>Private preview (until the shop is sold)</h2>
      <p class="a-muted">When set, nobody can see the shop. On the one login page, this username and password open the shop as a customer. The owner and staff still reach their panel with their email. Clear the username to open the shop to everyone.</p>
      <div class="a-grid2">
        <label class="a-field"><span>Preview username</span><input name="previewUser" type="text" autocomplete="off" dir="ltr" placeholder="e.g. al-hafiri" value="${val("previewUser", st ? previewUsername(db, st.id) ?? "" : "")}"></label>
        <label class="a-field"><span>${st && previewUsername(db, st.id) ? "New preview password (leave empty to keep)" : "Preview password (at least 8 characters)"}</span><input name="previewPass" type="text" autocomplete="off" dir="ltr"></label>
      </div></section>
    ${panelAccess(st, v)}
    <div class="a-actions a-sticky"><button class="a-btn" type="submit">${st ? "Save store" : "Create store"}</button></div>
  </form>`;
  return page(st ? st.name : "New store", body, opts.status ?? 200, s);
}

async function saveStore(ctx: OpCtx, s: SessionInfo, fd: FormData | null, existing?: Store): Promise<Response> {
  const values: Record<string, string> = {};
  for (const k of ["name", "slug", "domains", "defaultLocale", "primary", "accent", "bg", "text", "fontHeading", "fontBody", "fontArHeading", "fontArBody", "radius", "heroStyle", "ownerEmail"]) values[k] = f(fd, k, 2000);
  values.plan = f(fd, "plan", 10);
  for (const k of ["start", "copyFrom", "p_design", "p_pages", "p_catalog", "p_zones", "p_codes"]) if (fd?.has(k)) values[k] = f(fd, k, 40);
  if (values.start === "copy") values.start = `copy:${values.copyFrom}`;
  if (fd?.has("panelAccessForm")) {
    const show = new Set(fd.getAll("panelShow").map(String));
    values.panelHidden = NAV_GROUPS.flatMap(([, items]) => items.map(([h]) => h)).filter((h) => !show.has(h)).join(",");
  }
  const fail = (error: string) => storeForm(ctx.db, s, { store: existing, values, error, status: 400 });
  const slug = existing?.slug ?? values.slug.toLowerCase();
  if (!values.name) return fail("Add a store name.");
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(slug) || ["admin", "www", "api"].includes(slug)) return fail("The short id must be 2-40 lowercase letters, numbers or dashes.");
  const domains = parseDomains(values.domains);
  for (const d of domains) {
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)) return fail(`"${d}" doesn't look like a domain.`);
    const taken = ctx.db.query("SELECT store_id FROM store_domains WHERE domain = ?").get(d.replace(/^www\./, "")) as any;
    if (taken && taken.store_id !== existing?.id) return fail(`The domain ${d} is already used by another store.`);
  }
  if (!existing && ctx.db.query("SELECT 1 FROM stores WHERE slug = ?").get(slug)) return fail(`The short id "${slug}" is already used.`);
  const email = values.ownerEmail.toLowerCase();
  const password = f(fd, "ownerPassword", 200);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail("Add a valid owner email.");
  if ((!existing && password.length < 8) || (password && password.length < 8)) return fail("The owner password must be at least 8 characters.");
  const pvUser = cleanUsername(f(fd, "previewUser", 60)), pvPass = f(fd, "previewPass", 200);
  const pvHad = existing ? previewUsername(ctx.db, existing.id) : null;
  if (pvUser) {
    if (!validUsername(pvUser)) return fail("The preview username can use letters, numbers, dots and dashes (3 or more), with no @.");
    if (!pvHad && pvPass.length < 8) return fail("Give the private preview a password of at least 8 characters.");
    if (pvPass && pvPass.length < 8) return fail("The preview password must be at least 8 characters.");
    const t = findPreviewLogin(ctx.db, pvUser);
    if (t && t.storeId !== existing?.id) return fail("Another shop already uses that preview username.");
  }
  const emailOwner = ctx.db.query("SELECT store_id FROM users WHERE email = ?").get(email) as any;
  if (emailOwner && emailOwner.store_id !== existing?.id) return fail("That owner email is already used by another account.");

  let theme = (!existing && presetTheme(fd)) || sanitizeTheme({ ...(existing?.theme ?? DEFAULT_THEME), ...values } as any);
  const logo = fd?.get("logo");
  const hash = password ? await hashPassword(password) : null;

  let copiedId: number | null = null;
  if (!existing) {
    const copied = applyCopy(ctx.db, fd, { slug, name: values.name, defaultLocale: values.defaultLocale === "en" ? "en" : "ar", ownerEmail: email, passwordHash: hash!, theme });
    if (typeof copied === "string") return fail(copied);
    if (copied != null) {
      copiedId = copied;
      theme = getStoreById(ctx.db, copied)!.theme;
    }
  }

  const id = ctx.db.transaction(() => {
    let id = existing?.id ?? copiedId ?? undefined;
    if (!id) {
      id = (ctx.db.query("INSERT INTO stores (slug, name, default_locale, theme_json, settings_json) VALUES (?, ?, ?, ?, ?) RETURNING id")
        .get(slug, values.name, values.defaultLocale === "en" ? "en" : "ar", JSON.stringify(theme), JSON.stringify(DEFAULT_SETTINGS)) as any).id as number;
      for (const z of DEFAULT_ZONES) createZone(ctx.db, id, z);
    } else {
      ctx.db.query("UPDATE stores SET name = ?, default_locale = ? WHERE id = ?").run(values.name, values.defaultLocale === "en" ? "en" : "ar", id);
    }
    if (values.panelHidden !== undefined) {
      const cur = JSON.parse((ctx.db.query("SELECT settings_json s FROM stores WHERE id = ?").get(id) as any)?.s || "{}");
      ctx.db.query("UPDATE stores SET settings_json = ? WHERE id = ?").run(JSON.stringify({ ...cur, panelHidden: values.panelHidden.split(",").filter(Boolean) }), id);
    }
    ctx.db.query("DELETE FROM store_domains WHERE store_id = ?").run(id);
    for (const d of new Set(domains.map((d) => d.replace(/^www\./, "")))) ctx.db.query("INSERT INTO store_domains (domain, store_id) VALUES (?, ?)").run(d, id);
    const ownerRow = ctx.db.query("SELECT id FROM users WHERE store_id = ? AND role = 'owner' AND access = 'full' ORDER BY id LIMIT 1").get(id) as any;
    if (ownerRow) {
      ctx.db.query("UPDATE users SET email = ? WHERE id = ?").run(email, ownerRow.id);
      if (hash) ctx.db.query("UPDATE users SET password_hash = ? WHERE id = ?").run(hash, ownerRow.id);
    } else if (hash) {
      ctx.db.query("INSERT INTO users (store_id, email, password_hash, role) VALUES (?, ?, ?, 'owner')").run(id, email, hash);
    }
    return id;
  })();

  if (logo instanceof File && logo.size > 0) {
    try {
      const { pathBase } = await saveUpload(id, logo);
      theme = { ...theme, logoPath: pathBase };
    } catch (e) {
      if (!(e instanceof UploadError)) throw e;
    }
  }
  ctx.db.query("UPDATE stores SET theme_json = ? WHERE id = ?").run(JSON.stringify(theme), id);
  const st2 = getStoreById(ctx.db, id)!;
  if (!existing) {
    const plan = (PLANS.some((p) => p.id === values.plan) ? values.plan : "month") as Plan;
    ctx.db.query("UPDATE stores SET plan = ?, paid_until = ? WHERE id = ?").run(plan, initialPaidUntil(plan), id);
  }
  if (password) recordPassword(st2.slug, email, password, existing ? "owner, changed by the operator" : "owner, set when the store was made");
  if (!pvUser) clearPreviewLogin(ctx.db, id);
  else if (pvPass) await setPreviewLogin(ctx.db, id, pvUser, pvPass);
  else if (pvHad && pvHad !== pvUser) ctx.db.query("UPDATE preview_logins SET username = ? WHERE store_id = ?").run(pvUser, id);
  writeStoreInfo(ctx.db, id);
  if (!existing) void writeStoreBackup(ctx.db, id);
  return redirect(`/?ok=${encodeURIComponent(existing ? `Saved ${values.name}.` : `Created ${values.name}. Open its panel to add products, or add its domain under Domains and copies.`)}`);
}

export function operatorRouter(): Router {
  const r = new Router();
  const wrap = (h: (c: OpCtx) => Response | Promise<Response>) => (c: any) => h(c);

  r.get("/login", wrap(() => loginForm(null)));
  r.post("/login", wrap(async (ctx) => {
    const fd = await form(ctx.req);
    const email = f(fd, "email", 200).toLowerCase(), password = f(fd, "password", 200);
    const key = `op|${clientIp(ctx.req)}|${email}`;
    if (!loginAllowed(key)) return loginForm("Too many attempts. Try again in 15 minutes.", 429);
    // one page for everyone: the operator stays here, owners and staff are handed over to their own shop's panel
    const wrongShop = "Email or password is incorrect · البريد أو كلمة السر غير صحيحة";
    // a shop's private-preview username (no @): the visitor goes to the shop as a customer
    if (!email.includes("@")) {
      const pl = findPreviewLogin(ctx.db, email);
      const good = (await verifyPassword(password, pl?.hash ?? DUMMY)) && !!pl;
      const st = good ? getStoreById(ctx.db, pl!.storeId) : null;
      if (!st) { recordLoginFailure(key); return loginForm(wrongShop, 401, email); }
      if (st.status === "paused") return loginForm(PAUSED_MSG, 403, email);
      const token = randomToken();
      makeHandover(st.id, token);
      return redirect(storeUrl(ctx.db, st, `/enter-shop?t=${token}`));
    }
    const u = ctx.db.query("SELECT id, password_hash, role, store_id FROM users WHERE email = ?").get(email) as { id: number; password_hash: string; role: string; store_id: number | null } | null;
    const ok = (await verifyPassword(password, u?.password_hash ?? DUMMY)) && !!u;
    const wrong = "Email or password is incorrect · البريد أو كلمة السر غير صحيحة";
    if (!ok || !u) { recordLoginFailure(key); return loginForm(wrong, 401, email); }
    if (u.role === "operator") {
      const s = createSession(ctx.db, u.id);
      return redirect("/", { "set-cookie": sessionCookie(s.id) });
    }
    const st = u.store_id ? getStoreById(ctx.db, u.store_id) : null;
    if (!st) { recordLoginFailure(key); return loginForm(wrong, 401, email); }
    if (st.status === "paused") return loginForm(PAUSED_MSG, 403, email);
    const sess = createSession(ctx.db, u.id);
    const token = randomToken();
    handoffs.set(token, { sessionId: sess.id, storeId: st.id, expires: Date.now() + 60_000, next: "/admin" });
    return redirect(storeUrl(ctx.db, st, `/admin/enter?t=${token}`));
  }));
  r.post("/logout", wrap(op((ctx, s) => { destroySession(ctx.db, s.id); return redirect("/login", { "set-cookie": clearSessionCookie() }); })));

  r.get("/", wrap(op((ctx, s) => storeList(ctx, s))));
  r.get("/stores/new", wrap(op((ctx, s) => storeForm(ctx.db, s, { from: ctx.url.searchParams.get("from") }))));
  r.post("/stores/new", wrap(op((ctx, s, fd) => saveStore(ctx, s, fd))));
  registerManage(r);
  r.get("/stores/:id", wrap(op((ctx, s) => {
    const st = getStoreById(ctx.db, Number(ctx.params.id));
    return st ? storeForm(ctx.db, s, { store: st }) : page("Not found", html`<p>Not found.</p>`, 404, s);
  })));
  r.post("/stores/:id", wrap(op((ctx, s, fd) => {
    const st = getStoreById(ctx.db, Number(ctx.params.id));
    return st ? saveStore(ctx, s, fd, st) : page("Not found", html`<p>Not found.</p>`, 404, s);
  })));
  r.post("/stores/:id/impersonate", wrap(op((ctx, s, fd) => {
    const st = getStoreById(ctx.db, Number(ctx.params.id));
    if (!st) return page("Not found", html`<p>Not found.</p>`, 404, s);
    const sess = createSession(ctx.db, s.user.id, { impersonatedStoreId: st.id });
    const token = randomToken();
    const next = f(fd, "next", 60);
    handoffs.set(token, { sessionId: sess.id, storeId: st.id, expires: Date.now() + 60_000, next: /^\/admin(\/[a-z-]+)*$/.test(next) ? next : "/admin" });
    return redirect(storeUrl(ctx.db, st, `/admin/impersonate?t=${token}`));
  })));
  return r;
}

/** Store-host side of impersonation: trades a one-time token for a session cookie on this store's domain. */
/** What the one login page says to a shop's owner, staff or preview visitor while the operator has paused it. */
const PAUSED_MSG = "This shop is paused. Please contact us to open it again. · هذا المتجر موقوف مؤقتاً. تواصل معنا لإعادة فتحه.";

export function impersonateEnter(ctx: { db: Database; url: URL; store: Store }): Response {
  const t = ctx.url.searchParams.get("t") ?? "";
  const h = handoffs.get(t);
  handoffs.delete(t);
  if (!h || h.expires < Date.now() || h.storeId !== ctx.store.id) return new Response("This link has expired. Open the panel again from the operator page.", { status: 403 });
  return redirect(h.next ?? "/admin", { "set-cookie": sessionCookie(h.sessionId) });
}

export function isOperatorHost(host: string): boolean {
  const h = host.toLowerCase().replace(/:\d+$/, "");
  return h === (process.env.OPERATOR_HOST ?? "admin.localhost").toLowerCase().replace(/:\d+$/, "");
}
