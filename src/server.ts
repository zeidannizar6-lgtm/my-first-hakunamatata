import { sitePage } from "./pages/public/site-page";
import { sitePagesList, sitePageCreate, sitePageEdit, sitePageSave, sitePageDelete } from "./pages/admin/site-pages";
import { getSession } from "./auth/session";
import { syncAllStoreFolders, ensureStoreFiles } from "./stores/folder";
import { previewPage } from "./pages/admin/preview";
import { isOpen } from "./stores/billing";
import { stockHistoryPage } from "./pages/admin/stock-history";
import { reportsPage, ordersCsv, productsCsv, customersCsv, customersPage } from "./pages/admin/reports";
import { pausedPage, panelPausedPage } from "./render/layout";
import { classifyVisit, pageKind, recordVisit, startVisitFlusher } from "./reports/visits";
import { logVisit, applyBeacon } from "./reports/visit-log";
import type { Database } from "bun:sqlite";
import nodePath, { dirname, join, resolve } from "node:path";
import { mkdirSync } from "node:fs";
import { openDb } from "./db/index";
import { resolveStore, normalizeHost, getStoreById } from "./stores/resolve";
import { handoffs } from "./pages/operator/shared";
import { pickLocale } from "./i18n/index";
import { Router } from "./router";
import type { Ctx } from "./pages/context";
import { uploadDir } from "./catalog/images";
import { notFound } from "./pages/public/common";
import { homePage } from "./pages/public/home";
import { aboutPage } from "./pages/public/about";
import { storePage, productPage, restockRequest, reviewPost, salesPage } from "./pages/public/store";
import { giftList, giftCreate, giftSettings, giftShelfAdd, giftShelfChange, giftDetail, giftSave, giftStatus, giftAdjust } from "./pages/admin/giftcards";
import { paymentsPage, paymentsSave, creditsPage, creditPerson, creditAdjust } from "./pages/admin/payments";
import { collectionsList, collectionCreate, collectionEdit, collectionSave, collectionDelete, shopSectionsSave, reviewsList, reviewDo } from "./pages/admin/shop-sections";
import { demoBankPage, demoBankAnswer } from "./pages/public/pay-demo";
import { recentSales } from "./pages/public/recent";
import { creditsPage as myCreditsPage, creditsLookup } from "./pages/public/credits";
import { giftCardsPage, giftCardsBuy, giftBalance, giftView, giftBankPage, giftBankAnswer } from "./pages/public/giftcards";
import { returnsPage } from "./pages/public/returns";
import { collectionPage, collectionSignup } from "./pages/public/collections";
import { contactPage, contactSubmit } from "./pages/public/contact";
import { adminLoginPage, adminLoginSubmit, adminLogout } from "./pages/admin/login";
import { dashboardPage, pulse } from "./pages/admin/dashboard";
import {
  productsList, productDuplicate, productPin, stockPage, stockSubmit, productNew, productCreate, productEdit, productUpdate, productDelete, productImagesUpload, productImagesOrder,
  productImageDelete, productImageColor, categoriesPage, categoryCreate, categoryUpdate, categoryDelete,
} from "./pages/admin/products";
import { ordersList, orderDetail, orderStatusUpdate, reservationFinish } from "./pages/admin/orders";
import { salesAdmin, salesSubmit, pagesAdmin, pagesSubmit, messagesAdmin } from "./pages/admin/content";
import { settingsAdmin, settingsSubmit, alertsSubmit, alertsTest } from "./pages/admin/settings";
import { aiAdmin, aiSubmit } from "./pages/admin/ai";
import { designPage, designSubmit, designFontAdd, designFontDelete, designPreview } from "./pages/admin/design";
import { draftFor } from "./render/drafts";
import { applyPreviewLogins, hasPass, isLocked, loginPageUrl, passCookie, passStoreId, peekHandover, previewHost, useHandover } from "./stores/preview-lock";
import { codesPage, codeCreate, codeDelete } from "./pages/admin/codes";
import { robotsTxt, sitemapXml, faviconSvg, faviconIco } from "./pages/public/seo";
import { teamPage, teamCreate, teamDelete, teamPerms } from "./pages/admin/team";
import { sellPage, sellSubmit } from "./pages/admin/sell";
import { mcpEndpoint, mcpGet } from "./mcp/endpoint";
import { operatorRouter, isOperatorHost, impersonateEnter } from "./pages/operator/operator";
import { cartPage, cartPreview, checkoutPage, checkoutSubmit, confirmationPage } from "./pages/public/checkout";

