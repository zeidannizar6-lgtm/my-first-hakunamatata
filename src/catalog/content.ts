import type { Database } from "bun:sqlite";
import type { Locale } from "../types";

export const PAGE_KEYS = [
  "hero_title", "hero_subtitle", "hero_image", "home_intro", "about_body", "about_image",
  "announcement", "lookbook_title", "lookbook_body", "lookbook_image", "service_title", "service_body", "service_image",
  "about_tagline", "about_values", "contact_intro", "faq", "promises", "size_guide", "hero2_image", "hero3_image",
  "store_banner", "sales_banner", "contact_banner",
  "hero_video", "store_video", "sales_video", "contact_video",
  "returns_policy",
] as const;

/** Parses "Title | text" lines (used for about values and FAQ). */
export function pairLines(text: string): { a: string; b: string }[] {
  return text.split(/\r?\n/).map((ln) => ln.trim()).filter(Boolean).map((ln) => {
    const i = ln.indexOf("|");
    return i < 0 ? { a: ln, b: "" } : { a: ln.slice(0, i).trim(), b: ln.slice(i + 1).trim() };
  }).filter((x) => x.a).slice(0, 12);
}
export type PageKey = (typeof PAGE_KEYS)[number];

export function getPageValue(db: Database, storeId: number, key: PageKey): { ar: string; en: string } {
  const r = db.query("SELECT value_ar, value_en FROM page_content WHERE store_id = ? AND key = ?").get(storeId, key) as any;
  return { ar: r?.value_ar ?? "", en: r?.value_en ?? "" };
}

/** Localized page text; falls back to the other language, then to "" (callers supply i18n defaults). */
export function getPageContent(db: Database, storeId: number, key: PageKey, locale: Locale): string {
  const v = getPageValue(db, storeId, key);
  return (locale === "en" ? v.en || v.ar : v.ar || v.en).trim();
}

export function setPageContent(db: Database, storeId: number, key: PageKey, valueAr: string, valueEn: string): void {
  db.query(
    "INSERT INTO page_content (store_id, key, value_ar, value_en) VALUES (?, ?, ?, ?) ON CONFLICT(store_id, key) DO UPDATE SET value_ar = excluded.value_ar, value_en = excluded.value_en",
  ).run(storeId, key, valueAr, valueEn);
}
