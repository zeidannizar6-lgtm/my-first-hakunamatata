import type { Database } from "bun:sqlite";
/** "Summer edit!" → "summer-edit", unique within the store's table; Arabic-only names get "<fallback>-<n>". */
export function uniqueSlugIn(db: Database, table: "collections" | "site_pages", storeId: number, wanted: string, fallback: string, exceptId = 0): string {
  const base = wanted.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60)
    || `${fallback}-${((db.query(`SELECT COALESCE(MAX(id), 0) n FROM ${table}`).get() as any).n as number) + 1}`;
  let slug = base;
  for (let n = 2; db.query(`SELECT 1 FROM ${table} WHERE store_id = ? AND slug = ? AND id != ?`).get(storeId, slug, exceptId); n++) slug = `${base}-${n}`;
  return slug;
}
