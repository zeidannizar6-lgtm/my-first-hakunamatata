import { listProducts } from "../../catalog/products";
import { onColor } from "../../render/theme";
import type { Ctx } from "../context";

export function robotsTxt(ctx: Ctx): Response {
  const body = `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /cart\nDisallow: /checkout\nDisallow: /order/\n\nSitemap: ${ctx.origin}/sitemap.xml\n`;
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

export function sitemapXml(ctx: Ctx): Response {
  const urls: string[] = ["/", "/store", "/sales", "/about", "/contact"];
  for (const p of listProducts(ctx.db, ctx.store.id, { visibleOnly: true })) urls.push(`/store/${p.id}`);
  for (const r of ctx.db.query("SELECT slug FROM site_pages WHERE store_id = ? AND visible = 1").all(ctx.store.id) as any[]) urls.push(`/p/${r.slug}`);
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls
    .map((u) => {
      const loc = esc(ctx.origin + u);
      return `<url><loc>${loc}</loc><xhtml:link rel="alternate" hreflang="ar" href="${loc}?lang=ar"/><xhtml:link rel="alternate" hreflang="en" href="${loc}?lang=en"/></url>`;
    })
    .join("\n")}\n</urlset>\n`;
  return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
}

/** Tab icon: the store's first letter on its main color (works for every store with no upload needed). */
export function faviconSvg(ctx: Ctx): Response {
  const { primary } = ctx.store.theme;
  const letter = esc((ctx.store.name.trim()[0] ?? "S").toUpperCase());
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${primary}"/><text x="32" y="43" font-family="Georgia, 'Times New Roman', serif" font-size="34" font-weight="700" text-anchor="middle" fill="${onColor(primary)}">${letter}</text></svg>`;
  return new Response(svg, { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=86400" } });
}

export function faviconIco(): Response {
  return new Response(null, { status: 301, headers: { location: "/favicon.svg" } });
}
