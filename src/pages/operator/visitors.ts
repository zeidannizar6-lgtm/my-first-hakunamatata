// Operator only: the visitor log of one shop. Every page someone opened, with everything the browser tells us:
// time, IP, country, device and system, browser, screen, time zone, languages, connection, where they came from,
// what they looked at, how long they stayed, how far they scrolled and what they clicked.
import type { Database } from "bun:sqlite";
import { html, raw, type SafeHtml } from "../../render/html";
import type { Store } from "../../types";
import { getProductsByIds, productName } from "../../catalog/products";
import { visitLog, visitLogTotals, visitorProfile, KEEP_DAYS, type LogFilter, type LogLine } from "../../reports/visit-log";
import { csvResponse } from "../../reports/csv";

export const PAGE = 200;
const day = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

export function filterOf(url: URL): LogFilter {
  const q = url.searchParams;
  return { from: day(q.get("from")), to: day(q.get("to")), ip: q.get("ip")?.trim().slice(0, 60) || undefined, visitor: q.get("visitor")?.replace(/[^0-9a-f]/g, "").slice(0, 6) || undefined };
}

const flag = (cc: string) => (/^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1a5 + c.charCodeAt(0))) : "");
export function countryName(cc: string): string {
  if (!/^[A-Z]{2}$/.test(cc)) return "Unknown";
  if (cc === "PS") return "Palestine";
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(cc) ?? cc; } catch { return cc; }
}
const TZ = "Asia/Hebron";
const dateOf = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: TZ });
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: TZ });
const SOURCES: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", whatsapp: "WhatsApp", tiktok: "TikTok", snapchat: "Snapchat", google: "Google", direct: "Typed the address / saved link", other: "Another website" };
const DEVICES: Record<string, string> = { phone: "Phone", tablet: "Tablet", computer: "Computer" };
export function duration(ms: number | null): string {
  if (ms == null) return "—";
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}
const PAGES: Record<string, string> = { "/": "Home page", "/store": "Store", "/sales": "Sales", "/about": "About us", "/contact": "Contact us", "/cart": "Cart", "/checkout": "Checkout" };

export function pageText(line: { productId: number | null; path: string }, names: Map<number, string>): string {
  if (line.productId) return names.get(line.productId) ?? `Product #${line.productId}`;
  const path = line.path.split("?")[0];
  return PAGES[path] ?? path;
}

export function productNames(db: Database, storeId: number, lines: LogLine[]): Map<number, string> {
  const ids = [...new Set(lines.map((x) => x.productId).filter((x): x is number => !!x))];
  return new Map(getProductsByIds(db, storeId, ids).map((p) => [p.id, productName(p, "en")]));
}

function bars(items: [string, number][], label: (k: string) => string, total: number): SafeHtml {
  if (!items.length) return html`<p class="a-muted">Nothing yet.</p>`;
  return html`<ul class="vl-bars">${items.slice(0, 8).map(([k, n]) => html`<li><span>${label(k)}</span><b>${n}</b><i style="${raw(`--w:${Math.max(3, Math.round((n / Math.max(1, total)) * 100))}%`)}"></i></li>`)}</ul>`;
}