const PUBLIC_DIR = join(import.meta.dir, "..", "public");

/** True when `rel` resolves to a file inside `dir`. Works with / and \ and drive letters (Windows). */
export function isInsideDir(dir: string, rel: string, p: typeof nodePath = nodePath): boolean {
  const full = p.resolve(dir, rel);
  const inside = p.relative(p.resolve(dir), full);
  return !!inside && !inside.startsWith("..") && !p.isAbsolute(inside);
}

export async function serveStatic(dir: string, rel: string, maxAge = 3600, req?: Request): Promise<Response> {
  let decoded: string;
  try { decoded = decodeURIComponent(rel); } catch { return new Response("Not found", { status: 404 }); }
  if (!isInsideDir(dir, decoded)) return new Response("Not found", { status: 404 });
  const full = resolve(dir, decoded);
  const file = Bun.file(full);
  if (!(await file.exists())) return new Response("Not found", { status: 404 });
  const headers: Record<string, string> = { "cache-control": maxAge ? `public, max-age=${maxAge}` : "no-cache", "accept-ranges": "bytes" };
  // Phones (iPhones especially) fetch videos in parts and won't play them otherwise.
  const range = req?.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && (range[1] || range[2])) {
    const size = file.size;
    let start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    let end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    return new Response(file.slice(start, end + 1), { status: 206, headers: { ...headers, "content-type": file.type, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) } });
  }
  return new Response(file, { headers });
}

