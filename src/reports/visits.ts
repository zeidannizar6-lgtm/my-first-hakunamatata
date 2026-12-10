// Visitor counts without cookies: for each shop and day we keep totals (visits, page views,
// where visits came from, phone/tablet/computer, product views). Nothing about a person is stored.
// Counts wait in memory and are written at most every few seconds, so pages stay fast.
import type { Database } from "bun:sqlite";
import { eachDay, localToday, type Range } from "./range";

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|whatsapp|curl|wget|python|httpclient|axios|node-fetch|go-http|java\/|okhttp|headless|lighthouse|pingdom|uptime|monitor|scan/i;

export type VisitInfo = { entry: boolean; source: string; device: "phone" | "tablet" | "computer" };

const PARAM_SOURCES: [RegExp, string][] = [
  [/^(ig|insta|instagram)$/i, "instagram"], [/^(fb|facebook|meta)$/i, "facebook"], [/^(wa|whatsapp)$/i, "whatsapp"],
  [/^(tt|tiktok)$/i, "tiktok"], [/^(snap|snapchat)$/i, "snapchat"], [/^google$/i, "google"],
];
const REFERER_SOURCES: [RegExp, string][] = [
  [/(^|\.)instagram\.com$/, "instagram"], [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, "facebook"], [/(^|\.)(whatsapp\.com|wa\.me)$/, "whatsapp"],
  [/(^|\.)tiktok\.com$/, "tiktok"], [/(^|\.)snapchat\.com$/, "snapchat"], [/(^|\.)google\.[a-z.]+$/, "google"],
];
const APP_SOURCES: [RegExp, string][] = [[/Instagram/, "instagram"], [/FBAN|FBAV|FB_IAB/, "facebook"], [/musical_ly|TikTok|BytedanceWebview/i, "tiktok"], [/Snapchat/, "snapchat"]];

const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");

/** Who is asking for the page, or null for robots, link previews and prefetches. */
export function classifyVisit(req: Request): VisitInfo | null {
  const ua = req.headers.get("user-agent") ?? "";
  if (!ua || BOT.test(ua)) return null;
  if (/prefetch|prerender/i.test(req.headers.get("sec-purpose") ?? req.headers.get("purpose") ?? "")) return null;
  const url = new URL(req.url);
  let ref: URL | null = null;
  try { ref = req.headers.get("referer") ? new URL(req.headers.get("referer")!) : null; } catch { ref = null; }
  const entry = !ref || bare(ref.hostname) !== bare(url.hostname);
  const param = url.searchParams.get("from") ?? url.searchParams.get("utm_source") ?? url.searchParams.get("src");
  let source = "direct";
  if (param) source = PARAM_SOURCES.find(([re]) => re.test(param.trim()))?.[1] ?? "other";
  else if (ref && entry) source = REFERER_SOURCES.find(([re]) => re.test(bare(ref!.hostname)))?.[1] ?? "other";
  else source = APP_SOURCES.find(([re]) => re.test(ua))?.[1] ?? "direct";
  const device = /iPad|Tablet|PlayBook|Silk|Kindle/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) ? "tablet"
    : /Mobi|iPhone|iPod|Android|Windows Phone/i.test(ua) ? "phone" : "computer";
  return { entry, source, device };
}

/** The kind of shop page, or null for pages we don't count. */
export function pageKind(path: string): string | null {
  if (path === "/") return "home";
  if (/^\/store\/\d+$/.test(path)) return "product";
  return ({ "/store": "store", "/sales": "sales", "/about": "about", "/contact": "contact", "/cart": "cart", "/checkout": "checkout" } as Record<string, string>)[path] ?? null;
}

type Buffer = { counts: Map<string, number>; last: number };
const buffers = new WeakMap<Database, Buffer>();
const SEP = "\u0001";

export function recordVisit(db: Database, storeId: number, kind: string, info: VisitInfo, productId?: number): void {
  let b = buffers.get(db);
  if (!b) buffers.set(db, (b = { counts: new Map(), last: 0 }));
  const day = localToday();
  const add = (k: string, key: string) => { const id = [storeId, day, k, key].join(SEP); b!.counts.set(id, (b!.counts.get(id) ?? 0) + 1); };
  add("views", kind);
  if (info.entry) { add("visits", "all"); add("source", info.source); add("device", info.device); }
  if (kind === "product" && productId) add("product", String(productId));
  if (b.counts.size > 2000 || Date.now() - b.last > 5000) flushVisits(db);
}

/** Forgets waiting counts of a store that is being deleted. */
export function dropBufferedVisits(db: Database, storeId: number): void {
  const b = buffers.get(db);
  if (!b) return;
  const prefix = `${storeId}${SEP}`;
  for (const k of [...b.counts.keys()]) if (k.startsWith(prefix)) b.counts.delete(k);
}

/** Writes waiting counts. Never throws: a failed write loses a few counts, never a page. */
export function flushVisits(db: Database): void {
  const b = buffers.get(db);
  if (!b) return;
  b.last = Date.now();
  if (!b.counts.size) return;
  const rows = [...b.counts];
  b.counts.clear();
  try {
    const q = db.query("INSERT INTO visit_stats (store_id, day, kind, key, demo, n) VALUES (?, ?, ?, ?, 0, ?) ON CONFLICT (store_id, day, kind, key, demo) DO UPDATE SET n = n + excluded.n");
    const live = new Set((db.query("SELECT id FROM stores").all() as any[]).map((r) => r.id as number));
    db.transaction(() => { for (const [id, n] of rows) { const [s, d, k, key] = id.split(SEP); if (live.has(Number(s))) q.run(Number(s), d, k, key, n); } })();
  } catch (e) {
    console.error("Visitor counts were not saved:", (e as Error).message);
  }
}

/** Flush now and then, and on shutdown (server only). */
export function startVisitFlusher(db: Database): void {
  const t = setInterval(() => flushVisits(db), 5000);
  (t as any).unref?.();
  for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => { flushVisits(db); process.exit(0); });
}

const sum = (db: Database, storeId: number, r: Range, kind: string, key?: string) =>
  (db.query(`SELECT COALESCE(SUM(n),0) n FROM visit_stats WHERE store_id = ? AND day BETWEEN ? AND ? AND kind = ?${key ? " AND key = ?" : ""}`)
    .get(...([storeId, r.from, r.to, kind, ...(key ? [key] : [])] as any[])) as any).n as number;

export function visitTotals(db: Database, storeId: number, r: Range): { visits: number; views: number; productViews: number; checkoutViews: number } {
  return { visits: sum(db, storeId, r, "visits"), views: sum(db, storeId, r, "views"), productViews: sum(db, storeId, r, "views", "product"), checkoutViews: sum(db, storeId, r, "views", "checkout") };
}

export function visitBreakdown(db: Database, storeId: number, r: Range) {
  const list = (kind: string) => db.query(`SELECT key, SUM(n) n FROM visit_stats WHERE store_id = ? AND day BETWEEN ? AND ? AND kind = ? GROUP BY key ORDER BY n DESC, key`)
    .all(storeId, r.from, r.to, kind) as { key: string; n: number }[];
  const perDay = new Map((db.query(`SELECT day, SUM(n) n FROM visit_stats WHERE store_id = ? AND day BETWEEN ? AND ? AND kind = 'visits' GROUP BY day`).all(storeId, r.from, r.to) as any[]).map((x) => [x.day, x.n]));
  return { sources: list("source"), devices: list("device"), products: list("product"), byDay: eachDay(r).map((day) => ({ day, visits: perDay.get(day) ?? 0 })) };
}
