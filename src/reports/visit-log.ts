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

const visitorId = (storeId: number, ip: string, ua: string) => createHash("sha1").update(`${storeId}|${ip}|${ua}`).digest("hex").slice(0, 6);
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : typeof v === "number" && isFinite(v) ? String(Math.round(v)).slice(0, n) : "");
const int = (v: unknown, max: number) => (typeof v === "number" && isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : null);

/**
 * Details the visitor's browser sends after the page opens (screen, time zone, connection…) and when they leave
 * (time on the page, how far they scrolled, what they clicked). They are added to that visitor's latest line for the page.
 */
export function applyBeacon(db: Database, storeId: number, req: Request, body: Record<string, unknown>): void {
  try {
    const ua = (req.headers.get("user-agent") ?? "").slice(0, 400);
    const visitor = visitorId(storeId, clientIp(req), ua);
    const path = clip(body.p, 200);
    const row = db.query("SELECT id, actions FROM visit_log WHERE store_id = ? AND visitor = ? AND path = ? AND at > ? ORDER BY id DESC LIMIT 1")
      .get(storeId, visitor, path, new Date(Date.now() - 6 * 3_600_000).toISOString()) as { id: number; actions: string } | null;
    if (!row) return;
    if (body.t === "load") {
      db.query("UPDATE visit_log SET screen = ?, viewport = ?, tz = ?, langs = ?, net = ?, touch = ?, dark = ? WHERE id = ?").run(
        clip(body.screen, 30), clip(body.vp, 30), clip(body.tz, 50), clip(body.langs, 80), clip(body.net, 30),
        body.touch === true ? 1 : body.touch === false ? 0 : null, body.dark === true ? 1 : body.dark === false ? 0 : null, row.id);
    } else if (body.t === "exit") {
      db.query("UPDATE visit_log SET dur = MAX(COALESCE(dur, 0), ?), scroll = MAX(COALESCE(scroll, 0), ?) WHERE id = ?").run(int(body.dur, 86_400_000) ?? 0, int(body.scroll, 100) ?? 0, row.id);
    } else if (body.t === "act") {
      const a = clip(body.a, 60).replace(/[|\n]/g, " ").trim();
      const list = row.actions ? row.actions.split("|") : [];
      if (a && list.length < 20) db.query("UPDATE visit_log SET actions = ? WHERE id = ?").run([...list, a].join("|"), row.id);
    }
  } catch (e) {
    console.error("Visit details not saved:", (e as Error).message);
  }
}

/** Adds one line to the log. Never throws: a failed write loses a line, never a page. */
export function logVisit(db: Database, storeId: number, req: Request, info: VisitInfo, path: string, productId?: number): void {
  try {
    const ua = (req.headers.get("user-agent") ?? "").slice(0, 400);
    const ip = clientIp(req);
    const country = (req.headers.get("cf-ipcountry") ?? "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2) || countryOf(ip);
    let referrer = "", referrerFull = "";
    try { const r = new URL(req.headers.get("referer") ?? ""); if (info.entry) { referrer = (r.hostname + r.pathname).slice(0, 200); referrerFull = r.href.slice(0, 500); } } catch { referrer = ""; }
    const lang = (req.headers.get("accept-language") ?? "").split(",")[0].trim().slice(0, 20);
    const visitor = visitorId(storeId, ip, ua);
    db.query(`INSERT INTO visit_log (store_id, at, ip, country, visitor, path, product_id, entry, source, referrer, referrer_full, device, browser, os, lang, ua)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(storeId, new Date().toISOString(), ip, country, visitor, path.slice(0, 200), productId ?? null, info.entry ? 1 : 0, info.source, referrer, referrerFull, info.device, browserOf(ua), osOf(ua), lang, ua);
    if (Date.now() - lastPrune > 3_600_000) {
      lastPrune = Date.now();
      db.query("DELETE FROM visit_log WHERE at < ?").run(new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString());
    }
  } catch (e) {
    console.error("Visit not logged:", (e as Error).message);
  }
}

export type LogLine = { id: number; at: string; ip: string; country: string; visitor: string; path: string; productId: number | null; entry: boolean;
  source: string; referrer: string; referrerFull: string; device: string; browser: string; os: string; lang: string; ua: string;
  screen: string; viewport: string; tz: string; langs: string; net: string; touch: boolean | null; dark: boolean | null; dur: number | null; scroll: number | null; actions: string[] };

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
    source: r.source, referrer: r.referrer, referrerFull: r.referrer_full ?? "", device: r.device, browser: r.browser, os: r.os, lang: r.lang, ua: r.ua,
    screen: r.screen ?? "", viewport: r.viewport ?? "", tz: r.tz ?? "", langs: r.langs ?? "", net: r.net ?? "", touch: r.touch == null ? null : !!r.touch,
    dark: r.dark == null ? null : !!r.dark, dur: r.dur ?? null, scroll: r.scroll ?? null, actions: r.actions ? String(r.actions).split("|") : [] }));
}

export type LogTotals = { views: number; visitors: number; ips: number; visits: number; countries: [string, number][]; avgDur: number | null;
  sources: [string, number][]; devices: [string, number][]; topPages: [string, number][]; withActions: number };

/** Totals for the same filter. A "visit" is one visitor's pages with less than 30 minutes between them. */
export function visitLogTotals(db: Database, storeId: number, f: LogFilter = {}): LogTotals {
  const lines = visitLog(db, storeId, { ...f, limit: 200_000, offset: 0 });
  const count = (xs: string[]) => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const byVisitor = new Map<string, number[]>();
  for (const x of lines) byVisitor.set(x.visitor, [...(byVisitor.get(x.visitor) ?? []), Date.parse(x.at)]);
  let visits = 0;
  for (const times of byVisitor.values()) { times.sort((a, b) => a - b); visits += 1 + times.filter((t, i) => i > 0 && t - times[i - 1] > 30 * 60_000).length; }
  const durs = lines.map((x) => x.dur).filter((d): d is number => d != null && d > 0);
  const firstOfVisitor = [...new Map(lines.map((x) => [x.visitor, x] as const)).values()];
  return { views: lines.length, visitors: byVisitor.size, ips: new Set(lines.map((x) => x.ip)).size, visits,
    countries: count(firstOfVisitor.map((x) => x.country || "?")), avgDur: durs.length ? durs.reduce((a, b) => a + b, 0) / durs.length : null,
    sources: count(lines.filter((x) => x.entry).map((x) => x.source)), devices: count(firstOfVisitor.map((x) => x.device)),
    topPages: count(lines.map((x) => x.path.split("?")[0])).slice(0, 8), withActions: lines.filter((x) => x.actions.length).length };
}

/** One visitor's profile: first and last time seen, how many visits and pages. */
export function visitorProfile(db: Database, storeId: number, visitor: string) {
  const lines = visitLog(db, storeId, { visitor, limit: 100_000 });
  if (!lines.length) return null;
  const t = visitLogTotals(db, storeId, { visitor });
  const dur = lines.reduce((a, x) => a + (x.dur ?? 0), 0);
  return { first: lines[lines.length - 1], last: lines[0], pages: lines.length, visits: t.visits, totalDur: dur, ips: [...new Set(lines.map((x) => x.ip))] };
}