export function storeRouter(): Router {
  return new Router()
    .get("/robots.txt", robotsTxt)
    .get("/sitemap.xml", sitemapXml)
    .get("/favicon.svg", faviconSvg)
    .get("/favicon.ico", faviconIco)
    .get("/", homePage)
    .get("/about", aboutPage)
    .get("/store", storePage)
    .get("/store/:id", productPage)
    .post("/store/:id/notify", restockRequest)
    .post("/store/:id/review", reviewPost)
    .get("/collections/:slug", collectionPage)
    .post("/collections/:slug/notify", collectionSignup)
    .get("/sales", salesPage)
    .get("/contact", contactPage)
    .get("/returns", returnsPage)
    .get("/credits", myCreditsPage)
    .post("/credits", creditsLookup)
    .post("/__v", async (ctx: Ctx) => {
      try {
        const text = (await ctx.req.text()).slice(0, 2000);
        const body = JSON.parse(text);
        if (body && typeof body === "object" && !/(?:^|;\s*)sid=/.test(ctx.req.headers.get("cookie") ?? "")) applyBeacon(ctx.db, ctx.store.id, ctx.req, body);
      } catch { /* a bad beacon is ignored */ }
      return new Response(null, { status: 204 });
    })
    .get("/gift-cards", giftCardsPage)
    .post("/gift-cards", giftCardsBuy)
    .post("/gift-cards/balance", giftBalance)
    .get("/gift/:token", giftView)
    .get("/pay/gift/:id", giftBankPage)
    .post("/pay/gift/:id", giftBankAnswer)
    .get("/recent.json", recentSales)
    .get("/pay/demo/:number", demoBankPage)
    .post("/pay/demo/:number", demoBankAnswer)
    .get("/p/:slug", sitePage)
    .post("/contact", contactSubmit)
    .get("/cart", cartPage)
    .post("/cart/preview", cartPreview)
    .get("/checkout", checkoutPage)
    .post("/checkout", checkoutSubmit)
    .get("/order/:number", confirmationPage)
    // owner control panel
    .get("/admin/login", adminLoginPage)
    .post("/admin/login", adminLoginSubmit)
    .post("/admin/logout", adminLogout)
    .get("/admin/impersonate", impersonateEnter as any)
    .get("/admin/enter", impersonateEnter as any)
    .get("/admin", dashboardPage)
    .get("/admin/products", productsList)
    .get("/admin/products/new", productNew)
    .post("/admin/products/new", productCreate)
    .get("/admin/products/:id/edit", productEdit)
    .post("/admin/products/:id/edit", productUpdate)
    .post("/admin/products/:id/delete", productDelete)
    .get("/admin/stock/history", stockHistoryPage)
    .get("/admin/preview", previewPage)
    .get("/admin/gift-cards", giftList)
    .post("/admin/gift-cards", giftCreate)
    .post("/admin/gift-cards/settings", giftSettings)
    .post("/admin/gift-cards/shelf", giftShelfAdd)
    .post("/admin/gift-cards/shelf/:id", giftShelfChange)
    .get("/admin/gift-cards/:id", giftDetail)
    .post("/admin/gift-cards/:id", giftSave)
    .post("/admin/gift-cards/:id/status", giftStatus)
    .post("/admin/gift-cards/:id/adjust", giftAdjust)
    .get("/admin/payments", paymentsPage)
    .post("/admin/payments", paymentsSave)
    .get("/admin/credits", creditsPage)
    .get("/admin/credits/:phone", creditPerson)
    .post("/admin/credits/:phone", creditAdjust)
    .get("/admin/collections", collectionsList)
    .post("/admin/collections", collectionCreate)
    .get("/admin/collections/:id", collectionEdit)
    .post("/admin/collections/:id", collectionSave)
    .post("/admin/collections/:id/delete", collectionDelete)
    .post("/admin/shop-sections", shopSectionsSave)
    .get("/admin/reviews", reviewsList)
    .post("/admin/reviews/:id", reviewDo)
    .get("/admin/site-pages", sitePagesList)
    .post("/admin/site-pages", sitePageCreate)
    .get("/admin/site-pages/:id", sitePageEdit)
    .post("/admin/site-pages/:id", sitePageSave)
    .post("/admin/site-pages/:id/delete", sitePageDelete)
    .post("/admin/products/:id/duplicate", productDuplicate)
    .post("/admin/products/:id/pin", productPin)
    .get("/admin/stock", stockPage)
    .post("/admin/stock", stockSubmit)
    .post("/admin/products/:id/images", productImagesUpload)
    .post("/admin/products/:id/images/order", productImagesOrder)
    .post("/admin/products/:id/images/:imageId/delete", productImageDelete)
    .post("/admin/products/:id/images/:imageId/color", productImageColor)
    .get("/admin/categories", categoriesPage)
    .post("/admin/categories", categoryCreate)
    .post("/admin/categories/:id", categoryUpdate)
    .post("/admin/categories/:id/delete", categoryDelete)
    .get("/admin/orders", ordersList)
    .get("/admin/orders/:id", orderDetail)
    .post("/admin/orders/:id/status", orderStatusUpdate)
    .post("/admin/orders/:id/reserve", reservationFinish)
    .get("/admin/sales", salesAdmin)
    .post("/admin/sales", salesSubmit)
    .get("/admin/pages", pagesAdmin)
    .post("/admin/pages", pagesSubmit)
    .get("/admin/messages", messagesAdmin)
    .get("/admin/settings", settingsAdmin)
    .post("/admin/settings", settingsSubmit)
    .post("/admin/settings/alerts", alertsSubmit)
    .post("/admin/settings/test-alert", alertsTest)
    .get("/admin/api/pulse", pulse)
    .get("/admin/reports", reportsPage)
    .get("/admin/reports/orders.csv", ordersCsv)
    .get("/admin/reports/products.csv", productsCsv)
    .get("/admin/reports/customers.csv", customersCsv)
    .get("/admin/customers", customersPage)
    .get("/admin/codes", codesPage)
    .post("/admin/codes", codeCreate)
    .post("/admin/codes/:id/delete", codeDelete)
    .get("/admin/design", designPage)
    .post("/admin/design", designSubmit)
    .post("/admin/design/preview", designPreview)
    .post("/admin/design/fonts", designFontAdd)
    .post("/admin/design/fonts/:id/delete", designFontDelete)
    .get("/admin/team", teamPage)
    .post("/admin/team", teamCreate)
    .post("/admin/team/:id/delete", teamDelete)
    .post("/admin/team/:id/perms", teamPerms)
    .get("/admin/sell", sellPage)
    .post("/admin/sell", sellSubmit)
    .get("/admin/ai", aiAdmin)
    .post("/admin/ai", aiSubmit)
    // AI connection (MCP)
    .post("/mcp", mcpEndpoint)
    .post("/mcp/:key", mcpEndpoint)
    .get("/mcp", mcpGet)
    .get("/mcp/:key", mcpGet);
}

