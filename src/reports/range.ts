// Report periods, counted in the shop's own calendar.

/** The shop's clock (Palestine, winter time). Every report and the dashboard use this one offset. */
export const LOCAL_OFFSET = "+2 hours";
const LOCAL_MS = 2 * 3600_000;
const DAY_MS = 86_400_000;
const MAX_DAYS = 731;

export const PRESETS = ["today", "7d", "30d", "this_month", "last_month", "90d", "this_year", "custom"] as const;
export type Preset = (typeof PRESETS)[number];
/** Local dates, both ends included. */
export type Range = { from: string; to: string };
export type Period = { preset: Preset; range: Range; prev: Range; days: number };

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const ms = (day: string) => Date.parse(`${day}T00:00:00Z`);
const addDays = (day: string, n: number) => iso(ms(day) + n * DAY_MS);
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(ms(v)) && iso(ms(v)) === v;

export function localToday(now = new Date()): string {
  return iso(now.getTime() + LOCAL_MS);
}

export function daysBetween(r: Range): number {
  return Math.round((ms(r.to) - ms(r.from)) / DAY_MS) + 1;
}

/** Same calendar position a number of months earlier, kept inside that month (31 Mar → 28 Feb). */
function monthsBack(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 - n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return iso(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last)));
}

export function resolvePeriod(q: { preset?: string | null; from?: string | null; to?: string | null }, now = new Date()): Period {
  const today = localToday(now);
  const monthStart = today.slice(0, 8) + "01";
  const last = (days: number): Range => ({ from: addDays(today, -(days - 1)), to: today });
  let preset = (PRESETS as readonly string[]).includes(q.preset ?? "") ? (q.preset as Preset) : "30d";
  let range: Range;
  let prev: Range | null = null;
  switch (preset) {
    case "today": range = last(1); break;
    case "7d": range = last(7); break;
    case "90d": range = last(90); break;
    case "this_month":
      range = { from: monthStart, to: today };
      prev = { from: monthsBack(monthStart, 1), to: monthsBack(today, 1) };
      break;
    case "last_month": {
      const from = monthsBack(monthStart, 1);
      range = { from, to: addDays(monthStart, -1) };
      prev = { from: monthsBack(from, 1), to: addDays(from, -1) };
      break;
    }
    case "this_year":
      range = { from: today.slice(0, 4) + "-01-01", to: today };
      prev = { from: monthsBack(range.from, 12), to: monthsBack(today, 12) };
      break;
    case "custom": {
      if (!isDay(q.from) || !isDay(q.to)) { preset = "30d"; range = last(30); break; }
      let [from, to] = q.from <= q.to ? [q.from, q.to] : [q.to, q.from];
      if (to > today) to = today;
      if (from > to) from = to;
      if (daysBetween({ from, to }) > MAX_DAYS) from = addDays(to, -(MAX_DAYS - 1));
      range = { from, to };
      break;
    }
    default: range = last(30);
  }
  const days = daysBetween(range);
  prev ??= { from: addDays(range.from, -days), to: addDays(range.from, -1) };
  return { preset, range, prev, days };
}

/** Change against the previous period: null when both are zero, "new" when there was nothing before. */
export function change(cur: number, prev: number): number | "new" | null {
  if (!prev) return cur ? "new" : null;
  return Math.round(((cur - prev) / prev) * 100);
}

/** The last n days including today, in the shop's calendar. */
export function lastDays(n: number, now = new Date()): Range {
  const today = localToday(now);
  return { from: addDays(today, -(Math.max(1, n) - 1)), to: today };
}

/** Every day in a range, in order. */
export function eachDay(r: Range): string[] {
  const out: string[] = [];
  for (let d = r.from; d <= r.to; d = addDays(d, 1)) out.push(d);
  return out;
}
