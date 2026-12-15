// "Bethlehem night": a night scene under the shop's header. The star over the hills of Bethlehem, the old town with
// its church and bell tower, olive trees and snow, lit windows, a sleigh that crosses the sky now and then, the shop's
// Christmas greeting and a live countdown to Christmas (25 December) and the Orthodox Christmas (7 January).
import { html, raw, type SafeHtml } from "./html";
import type { Locale } from "../types";
import { christmasCountdown } from "../catalog/seasons";

const W = 1440, H = 260;

/** Small deterministic random numbers, so the sky looks the same on every page. */
function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

function arDays(n: number): string {
  if (n === 1) return "يوم واحد";
  if (n === 2) return "يومان";
  if (n >= 3 && n <= 10) return `${n} أيام`;
  return `${n} يوماً`;
}

function scene(): string {
  const r = rng(7);
  let stars = "";
  for (let i = 0; i < 90; i++) {
    const x = r() * W, y = r() * 150, s = 0.5 + r() * 1.3;
    stars += `<circle class="bn-tw" style="--d:${(2 + r() * 4).toFixed(1)}s;--w:${(r() * 4).toFixed(1)}s" cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${s.toFixed(2)}"/>`;
  }
  // far hills, the town hill, and the snowy ground in front
  const far = `M0 196 C 160 182, 300 190, 460 176 S 700 160, 820 166 S 1020 146, 1160 136 S 1360 132, 1440 128 L1440 ${H} L0 ${H}Z`;
  const near = `M0 222 C 220 214, 420 220, 640 208 S 900 196, 1000 184 S 1200 174, 1300 178 S 1420 184, 1440 186 L1440 ${H} L0 ${H}Z`;
  const ground = `M0 236 C 200 226, 360 232, 560 224 S 900 222, 1100 230 S 1360 226, 1440 230 L1440 ${H} L0 ${H}Z`;
  // the old town on the hill: houses with lit arched windows, a church with a dome, a bell tower
  let town = "";
  const houses: [number, number, number][] = [[520, 40, 34], [562, 30, 44], [598, 46, 30], [806, 36, 38], [846, 44, 30], [884, 30, 40], [918, 40, 28]];
  for (const [x, w, h] of houses) {
    const y = 186 - h;
    town += `<rect x="${x}" y="${y}" width="${w}" height="${h + 8}" class="bn-house"/><path d="M${x - 2} ${y} h${w + 4}" class="bn-snowline"/>`;
    for (let k = 0; k < Math.max(1, Math.floor(w / 14)); k++) {
      const wx = x + 6 + k * 13;
      town += `<path class="bn-win" style="--w:${(r() * 6).toFixed(1)}s" d="M${wx} ${y + 18} v-5 a3.5 3.5 0 0 1 7 0 v5z"/>`;
    }
  }
  // church: nave, dome with cross, bell tower with cross
  town += `<g class="bn-church"><rect x="650" y="138" width="120" height="56" class="bn-house"/><path d="M646 138 h128" class="bn-snowline"/>
    <path d="M678 138 a32 30 0 0 1 64 0z" class="bn-house"/><path d="M680 135 a30 28 0 0 1 60 0" class="bn-snowline"/>
    <path d="M710 100 v8 M706 104 h8" class="bn-cross"/><rect x="706" y="106" width="8" height="6" class="bn-house"/>
    <rect x="626" y="104" width="26" height="90" class="bn-house"/><path d="M622 104 l17 -18 17 18z" class="bn-house"/><path d="M639 72 v10 M634 77 h10" class="bn-cross"/>
    <path class="bn-win bn-bell" d="M633 126 v-8 a6 6 0 0 1 12 0 v8z"/>
    ${[0, 1, 2, 3].map((k) => `<path class="bn-win" style="--w:${k * 1.3}s" d="M${664 + k * 26} 180 v-14 a6 6 0 0 1 12 0 v14z"/>`).join("")}
    <circle cx="710" cy="156" r="8" class="bn-win bn-rose"/></g>`;
  // olive trees and cypresses
  let trees = "";
  const olives: [number, number][] = [[70, 1.1], [190, .8], [560, .9], [780, 1.15], [900, 1], [1425, 1.1]];
  for (const [x, k] of olives) {
    const y = 228 - (x > 900 ? 12 : 0);
    trees += `<g class="bn-olive" transform="translate(${x} ${y}) scale(${k})"><path d="M-1 0 c0 -8 -4 -12 -2 -20 M1 0 c1 -6 5 -10 4 -18" class="bn-trunk"/>
      <circle cx="-11" cy="-24" r="9"/><circle cx="0" cy="-29" r="11"/><circle cx="12" cy="-24" r="9"/><circle cx="-4" cy="-19" r="8"/><circle cx="7" cy="-18" r="8"/></g>`;
  }
  for (const x of [700, 722, 1018, 1036, 1440 - 6]) trees += `<path class="bn-cypress" d="M${x} ${x > 900 ? 200 : 214} c-8 -10 -8 -40 0 -64 c8 24 8 54 0 64z"/>`;
  // the star of Bethlehem with its long ray, and the sleigh
  const star = `<g class="bn-star" transform="translate(1170 46)"><circle r="46" class="bn-halo"/><path class="bn-ray" d="M0 0 L-2.5 92 L2.5 92Z"/>
    <path class="bn-star-shape" d="M0 -26 L4 -4 L26 0 L4 4 L0 26 L-4 4 L-26 0 L-4 -4Z"/><path class="bn-star-shape bn-star-2" d="M0 -13 L3 -3 L13 0 L3 3 L0 13 L-3 3 L-13 0 L-3 -3Z" transform="rotate(45)"/></g>`;
  const deer = (x: number) => `<g transform="translate(${x} 0)"><path d="M0 0 q8 -3 16 0 l3 -6 l2 1 l-2 6 q3 3 0 6 l-2 8 h-2 l1 -7 h-12 l-2 7 h-2 l1 -8 q-4 -3 0 -7z"/><path d="M18 -6 l2 -6 M18 -9 l-3 -3 M20 -10 l3 -3" class="bn-antler"/></g>`;
  const sleigh = `<g class="bn-sleigh"><g class="bn-sleigh-bob">${deer(0)}${deer(-30)}${deer(-60)}<path d="M-64 2 L-100 6" class="bn-rein"/>
    <path d="M-150 -2 h46 q8 0 8 10 l-6 8 h-50 q-10 0 -12 -8z"/><path d="M-162 22 h62 q8 0 10 -6" class="bn-rein"/><circle cx="-128" cy="-8" r="7"/><path d="M-134 -6 l-6 -10 l12 2z"/></g></g>`;
  return `<svg class="bn-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMaxYMax slice" aria-hidden="true" focusable="false">
    <defs><linearGradient id="bn-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#081430"/><stop offset=".55" stop-color="#132a57"/><stop offset=".85" stop-color="#2d3f6e"/><stop offset="1" stop-color="#4a4f74"/></linearGradient>
      <radialGradient id="bn-glow"><stop offset="0" stop-color="#fff6d8" stop-opacity=".9"/><stop offset=".35" stop-color="#ffd98a" stop-opacity=".35"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient>
      <linearGradient id="bn-raygrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3c4" stop-opacity=".85"/><stop offset="1" stop-color="#fff3c4" stop-opacity="0"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#bn-sky)"/><g class="bn-stars">${stars}</g>${star}${sleigh}
    <path d="${far}" class="bn-far"/><path d="${near}" class="bn-near"/><g transform="translate(450 -6)">${town}</g>${trees}<path d="${ground}" class="bn-ground"/></svg>`;
}