/** Counts a shop page view. Signed-in owners and staff, robots and failures are skipped quietly. */
function countVisit(db: Database, ctx: Ctx, req: Request) {
  try {
    const kind = pageKind(ctx.url.pathname);
    if (!kind || /(?:^|;\s*)sid=/.test(req.headers.get("cookie") ?? "")) return;
    const info = classifyVisit(req);
    if (!info) return;
    const productId = kind === "product" ? Number(ctx.params.id) : undefined;
    recordVisit(db, ctx.store.id, kind, info, productId);
    logVisit(db, ctx.store.id, req, info, ctx.url.pathname + ctx.url.search, productId);
  } catch (e) {
    console.error("Visit not counted:", (e as Error).message);
  }
}

const SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
};
/** Shops may only be shown inside their own pages (the owner panel's phone preview). */
function storeFrameHeader(): string {
  return "frame-ancestors 'self'";
}

const BODY_LIMIT = 60 * 1024 * 1024;

export function createApp(db: Database) {
  const router = storeRouter();
  const opRouter = operatorRouter();

  return {
    async fetch(req: Request): Promise<Response> {
      const url = new URL(req.url);
      const host = req.headers.get("host") ?? url.host;
      // Uploads are limited to 60 MB, except a whole store uploaded on the operator's upload page.
      const len = Number(req.headers.get("content-length") ?? 0);
      // owners' design forms can carry several videos at once
      const ownerMedia = req.method === "POST" && /^\/admin\/(pages|design|site-pages\/\d+)$/.test(url.pathname);
      if (len > BODY_LIMIT && !(req.method === "POST" && url.pathname === "/stores/import" && isOperatorHost(host)) && !(ownerMedia && len <= 200 * 1024 * 1024)) {
        return new Response("This upload is too large.", { status: 413 });
      }

      if (url.pathname === "/healthz") return new Response("ok", { headers: { "cache-control": "no-store" } }); // the host's health check
      if (url.pathname.startsWith("/assets/")) return serveStatic(PUBLIC_DIR, url.pathname.slice(8), process.env.NODE_ENV === "development" ? 0 : 604800);

      // Caddy asks this before issuing an HTTPS certificate for a domain (on-demand TLS).
      if (url.pathname === "/_domain-check") {
        const d = normalizeHost(url.searchParams.get("domain") ?? "");
        const known = d && (isOperatorHost(d) || db.query("SELECT 1 FROM store_domains WHERE domain = ?").get(d));
        return new Response(known ? "ok" : "unknown", { status: known ? 200 : 404 });
      }

      if (isOperatorHost(host)) {
        const m = opRouter.match(req.method, url.pathname);
        const res = m ? await m.handler({ db, req, url, params: m.params } as any) : new Response("Not found", { status: 404 });
        for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!res.headers.has(k)) res.headers.set(k, v);
        if (!res.headers.has("x-frame-options")) res.headers.set("x-frame-options", "SAMEORIGIN");
        return res;
      }

      // the shared preview address: the visitor's login (preview pass, panel session or login link) picks the shop
      const shared = previewHost();
      let store = shared && normalizeHost(host) === shared ? null : resolveStore(db, host);
      if (shared && normalizeHost(host) === shared) {
        const t = url.searchParams.get("t");
        const s = getSession(db, req);
        const fromSession = s ? (s.user.role === "owner" ? s.user.storeId : s.impersonatedStoreId) ?? null : null;
        const id = url.pathname === "/enter-shop" ? peekHandover(t)
          : url.pathname === "/admin/enter" || url.pathname === "/admin/impersonate" ? (handoffs.get(t ?? "")?.storeId ?? null)
          : url.pathname.startsWith("/admin") || url.pathname.startsWith("/mcp") ? fromSession ?? passStoreId(req)
          : passStoreId(req) ?? fromSession;
        store = id ? getStoreById(db, id) : null;
        if (!store) {
          if (url.pathname === "/robots.txt") return new Response("User-agent: *\nDisallow: /\n", { headers: { "content-type": "text/plain" } });
          return new Response(null, { status: 302, headers: { location: loginPageUrl(host), "cache-control": "no-store", "x-robots-tag": "noindex" } });
        }
      }
      if (!store) {
        // the bare address (localhost on the laptop, or the main domain) opens the one login page
        const bare = host.toLowerCase().replace(/:\d+$/, "");
        if (bare === "localhost" || bare === "127.0.0.1" || bare === (process.env.MAIN_HOST ?? "").toLowerCase())
          return new Response(null, { status: 302, headers: { location: loginPageUrl(host) } });
        return new Response("Store not found", { status: 404 });
      }

      // a shop not sold yet is private: only visitors who logged in on the one login page (or its own team) see it
      if (url.pathname === "/enter-shop") {
        if (!useHandover(url.searchParams.get("t"), store.id)) return new Response("This link has expired. Log in again.", { status: 403 });
        return new Response(null, { status: 302, headers: { location: "/", "set-cookie": passCookie(store.id) } });
      }
      if (!url.pathname.startsWith("/admin") && !url.pathname.startsWith("/mcp") && isLocked(db, store.id) && process.env.PREVIEW_LOCK !== "off" && !hasPass(req, store.id)) {
        const s = getSession(db, req);
        const team = s && ((s.user.role === "owner" && s.user.storeId === store.id) || (s.user.role === "operator" && s.impersonatedStoreId === store.id));
        if (!team) {
          if (url.pathname === "/robots.txt") return new Response("User-agent: *\nDisallow: /\n", { headers: { "content-type": "text/plain" } });
          return new Response(null, { status: 302, headers: { location: loginPageUrl(host), "cache-control": "no-store", "x-robots-tag": "noindex" } });
        }
      }

      if (url.pathname.startsWith("/uploads/")) {
        const rel = url.pathname.slice(9);
        if (!rel.startsWith(`${store.id}/`)) return new Response("Not found", { status: 404 });
        return serveStatic(uploadDir(), rel, 31536000, req);
      }

      // Paused by the operator: everything stops for everyone but the operator: the shop, the owner's and
      // staff panels and the AI connection. (Only the panel's entry links still work, so the operator can get in.)
      if (store.status === "paused" && url.pathname !== "/robots.txt" && url.pathname !== "/admin/enter" && url.pathname !== "/admin/impersonate") {
        const s = getSession(db, req);
        const operator = !!s && s.user.role === "operator" && s.impersonatedStoreId === store.id;
        if (!operator) {
          const l = pickLocale(req, store.defaultLocale);
          if (url.pathname.startsWith("/mcp")) return Response.json({ error: "This shop is paused." }, { status: 403, headers: { "cache-control": "no-store" } });
          return url.pathname.startsWith("/admin") ? panelPausedPage(store, l) : pausedPage(store, l);
        }
        if (!url.pathname.startsWith("/admin")) store.closedPreview = true;
      }
      if (!isOpen(store) && !url.pathname.startsWith("/admin") && !url.pathname.startsWith("/mcp") && url.pathname !== "/robots.txt") {
        // plan ended: the shop's own team still sees it (to set it up or check it), with a note; shoppers get the back-soon page
        const s = getSession(db, req);
        const team = s && ((s.user.role === "owner" && s.user.storeId === store.id) || (s.user.role === "operator" && s.impersonatedStoreId === store.id));
        if (!team) return pausedPage(store, pickLocale(req, store.defaultLocale));
        store.closedPreview = true;
      }

      // ?pv=<code>: the owner's unsaved design, shown only in the panel's phone preview
      const draft = !url.pathname.startsWith("/admin") ? draftFor(store.id, url.searchParams.get("pv")) : null;
      if (draft) {
        store.theme = draft.theme;
        if (draft.name) store.name = draft.name;
        if (draft.settings) store.settings = { ...store.settings, ...draft.settings } as typeof store.settings;
        store.previewToken = url.searchParams.get("pv")!;
      }

      const proto = req.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
      const ctx: Ctx = {
        db, req, url, store, params: {},
        locale: pickLocale(req, store.defaultLocale),
        origin: `${proto}://${host}`,
      };

      const m = router.match(req.method, url.pathname);
      let res: Response;
      try {
        if (m) {
          ctx.params = m.params;
          res = await m.handler(ctx);
        } else {
          res = notFound(ctx);
        }
        if (req.method === "GET" && res.status === 200) countVisit(db, ctx, req);
      } catch (err) {
        console.error(err);
        res = new Response("Something went wrong. Please try again.", { status: 500 });
      }

      const lang = url.searchParams.get("lang");
      if (lang === "ar" || lang === "en") {
        // On HTTPS, SameSite=None lets the choice stick inside the panels' phone preview (a different domain).
        const secure = proto === "https";
        res.headers.append("set-cookie", `lang=${lang}; Path=/; Max-Age=31536000; ${secure ? "SameSite=None; Secure" : "SameSite=Lax"}`);
      }
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!res.headers.has(k)) res.headers.set(k, v);
      if (!res.headers.has("content-security-policy")) res.headers.set("content-security-policy", storeFrameHeader());
      return res;
    },
  };
}

