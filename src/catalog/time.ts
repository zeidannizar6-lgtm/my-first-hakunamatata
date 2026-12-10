// Shop-local time. Owners type dates as they read them on their wall clock (Palestine); we store UTC.
export const SHOP_TZ = "Asia/Hebron";

function parts(ms: number, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(ms).map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second };
}
const offset = (ms: number, tz: string) => { const p = parts(ms, tz); return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000; };

/** "2026-12-24T18:00" on the shop's clock → ISO UTC; null if it isn't a date. */
export function localInputToIso(v: string, tz = SHOP_TZ): string | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)/.exec(v.trim());
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  if (Number.isNaN(guess)) return null;
  let ms = guess - offset(guess, tz);
  ms = guess - offset(ms, tz); // across a clock change
  return new Date(ms).toISOString();
}

/** ISO UTC → "YYYY-MM-DDTHH:MM" on the shop's clock, for <input type="datetime-local">. */
export function isoToLocalInput(iso: string | null, tz = SHOP_TZ): string {
  if (!iso || Number.isNaN(Date.parse(iso))) return "";
  const p = parts(Date.parse(iso), tz);
  const z = (n: number) => String(n).padStart(2, "0");
  return `${p.y}-${z(p.mo)}-${z(p.d)}T${z(p.h)}:${z(p.mi)}`;
}