const SCENE = scene();

export function christmasNight(l: Locale, today: string, greeting: string, local: boolean): SafeHtml {
  const counts = christmasCountdown(today);
  const isDay = counts.find((c) => c.days === 0);
  const label = (c: { key: "xmas" | "orthodox" }) => l === "ar"
    ? (c.key === "xmas" ? "على عيد الميلاد، 25 كانون الأول" : "على عيد الميلاد الشرقي، 7 كانون الثاني")
    : (c.key === "xmas" ? "until Christmas, 25 December" : "until Orthodox Christmas, 7 January");
  const today1 = isDay ? (l === "ar" ? (isDay.key === "xmas" ? "ميلاد مجيد! اليوم عيد الميلاد" : "ميلاد مجيد لكل من يحتفل اليوم") : (isDay.key === "xmas" ? "Merry Christmas! It's Christmas Day" : "Merry Christmas to everyone celebrating today")) : "";
  const upcoming = counts.filter((c) => c.days > 0).slice(0, 2);
  const where = local ? (l === "ar" ? "من بيت جالا، على بعد دقائق من مغارة الميلاد" : "From Beit Jala, minutes from where Christmas began") : "";
  return html`<section class="season-night" aria-label="${l === "ar" ? "عيد الميلاد" : "Christmas"}">
    ${raw(SCENE)}
    <div class="bn-text">
      ${where ? html`<p class="bn-where">${where}</p>` : ""}
      <p class="bn-greet" dir="auto">${today1 || greeting}</p>
      ${upcoming.length ? html`<div class="bn-count">${upcoming.map((c, i) => html`<p class="bn-c ${i === 0 ? "bn-c-main" : ""}" ${i === 0 ? raw(`data-countdown="${c.target}"`) : ""}>
        <strong>${l === "ar" ? arDays(c.days) : `${c.days} ${c.days === 1 ? "day" : "days"}`}</strong>${i === 0 ? html`<span class="bn-clock" aria-hidden="true" dir="ltr"></span>` : ""}<span>${label(c)}</span></p>`)}</div>` : ""}
    </div>
  </section>`;
}