if (import.meta.main) {
  if (process.env.NODE_ENV === "production" && (!process.env.APP_SECRET || process.env.APP_SECRET === "change-me")) {
    console.error("Set APP_SECRET in .env to a long random value before starting in production.");
    process.exit(1);
  }
  const dbPath = process.env.DB_PATH ?? join(import.meta.dir, "..", "data", "store.db");
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = openDb(dbPath);
  syncAllStoreFolders(db);
  void applyPreviewLogins(db).then((d) => d.length && console.log(`Private preview on: ${d.join(", ")}`));
  void ensureStoreFiles(db);
  setInterval(() => void ensureStoreFiles(db), 6 * 3600_000).unref?.();
  const app = createApp(db);
  startVisitFlusher(db);
  const port = Number(process.env.PORT ?? 3000);
  try {
    Bun.serve({ port, fetch: app.fetch, maxRequestBodySize: 2 * 1024 * 1024 * 1024 }); // the per-route limit is in createApp
  } catch (e: any) {
    if (String(e?.code ?? e?.message).includes("EADDRINUSE") || String(e).includes("in use")) {
      console.error(`\nPort ${port} is already used by another program (probably an older copy of this site).\nClose the other black window, or restart the computer, then run START-HERE.bat again.\n`);
      process.exit(1);
    }
    throw e;
  }
  console.log(`Storefront running on http://localhost:${port}`);
}
