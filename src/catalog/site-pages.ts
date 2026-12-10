// Pages the owner builds from blocks (heading, text, photo, video, banner, gallery, button, questions, products…).
// Shown at /p/<address>. How many a store may have is set by the operator (stores.page_limit).
import type { Database } from "bun:sqlite";

export const BLOCK_TYPES = ["heading", "text", "image", "video", "image_text", "banner", "gallery", "button", "faq", "products", "spacer"] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];
export type Block = {
  id: string; type: BlockType;
  text_ar?: string; text_en?: string; title_ar?: string; title_en?: string; label_ar?: string; label_en?: string;
  link?: string; media?: string | null; medias?: string[]; side?: "start" | "end"; size?: "s" | "m" | "l";
  category?: string; count?: number; align?: "start" | "center";
};
export type SitePage = { id: number; slug: string; titleAr: string; titleEn: string; blocks: Block[]; inMenu: boolean; inFooter: boolean; visible: boolean; sort: number };

export class PageLimitError extends Error {}

const MEDIA = /^\d+\/(media\/)?[\w-]+(\.(mp4|webm))?$/;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : undefined);
/** Keeps only known fields with sane values: used for saving and for pages that arrive in a store file. */
export function cleanBlocks(raw: unknown): Block[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 60).flatMap((b: any): Block[] => {
    if (!b || !(BLOCK_TYPES as readonly string[]).includes(b.type)) return [];
    const link = str(b.link, 300);
    return [{
      id: typeof b.id === "string" && /^[\w-]{1,24}$/.test(b.id) ? b.id : newBlockId(), type: b.type,
      text_ar: str(b.text_ar, 6000), text_en: str(b.text_en, 6000), title_ar: str(b.title_ar, 200), title_en: str(b.title_en, 200),
      label_ar: str(b.label_ar, 80), label_en: str(b.label_en, 80),
      link: link && /^(\/(?!\/)|https?:\/\/|tel:|mailto:|#)/.test(link) ? link : undefined,
      media: typeof b.media === "string" && MEDIA.test(b.media) ? b.media : null,
      medias: Array.isArray(b.medias) ? b.medias.filter((m: unknown) => typeof m === "string" && MEDIA.test(m)).slice(0, 12) : undefined,
      side: b.side === "end" ? "end" : "start", size: ["s", "m", "l"].includes(b.size) ? b.size : "m",
      category: str(b.category, 80), count: Math.min(12, Math.max(2, Math.floor(Number(b.count) || 4))), align: b.align === "center" ? "center" : "start",
    }];
  });
}
export const newBlockId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 10);

const rowTo = (r: any): SitePage => ({ id: r.id, slug: r.slug, titleAr: r.title_ar, titleEn: r.title_en, blocks: cleanBlocks(JSON.parse(r.blocks_json || "[]")),
  inMenu: !!r.in_menu, inFooter: !!r.in_footer, visible: !!r.visible, sort: r.sort });

export function listSitePages(db: Database, storeId: number): SitePage[] {
  return (db.query("SELECT * FROM site_pages WHERE store_id = ? ORDER BY sort, id").all(storeId) as any[]).map(rowTo);
}
export function getSitePage(db: Database, storeId: number, id: number): SitePage | null {
  const r = db.query("SELECT * FROM site_pages WHERE id = ? AND store_id = ?").get(id, storeId);
  return r ? rowTo(r) : null;
}
export function sitePageBySlug(db: Database, storeId: number, slug: string): SitePage | null {
  const r = db.query("SELECT * FROM site_pages WHERE store_id = ? AND slug = ?").get(storeId, slug);
  return r ? rowTo(r) : null;
}

/** "Sale!! 50%" → "sale-50"; Arabic-only titles get "page-<n>"; taken addresses get "-2", "-3"… */
export function uniqueSlug(db: Database, storeId: number, wanted: string, exceptId = 0): string {
  const base = wanted.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60)
    || `page-${((db.query("SELECT COALESCE(MAX(id), 0) n FROM site_pages").get() as any).n as number) + 1}`;
  let slug = base;
  for (let n = 2; db.query("SELECT 1 FROM site_pages WHERE store_id = ? AND slug = ? AND id != ?").get(storeId, slug, exceptId); n++) slug = `${base}-${n}`;
  return slug;
}

export function pageLimit(db: Database, storeId: number): number {
  return ((db.query("SELECT page_limit FROM stores WHERE id = ?").get(storeId) as any)?.page_limit as number) ?? 10;
}

export function createSitePage(db: Database, storeId: number, o: { titleAr: string; titleEn: string; blocks?: Block[] }): number {
  const used = (db.query("SELECT COUNT(*) n FROM site_pages WHERE store_id = ?").get(storeId) as any).n as number;
  if (used >= pageLimit(db, storeId)) throw new PageLimitError("page limit");
  const slug = uniqueSlug(db, storeId, o.titleEn);
  const sort = (db.query("SELECT COALESCE(MAX(sort), -1) + 1 n FROM site_pages WHERE store_id = ?").get(storeId) as any).n;
  return (db.query("INSERT INTO site_pages (store_id, slug, title_ar, title_en, blocks_json, sort) VALUES (?, ?, ?, ?, ?, ?) RETURNING id")
    .get(storeId, slug, o.titleAr.slice(0, 120), o.titleEn.slice(0, 120), JSON.stringify(o.blocks ?? []), sort) as any).id;
}

export function saveSitePage(db: Database, storeId: number, id: number, p: Partial<Omit<SitePage, "id">>): void {
  const cur = getSitePage(db, storeId, id);
  if (!cur) return;
  const next = { ...cur, ...p };
  const slug = p.slug !== undefined ? uniqueSlug(db, storeId, p.slug || next.titleEn, id) : cur.slug;
  db.query("UPDATE site_pages SET slug = ?, title_ar = ?, title_en = ?, blocks_json = ?, in_menu = ?, in_footer = ?, visible = ? WHERE id = ? AND store_id = ?")
    .run(slug, next.titleAr.slice(0, 120), next.titleEn.slice(0, 120), JSON.stringify(cleanBlocks(next.blocks)), next.inMenu ? 1 : 0, next.inFooter ? 1 : 0, next.visible ? 1 : 0, id, storeId);
}

export function deleteSitePage(db: Database, storeId: number, id: number): boolean {
  return db.query("DELETE FROM site_pages WHERE id = ? AND store_id = ?").run(id, storeId).changes > 0;
}

/** Visible pages for the menu and footer. */
export function navPages(db: Database, storeId: number): { href: string; ar: string; en: string; menu: boolean; footer: boolean }[] {
  return (db.query("SELECT slug, title_ar, title_en, in_menu, in_footer FROM site_pages WHERE store_id = ? AND visible = 1 AND (in_menu = 1 OR in_footer = 1) ORDER BY sort, id").all(storeId) as any[])
    .map((r) => ({ href: `/p/${r.slug}`, ar: r.title_ar || r.title_en, en: r.title_en || r.title_ar, menu: !!r.in_menu, footer: !!r.in_footer }));
}