export function visitorsBody(db: Database, st: Store, url: URL, base: string): SafeHtml {
  const f = filterOf(url);
  const page = Math.max(0, Number(url.searchParams.get("page")) || 0);
  const lines = visitLog(db, st.id, { ...f, limit: PAGE + 1, offset: page * PAGE });
  const t = visitLogTotals(db, st.id, f);
  const names = productNames(db, st.id, lines);
  const profile = f.visitor ? visitorProfile(db, st.id, f.visitor) : null;
  const link = (extra: Record<string, string>) => { const q = new URLSearchParams(url.searchParams); q.delete("page"); for (const [k, v] of Object.entries(extra)) q.set(k, v); return `${base}?${q}`; };
  const next = new URLSearchParams(url.searchParams); next.set("page", String(page + 1));
  const csv = new URLSearchParams(url.searchParams); csv.delete("page");
  let lastDate = "";
  return html`
  <p class="a-lead">Every page someone opened in this shop, with everything their browser tells us. Lines are kept for ${KEEP_DAYS} days. Owner and staff visits (while signed in) and robots aren't logged. Only you can see this page.</p>
  <form class="a-card sh-filters" method="get" action="${base}">
    <label class="a-field"><span>From</span><input type="date" name="from" value="${f.from ?? ""}"></label>
    <label class="a-field"><span>To</span><input type="date" name="to" value="${f.to ?? ""}"></label>
    <label class="a-field"><span>IP address</span><input name="ip" dir="ltr" value="${f.ip ?? ""}"></label>
    ${f.visitor ? html`<input type="hidden" name="visitor" value="${f.visitor}">` : ""}
    <button class="a-btn" type="submit">Show</button>
    ${f.from || f.to || f.ip || f.visitor ? html`<a class="a-btn a-ghost" href="${base}">Show all</a>` : ""}
    <a class="a-btn a-ghost" href="${base}.csv?${csv.toString()}">Download (Excel/CSV)</a>
  </form>
  ${profile ? html`<section class="a-card vl-profile"><h2>Visitor #${f.visitor}</h2><dl>
    <div><dt>First seen</dt><dd>${dateOf(profile.first.at)} ${timeOf(profile.first.at)}</dd></div>
    <div><dt>Last seen</dt><dd>${dateOf(profile.last.at)} ${timeOf(profile.last.at)}</dd></div>
    <div><dt>Visits</dt><dd>${profile.visits}</dd></div><div><dt>Pages opened</dt><dd>${profile.pages}</dd></div>
    <div><dt>Time in the shop</dt><dd>${duration(profile.totalDur)}</dd></div>
    <div><dt>IP addresses</dt><dd dir="ltr">${profile.ips.join(", ")}</dd></div>
    <div><dt>Country</dt><dd>${flag(profile.last.country)} ${countryName(profile.last.country)}</dd></div>
    <div><dt>Device</dt><dd>${DEVICES[profile.last.device] ?? profile.last.device} · ${profile.last.os} · ${profile.last.browser}</dd></div>
    <div><dt>First came from</dt><dd>${SOURCES[profile.first.source] ?? profile.first.source}${profile.first.referrerFull ? html`<br><small dir="ltr">${profile.first.referrerFull}</small>` : ""}</dd></div>
  </dl></section>` : ""}
  <div class="vl-kpis">
    <div class="a-card"><strong>${t.views}</strong><span>pages opened</span></div>
    <div class="a-card"><strong>${t.visits}</strong><span>visits</span></div>
    <div class="a-card"><strong>${t.visitors}</strong><span>different visitors</span></div>
    <div class="a-card"><strong>${t.ips}</strong><span>different IP addresses</span></div>
    <div class="a-card"><strong>${duration(t.avgDur)}</strong><span>average time on a page</span></div>
    <div class="a-card"><strong>${t.withActions}</strong><span>pages with a click (WhatsApp, cart…)</span></div>
  </div>
  <div class="vl-summary">
    <div class="a-card"><h3>Countries</h3>${bars(t.countries, (k) => `${flag(k)} ${countryName(k)}`, t.visitors)}</div>
    <div class="a-card"><h3>Came from</h3>${bars(t.sources, (k) => SOURCES[k] ?? k, t.sources.reduce((a, [, n]) => a + n, 0))}</div>
    <div class="a-card"><h3>Devices</h3>${bars(t.devices, (k) => DEVICES[k] ?? k, t.visitors)}</div>
    <div class="a-card"><h3>Most opened pages</h3>${bars(t.topPages, (k) => PAGES[k] ?? k, t.views)}</div>
  </div>
  ${lines.length ? html`<section class="a-card"><div class="a-table-wrap"><table class="a-table vl-table"><thead><tr>
      <th>Time</th><th>Visitor</th><th>IP address</th><th>Country</th><th>Device</th><th>Came from</th><th>Page</th><th>Stayed</th><th>Details</th>
    </tr></thead><tbody>${lines.slice(0, PAGE).map((x) => {
      const d = dateOf(x.at);
      const head = d !== lastDate ? html`<tr class="vl-day"><th colspan="9">${d}</th></tr>` : "";
      lastDate = d;
      return html`${head}<tr>
        <td dir="ltr">${timeOf(x.at)}</td>
        <td><a class="vl-id" href="${link({ visitor: x.visitor })}" title="Show only this visitor">#${x.visitor}</a>${x.entry ? html` <span class="a-chip">arrived</span>` : ""}</td>
        <td dir="ltr"><a href="${link({ ip: x.ip })}">${x.ip}</a></td>
        <td>${flag(x.country)} ${countryName(x.country)}</td>
        <td>${DEVICES[x.device] ?? x.device}<br><span class="a-muted a-small">${x.os} · ${x.browser}</span></td>
        <td>${x.entry ? html`${SOURCES[x.source] ?? x.source}${x.referrer ? html`<br><span class="a-muted a-small" dir="ltr">${x.referrer}</span>` : ""}` : html`<span class="a-muted">Inside the shop</span>`}</td>
        <td>${pageText(x, names)}${x.actions.length ? html`<br>${x.actions.map((a) => html`<span class="a-chip vl-act">${a}</span> `)}` : ""}</td>
        <td>${duration(x.dur)}${x.scroll != null ? html`<br><span class="a-muted a-small">scrolled ${x.scroll}%</span>` : ""}</td>
        <td><button type="button" class="a-btn a-ghost vl-open" aria-expanded="false">More</button></td></tr>
        <tr class="vl-detail" hidden><td colspan="9"><dl class="vl-more">
          <div><dt>Date and time</dt><dd>${d} ${timeOf(x.at)} (Palestine time)</dd></div>
          <div><dt>Screen</dt><dd>${x.screen || "—"}</dd></div><div><dt>Window</dt><dd>${x.viewport || "—"}</dd></div>
          <div><dt>Time zone</dt><dd>${x.tz || "—"}</dd></div><div><dt>Languages</dt><dd>${x.langs || x.lang || "—"}</dd></div>
          <div><dt>Connection</dt><dd>${x.net || "—"}</dd></div>
          <div><dt>Touch screen</dt><dd>${x.touch == null ? "—" : x.touch ? "Yes" : "No"}</dd></div>
          <div><dt>Dark mode phone</dt><dd>${x.dark == null ? "—" : x.dark ? "Yes" : "No"}</dd></div>
          <div><dt>Address opened</dt><dd dir="ltr">${x.path}</dd></div>
          ${x.referrerFull ? html`<div><dt>Came from link</dt><dd dir="ltr">${x.referrerFull}</dd></div>` : ""}
          <div><dt>Browser details</dt><dd dir="ltr" class="vl-ua">${x.ua}</dd></div>
        </dl></td></tr>`;
    })}</tbody></table></div>
    ${lines.length > PAGE ? html`<p><a class="a-btn a-ghost" href="${base}?${next.toString()}">Older visits</a></p>` : ""}</section>`
    : html`<p class="a-card a-muted">No visits for these dates yet.</p>`}
  <style>${raw(`.vl-kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px;margin:12px 0}.vl-kpis .a-card{display:flex;flex-direction:column;gap:2px}.vl-kpis strong{font-size:1.5rem}
    .vl-summary{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px;margin-bottom:12px}.vl-summary h3{margin:0 0 8px;font-size:1rem}
    .vl-bars{list-style:none;margin:0;padding:0;display:grid;gap:6px}.vl-bars li{position:relative;display:flex;justify-content:space-between;gap:8px;padding:4px 8px;font-size:.9rem;z-index:0}
    .vl-bars i{position:absolute;inset:0 auto 0 0;width:var(--w);background:color-mix(in srgb,var(--accent,#7a2230) 14%,transparent);border-radius:6px;z-index:-1}
    .vl-table td{vertical-align:top;white-space:nowrap}.vl-table td:nth-child(7){white-space:normal;min-width:170px}.vl-day th{background:#f3f1ee;text-align:start;font-weight:600}
    .vl-id{font-family:ui-monospace,monospace}.vl-act{font-size:.72rem;margin-top:4px;display:inline-block}.vl-open{padding:4px 12px;font-size:.85rem}.vl-detail td{background:#faf9f7;white-space:normal}.vl-more{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px 20px;margin:4px 0}
    .vl-more div{display:grid;grid-template-columns:120px 1fr;gap:8px}.vl-more div:last-child{grid-column:1/-1}.vl-more dt{color:#777;font-size:.8rem}.vl-more dd{margin:0;font-size:.85rem;word-break:break-word}.vl-ua{font-family:ui-monospace,monospace;font-size:.75rem}
    .vl-profile dl{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px;margin:0}.vl-profile dt{color:#777;font-size:.8rem}.vl-profile dd{margin:0;font-weight:600}`)}</style>
  <script>${raw(`document.addEventListener("click",e=>{const b=e.target.closest(".vl-open");if(!b)return;const r=b.closest("tr").nextElementSibling;if(!r||!r.classList.contains("vl-detail"))return;r.hidden=!r.hidden;b.setAttribute("aria-expanded",String(!r.hidden));b.textContent=r.hidden?"More":"Less"})`)}</script>`;
}

export function visitorsCsv(db: Database, st: Store, url: URL): Response {
  const f = filterOf(url);
  const lines = visitLog(db, st.id, { ...f, limit: 200_000 });
  const names = productNames(db, st.id, lines);
  return csvResponse(`${st.slug}-visitors${f.from ? `-${f.from}` : ""}${f.to ? `-to-${f.to}` : ""}.csv`, [
    ["Date", "Time", "Visitor", "IP address", "Country", "Device", "System", "Browser", "Came from", "Came from link", "Page", "Address", "Stayed (seconds)", "Scrolled %",
      "Clicks", "Screen", "Window", "Time zone", "Languages", "Connection", "Touch screen", "Browser details"],
    ...lines.map((x) => [new Date(x.at).toLocaleDateString("en-CA", { timeZone: TZ }), timeOf(x.at), x.visitor, x.ip, x.country ? `${countryName(x.country)} (${x.country})` : "",
      DEVICES[x.device] ?? x.device, x.os, x.browser, x.entry ? SOURCES[x.source] ?? x.source : "Inside the shop", x.referrerFull, pageText(x, names), x.path,
      x.dur != null ? Math.round(x.dur / 1000) : "", x.scroll ?? "", x.actions.join("; "), x.screen, x.viewport, x.tz, x.langs || x.lang, x.net,
      x.touch == null ? "" : x.touch ? "yes" : "no", x.ua]),
  ]);
}
