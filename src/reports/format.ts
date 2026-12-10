// Number, money and date formatting for reports (Western digits in both languages, like the rest of the panel).
import type { Locale } from "../types";
import type { Range } from "./range";

const group = new Intl.NumberFormat("en-US");
const dateLocale = (l: Locale) => (l === "ar" ? "ar-u-nu-latn" : "en-GB");

/** Agorot → "₪1,234" (or "₪12.50" when there are agorot). */
export function money(agorot: number): string {
  const v = agorot / 100;
  return "₪" + (Number.isInteger(v) ? group.format(v) : group.format(Number(v.toFixed(2))));
}

/** Short money for chart axes: ₪950, ₪1,200, ₪12k, ₪1.2m. */
export function moneyShort(agorot: number): string {
  const v = Math.round(agorot / 100);
  if (v >= 1_000_000) return `₪${(v / 1_000_000).toFixed(v >= 10_000_000 ? 0 : 1).replace(/\.0$/, "")}m`;
  if (v >= 10_000) return `₪${Math.round(v / 1000)}k`;
  return "₪" + group.format(v);
}

export const num = (n: number) => group.format(n);
export const shekels = (agorot: number) => Math.round(agorot) / 100;

export function day(d: string, l: Locale, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }): string {
  return new Intl.DateTimeFormat(dateLocale(l), { ...opts, timeZone: "UTC" }).format(new Date(`${d.length === 7 ? d + "-01" : d}T00:00:00Z`));
}

export function rangeLabel(r: Range, l: Locale): string {
  const sameYear = r.from.slice(0, 4) === r.to.slice(0, 4);
  if (r.from === r.to) return day(r.from, l, { day: "numeric", month: "short", year: "numeric" });
  return `${day(r.from, l, sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" })} – ${day(r.to, l, { day: "numeric", month: "short", year: "numeric" })}`;
}

export function weekdayNames(l: Locale, style: "long" | "short" = "short"): string[] {
  // 2026-11-29 is a Sunday
  return Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(dateLocale(l), { weekday: style, timeZone: "UTC" }).format(new Date(Date.UTC(2026, 10, 29 + i))));
}

/** 970599123456 → "059 912 3456" (local mobiles); other numbers as +digits. */
export function displayPhone(p: string): string {
  const m = /^97[02](5\d)(\d{3})(\d{4})$/.exec(p);
  return m ? `0${m[1]} ${m[2]} ${m[3]}` : `+${p}`;
}
