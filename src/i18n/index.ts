import type { Locale } from "../types";
import { en, type MessageKey } from "./en";
import { ar } from "./ar";

export type { MessageKey };

const plurals = { ar: new Intl.PluralRules("ar"), en: new Intl.PluralRules("en") };

/** Looks up a message. With a numeric {n}, a plural form such as "key#one" or "key#few" wins when the language has one. */
export function t(locale: Locale, key: MessageKey, vars?: Record<string, string | number>): string {
  const table = (locale === "ar" ? ar : en) as Record<string, string | undefined>;
  const form = typeof vars?.n === "number" ? table[`${key}#${plurals[locale === "ar" ? "ar" : "en"].select(vars.n)}`] : undefined;
  let s: string = form ?? (locale === "ar" ? ar[key] : undefined) ?? (en as Record<string, string>)[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export function pickLocale(req: Request, fallback: Locale): Locale {
  const url = new URL(req.url);
  const q = url.searchParams.get("lang");
  if (q === "ar" || q === "en") return q;
  const c = req.headers.get("cookie")?.match(/(?:^|;\s*)lang=(ar|en)/);
  if (c) return c[1] as Locale;
  return fallback;
}

export const dir = (l: Locale) => (l === "ar" ? "rtl" : "ltr");
