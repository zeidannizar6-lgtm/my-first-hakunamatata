// The visitor log: one line for every shop page someone opens, so the owner can see each visit:
// when, from which IP address and country, on which device and browser, where they came from and what they looked at.
// Lines older than KEEP_DAYS are deleted automatically. Owners and staff signed in, and robots, are never logged.
import type { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { clientIp } from "../auth/client-ip";
import { countryOf } from "./geo";
import type { VisitInfo } from "./visits";

export const KEEP_DAYS = 90;

export function browserOf(ua: string): string {
  const v = (re: RegExp) => ua.match(re)?.[1]?.split(".")[0] ?? "";
  if (/Instagram/.test(ua)) return "Instagram app";
  if (/FBAN|FBAV|FB_IAB/.test(ua)) return "Facebook app";
  if (/musical_ly|TikTok|BytedanceWebview/i.test(ua)) return "TikTok app";
  if (/Snapchat/.test(ua)) return "Snapchat app";
  if (/WhatsApp/i.test(ua)) return "WhatsApp";
  if (/Edg\//.test(ua)) return `Edge ${v(/Edg\/([\d.]+)/)}`;
  if (/OPR\/|Opera/.test(ua)) return `Opera ${v(/OPR\/([\d.]+)/)}`.trim();
  if (/SamsungBrowser/.test(ua)) return `Samsung Internet ${v(/SamsungBrowser\/([\d.]+)/)}`;
  if (/Firefox\/|FxiOS/.test(ua)) return `Firefox ${v(/(?:Firefox|FxiOS)\/([\d.]+)/)}`;
  if (/CriOS/.test(ua)) return `Chrome ${v(/CriOS\/([\d.]+)/)}`;
  if (/Chrome\//.test(ua)) return `Chrome ${v(/Chrome\/([\d.]+)/)}`;
  if (/Safari\//.test(ua)) return `Safari ${v(/Version\/([\d.]+)/)}`.trim();
  return "Other";
}

export function osOf(ua: string): string {
  let m: RegExpMatchArray | null;
  if ((m = ua.match(/iPhone OS ([\d_]+)/))) return `iPhone · iOS ${m[1].split("_")[0]}`;
  if ((m = ua.match(/iPad.*OS ([\d_]+)/))) return `iPad · iPadOS ${m[1].split("_")[0]}`;
  if ((m = ua.match(/Android ([\d.]+)/))) {
    const model = ua.match(/Android [\d.]+;(?: [a-z]{2}[-_][a-z]{2};)? ([^;)]+?)(?: Build|\))/i)?.[1]?.trim();
    return `Android ${m[1].split(".")[0]}${model && model !== "K" ? ` · ${model}` : ""}`;
  }
  if (/Windows NT 10/.test(ua)) return "Windows 10/11";
  if (/Windows/.test(ua)) return "Windows";
  if ((m = ua.match(/Mac OS X ([\d_]+)/))) return `Mac · macOS ${m[1].replace(/_/g, ".").split(".").slice(0, 2).join(".")}`;
  if (/CrOS/.test(ua)) return "ChromeOS";
  if (/Linux/.test(ua)) return "Linux";
  return "Other";
}

let lastPrune = 0;

/** Adds one line to the log. Never throws: a failed write loses a line, never a page. */
export function logVisit(db: Database, storeId: number, req: Request, info: VisitInfo, path: string, productId?: number): void {
  try {
    const ua = (req.headers.get("user-agent") ?? "").slice(0, 400);
    const ip = clientIp(req);
    const country = (req.headers.get("cf-ipcountry") ?? "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2) || countryOf(ip);
    let referrer = "";
    try { const r = new URL(req.headers.get("referer") ?? ""); if (info.entry) referrer = (r.hostname + r.pathname).slice(0, 200); } catch { referrer = ""; }
    const lang = (req.headers.get("accept-language") ?? "").split(",")[0].trim().slice(0, 20);
    const visitor = createHash("sha1").update(`${storeId}|${ip}|${ua}`).digest("hex").slice(0, 6);
    db.query(`INSERT INTO visit_log (store_id, at, ip, country, visitor, path, product_id, entry, source, referrer, device, browser, os, lang, ua)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(storeId, new Date().toISOString(), ip, country, visitor, path.slice(0, 200), productId ?? null, info.entry ? 1 : 0, info.source, referrer, info.device, browserOf(ua), osOf(ua), lang, ua);
    if (Date.now() - lastPrune > 3_600_000) {
      lastPrune = Date.now();
      db.query("DELETE FROM visit_log WHERE at < ?").run(new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString());
    }
  } catch (e) {
    console.error("Visit not logged:", (e as Error).message);
  }
}

export type LogLine = { id: number; at: string; ip: string; country: string; visitor: string; path: string; productId: number | null; entry: boolean;
  source: string; referrer: string; device: string; browser: string; os: string; lang: string; ua: string };

export type LogFilter = { from?: string; to?: string; ip?: string; visitor?: string; limit?: number; offset?: number };

/** Lines newest first. from/to are shop days (YYYY-MM-DD, Palestine time). */
export function visitLog(db: Database, storeId: number, f: LogFilter = {}): LogLine[] {
  const where = ["store_id = ?"], args: (string | number)[] = [storeId];
  const utc = (day: string, end: boolean) => { const d = new Date(`${day}T${end ? "23:59:59.999" : "00:00:00"}+02:00`); return d.toISOString(); };
  if (f.from) { where.push("at >= ?"); args.push(utc(f.from, false)); }
  if (f.to) { where.push("at <= ?"); args.push(utc(f.to, true)); }
  if (f.ip) { where.push("ip = ?"); args.push(f.ip); }
  if (f.visitor) { where.push("visitor = ?"); args.push(f.visitor); }
  const rows = db.query(`SELECT * FROM visit_log WHERE ${where.join(" AND ")} ORDER BY at DESC, id DESC LIMIT ? OFFSET ?`)
    .all(...args, f.limit ?? 200, f.offset ?? 0) as any[];
  return rows.map((r) => ({ id: r.id, at: r.at, ip: r.ip, country: r.country, visitor: r.visitor, path: r.path, productId: r.product_id, entry: !!r.entry,
    source: r.source, referrer: r.referrer, device: r.device, browser: r.browser, os: r.os, lang: r.lang, ua: r.ua }));
}

/** Short totals for the same filter: page views, different visitors, different IPs. */
export function visitLogTotals(db: Database, storeId: number, f: LogFilter = {}): { views: number; visitors: number; ips: number } {
  const lines = visitLog(db, storeId, { ...f, limit: 100_000, offset: 0 });
  return { views: lines.length, visitors: new Set(lines.map((x) => x.visitor)).size, ips: new Set(lines.map((x) => x.ip)).size };
}
