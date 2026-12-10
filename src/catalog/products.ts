import { COUNTS } from "../orders/sale";
import type { Database } from "bun:sqlite";
import type { Locale } from "../types";

export type VariantInput = { size: string; color: string; stock: number };
export type ProductInput = {
  categoryId: number | null;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  price: number;
  oldPrice: number | null;
  saleEndsAt: string | null;
  visible: boolean;
  variants: VariantInput[];
};

export type Variant = { id: number; productId: number; size: string; color: string; stock: number };
export type ProductImage = { id: number; pathBase: string; sort: number; color: string };
export type Product = Omit<ProductInput, "variants"> & {
  id: number;
  storeId: number;
  createdAt: string;
  variants: Variant[];
  images: ProductImage[];
  categorySlug: string | null;
  categoryNameAr?: string | null;
  categoryNameEn?: string | null;
  /** Product ids the owner picked for "Complete the look". */
  pairs: number[];
  sort: number;
};

export type Category = { id: number; storeId: number; nameAr: string; nameEn: string; slug: string; sort: number };

export type ProductFilter = {
  category?: string;
  size?: string;
  color?: string;
  min?: number;
  max?: number;
  onSale?: boolean;
  sort?: "new" | "price_asc" | "price_desc" | "best";
  visibleOnly?: boolean;
  limit?: number;
  query?: string;
  excludeId?: number;
};

function rowToProduct(db: Database, r: any): Product {
  const variants = (db.query("SELECT * FROM variants WHERE product_id = ? ORDER BY id").all(r.id) as any[]).map((v) => ({
    id: v.id, productId: v.product_id, size: v.size, color: v.color, stock: v.stock,
  }));
  const images = (db.query("SELECT id, path_base, sort, color FROM images WHERE product_id = ? ORDER BY sort, id").all(r.id) as any[]).map(
    (i) => ({ id: i.id, pathBase: i.path_base, sort: i.sort, color: i.color ?? "" }),
  );
  return {
    id: r.id, storeId: r.store_id, categoryId: r.category_id, categorySlug: r.category_slug ?? null, categoryNameAr: r.category_name_ar ?? null, categoryNameEn: r.category_name_en ?? null,
    nameAr: r.name_ar, nameEn: r.name_en, descAr: r.desc_ar, descEn: r.desc_en,
    price: r.price, oldPrice: r.old_price, saleEndsAt: r.sale_ends_at, visible: !!r.visible,
    createdAt: r.created_at, variants, images, pairs: parseIds(r.pairs), sort: r.sort ?? 0,
  };
}

function parseIds(raw: unknown): number[] {
  try { const v = JSON.parse(String(raw ?? "[]")); return Array.isArray(v) ? v.filter((n) => Number.isInteger(n)) : []; } catch { return []; }
}

/** Saves "Complete the look" picks: only this store's other products, at most 6. */
export function setPairs(db: Database, storeId: number, id: number, ids: number[]): number[] {
  const own = new Set((db.query("SELECT id FROM products WHERE store_id = ?").all(storeId) as any[]).map((r) => r.id as number));
  const clean = [...new Set(ids)].filter((x) => x !== id && own.has(x)).slice(0, 6);
  db.query("UPDATE products SET pairs = ? WHERE id = ? AND store_id = ?").run(JSON.stringify(clean), id, storeId);
  return clean;
}

export function getProductsByIds(db: Database, storeId: number, ids: number[]): Product[] {
  return ids.map((i) => getProduct(db, storeId, i)).filter((p): p is Product => !!p && p.visible);
}

export function productName(p: { nameAr: string; nameEn: string }, locale: Locale): string {
  return locale === "en" ? p.nameEn || p.nameAr : p.nameAr || p.nameEn;
}

function cleanVariants(vs: VariantInput[]): VariantInput[] {
  const out = vs
    .map((v) => ({ size: String(v.size ?? "").trim().slice(0, 30), color: String(v.color ?? "").trim().slice(0, 30), stock: Math.max(0, Math.floor(Number(v.stock) || 0)) }));
  return out.length ? out : [{ size: "", color: "", stock: 0 }];
}

function categoryBelongs(db: Database, storeId: number, categoryId: number | null): number | null {
  if (categoryId == null) return null;
  const r = db.query("SELECT id FROM categories WHERE id = ? AND store_id = ?").get(categoryId, storeId);
  return r ? categoryId : null;
}

export function createProduct(db: Database, storeId: number, input: ProductInput): number {
  return db.transaction(() => {
    const r = db
      .query(
        `INSERT INTO products (store_id, category_id, name_ar, name_en, desc_ar, desc_en, price, old_price, sale_ends_at, visible)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      )
      .get(storeId, categoryBelongs(db, storeId, input.categoryId), input.nameAr.trim(), input.nameEn.trim(), input.descAr, input.descEn,
        input.price, input.oldPrice, input.saleEndsAt, input.visible ? 1 : 0) as { id: number };
    const ins = db.query("INSERT INTO variants (product_id, size, color, stock) VALUES (?, ?, ?, ?)");
    for (const v of cleanVariants(input.variants)) ins.run(r.id, v.size, v.color, v.stock);
    return r.id;
  })();
}

/** Replaces product fields and syncs variants by (size,color): existing ids are kept so carts stay valid. */
export function updateProduct(db: Database, storeId: number, id: number, input: ProductInput): boolean {
  return db.transaction(() => {
    const res = db
      .query(
        `UPDATE products SET category_id=?, name_ar=?, name_en=?, desc_ar=?, desc_en=?, price=?, old_price=?, sale_ends_at=?, visible=?
         WHERE id=? AND store_id=?`,
      )
      .run(categoryBelongs(db, storeId, input.categoryId), input.nameAr.trim(), input.nameEn.trim(), input.descAr, input.descEn,
        input.price, input.oldPrice, input.saleEndsAt, input.visible ? 1 : 0, id, storeId);
    if (res.changes === 0) return false;
    const existing = db.query("SELECT id, size, color FROM variants WHERE product_id = ?").all(id) as any[];
    const keep = new Set<number>();
    for (const v of cleanVariants(input.variants)) {
      const match = existing.find((e) => e.size === v.size && e.color === v.color && !keep.has(e.id));
      if (match) {
        db.query("UPDATE variants SET stock = ? WHERE id = ?").run(v.stock, match.id);
        keep.add(match.id);
      } else {
        const r = db.query("INSERT INTO variants (product_id, size, color, stock) VALUES (?, ?, ?, ?) RETURNING id").get(id, v.size, v.color, v.stock) as any;
        keep.add(r.id);
      }
    }
    for (const e of existing) if (!keep.has(e.id)) db.query("DELETE FROM variants WHERE id = ?").run(e.id);
    return true;
  })();
}

export function deleteProduct(db: Database, storeId: number, id: number): boolean {
  return db.transaction(() => {
    // sizes first, while the product still exists, so the stock history keeps the product's name
    db.query("DELETE FROM variants WHERE product_id = (SELECT id FROM products WHERE id = ? AND store_id = ?)").run(id, storeId);
    return db.query("DELETE FROM products WHERE id = ? AND store_id = ?").run(id, storeId).changes > 0;
  })();
}

export function getProduct(db: Database, storeId: number, id: number): Product | null {
  const r = db
    .query("SELECT p.*, c.slug category_slug, c.name_ar category_name_ar, c.name_en category_name_en FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.id = ? AND p.store_id = ?")
    .get(id, storeId);
  return r ? rowToProduct(db, r) : null;
}

const ACTIVE_SALE = "(p.old_price IS NOT NULL AND p.old_price > p.price AND (p.sale_ends_at IS NULL OR p.sale_ends_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')))";
const EFFECTIVE_PRICE = `(CASE WHEN p.old_price IS NOT NULL AND p.old_price > p.price AND NOT ${ACTIVE_SALE} THEN p.old_price ELSE p.price END)`;

/** Pieces sold in the last 90 days, cancelled orders left out. */
const SOLD_90 = `SELECT COALESCE(SUM(oi.qty), 0) FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.product_id = p.id AND ${COUNTS('o')} AND o.created_at > datetime('now', '-90 days')`;

/** The store's best sellers: pieces that sold at least once in 90 days, most sold first. */
export function bestSellers(db: Database, storeId: number, limit = 8): Product[] {
  const ids = (db.query(`SELECT p.id, (${SOLD_90}) sold FROM products p WHERE p.store_id = ? AND p.visible = 1 AND (${SOLD_90}) > 0 ORDER BY sold DESC, p.id DESC LIMIT ?`).all(storeId, limit) as any[]).map((r) => r.id);
  return getProductsByIds(db, storeId, ids);
}

export function listProducts(db: Database, storeId: number, f: ProductFilter): Product[] {
  const where = ["p.store_id = ?"];
  const args: any[] = [storeId];
  if (f.visibleOnly) where.push("p.visible = 1");
  if (f.category) { where.push("c.slug = ?"); args.push(f.category); }
  if (f.size || f.color) {
    const cond = ["v.product_id = p.id", "v.stock > 0"];
    if (f.size) { cond.push("v.size = ?"); args.push(f.size); }
    if (f.color) { cond.push("v.color = ?"); args.push(f.color); }
    where.push(`EXISTS (SELECT 1 FROM variants v WHERE ${cond.join(" AND ")})`);
  }
  if (f.min != null) { where.push(`${EFFECTIVE_PRICE} >= ?`); args.push(f.min); }
  if (f.max != null) { where.push(`${EFFECTIVE_PRICE} <= ?`); args.push(f.max); }
  if (f.onSale) where.push(ACTIVE_SALE);
  if (f.query) { where.push("(p.name_ar LIKE ? OR p.name_en LIKE ?)"); args.push(`%${f.query}%`, `%${f.query}%`); }
  if (f.excludeId) { where.push("p.id != ?"); args.push(f.excludeId); }
  const order = f.sort === "price_asc" ? `${EFFECTIVE_PRICE} ASC` : f.sort === "price_desc" ? `${EFFECTIVE_PRICE} DESC`
    : f.sort === "best" ? `(${SOLD_90}) DESC, p.sort ASC, p.created_at DESC` : "p.sort ASC, p.created_at DESC, p.id DESC";
  const limit = f.limit ? ` LIMIT ${Math.max(1, Math.floor(f.limit))}` : "";
  const rows = db
    .query(`SELECT p.*, c.slug category_slug, c.name_ar category_name_ar, c.name_en category_name_en FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE ${where.join(" AND ")} ORDER BY ${order}${limit}`)
    .all(...args);
  return rows.map((r) => rowToProduct(db, r));
}

export function setStock(db: Database, storeId: number, variantId: number, stock: number): boolean {
  return (
    db.query("UPDATE variants SET stock = ? WHERE id = ? AND product_id IN (SELECT id FROM products WHERE store_id = ?)")
      .run(Math.max(0, Math.floor(stock)), variantId, storeId).changes > 0
  );
}

export function applySale(
  db: Database,
  storeId: number,
  s: { productIds?: number[]; categoryId?: number; percent: number; endsAt: string | null },
): number {
  const pct = Math.min(90, Math.max(1, Math.round(s.percent)));
  const ids = saleTargets(db, storeId, s);
  const upd = db.query(
    "UPDATE products SET old_price = COALESCE(old_price, price), price = CAST(ROUND(COALESCE(old_price, price) * (100 - ?) / 100.0) AS INTEGER), sale_ends_at = ? WHERE id = ? AND store_id = ?",
  );
  return db.transaction(() => ids.reduce((n, id) => n + upd.run(pct, s.endsAt, id, storeId).changes, 0))();
}

export function clearSale(db: Database, storeId: number, productIds: number[]): number {
  const upd = db.query("UPDATE products SET price = old_price, old_price = NULL, sale_ends_at = NULL WHERE id = ? AND store_id = ? AND old_price IS NOT NULL");
  return db.transaction(() => productIds.reduce((n, id) => n + upd.run(id, storeId).changes, 0))();
}

function saleTargets(db: Database, storeId: number, s: { productIds?: number[]; categoryId?: number }): number[] {
  if (s.productIds?.length) return s.productIds;
  if (s.categoryId != null)
    return (db.query("SELECT id FROM products WHERE store_id = ? AND category_id = ?").all(storeId, s.categoryId) as any[]).map((r) => r.id);
  return [];
}

export function addImage(db: Database, storeId: number, productId: number, pathBase: string, color = ""): boolean {
  if (!db.query("SELECT 1 FROM products WHERE id = ? AND store_id = ?").get(productId, storeId)) return false;
  const next = (db.query("SELECT COALESCE(MAX(sort), -1) + 1 n FROM images WHERE product_id = ?").get(productId) as any).n;
  db.query("INSERT INTO images (product_id, path_base, sort, color) VALUES (?, ?, ?, ?)").run(productId, pathBase, next, color.trim().slice(0, 30));
  return true;
}

export function setImageColor(db: Database, storeId: number, productId: number, imageId: number, color: string): boolean {
  return db.query("UPDATE images SET color = ? WHERE id = ? AND product_id = ? AND product_id IN (SELECT id FROM products WHERE store_id = ?)")
    .run(color.trim().slice(0, 30), imageId, productId, storeId).changes > 0;
}

export function deleteImage(db: Database, storeId: number, productId: number, imageId: number): boolean {
  return db.query("DELETE FROM images WHERE id = ? AND product_id = ? AND product_id IN (SELECT id FROM products WHERE store_id = ?)")
    .run(imageId, productId, storeId).changes > 0;
}

export function reorderImages(db: Database, storeId: number, productId: number, ids: number[]): void {
  if (!db.query("SELECT 1 FROM products WHERE id = ? AND store_id = ?").get(productId, storeId)) return;
  const upd = db.query("UPDATE images SET sort = ? WHERE id = ? AND product_id = ?");
  db.transaction(() => ids.forEach((id, i) => upd.run(i, id, productId)))();
}

// Categories
export function listCategories(db: Database, storeId: number): Category[] {
  return (db.query("SELECT * FROM categories WHERE store_id = ? ORDER BY sort, id").all(storeId) as any[]).map((c) => ({
    id: c.id, storeId: c.store_id, nameAr: c.name_ar, nameEn: c.name_en, slug: c.slug, sort: c.sort,
  }));
}

export type NavCategory = { slug: string; nameAr: string; nameEn: string; cover: string | null; count: number };

/** Categories with something in them, each with a photo from its first product, for the menus. */
export function navCategories(db: Database, storeId: number): NavCategory[] {
  const rows = db.query(`SELECT c.slug, c.name_ar, c.name_en,
      (SELECT i.path_base FROM products p JOIN images i ON i.product_id = p.id
        WHERE p.category_id = c.id AND p.visible = 1
        ORDER BY p.sort ASC, p.created_at DESC, p.id DESC, i.sort, i.id LIMIT 1) cover,
      (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.visible = 1) n
    FROM categories c WHERE c.store_id = ? ORDER BY c.sort, c.id`).all(storeId) as any[];
  return rows.filter((r) => r.n > 0).map((r) => ({ slug: r.slug, nameAr: r.name_ar, nameEn: r.name_en, cover: r.cover ?? null, count: r.n }));
}

export function slugify(s: string): string {
  const base = s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return base || `c${Date.now().toString(36)}`;
}

export function createCategory(db: Database, storeId: number, c: { nameAr: string; nameEn: string; slug?: string }): number {
  const slug = c.slug || slugify(c.nameEn || c.nameAr);
  const sort = (db.query("SELECT COALESCE(MAX(sort), -1) + 1 n FROM categories WHERE store_id = ?").get(storeId) as any).n;
  return (db.query("INSERT INTO categories (store_id, name_ar, name_en, slug, sort) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .get(storeId, c.nameAr.trim(), c.nameEn.trim(), slug, sort) as any).id;
}

/** Rename a category and/or move it (lower sort shows first). Keeps the slug so links keep working. */
export function updateCategory(db: Database, storeId: number, id: number, c: { nameAr: string; nameEn: string; sort: number }): boolean {
  return db.query("UPDATE categories SET name_ar = ?, name_en = ?, sort = ? WHERE id = ? AND store_id = ?")
    .run(c.nameAr.trim(), c.nameEn.trim(), Math.max(0, Math.min(999, Math.floor(c.sort) || 0)), id, storeId).changes > 0;
}

export function deleteCategory(db: Database, storeId: number, id: number): boolean {
  return db.query("DELETE FROM categories WHERE id = ? AND store_id = ?").run(id, storeId).changes > 0;
}

export function categoryName(c: { nameAr: string; nameEn: string }, locale: Locale): string {
  return locale === "en" ? c.nameEn || c.nameAr : c.nameAr || c.nameEn;
}

/** All distinct in-stock sizes and colors for filter chips. */
export function facetValues(db: Database, storeId: number): { sizes: string[]; colors: string[] } {
  const q = (col: string) =>
    (db.query(`SELECT DISTINCT v.${col} val FROM variants v JOIN products p ON p.id = v.product_id WHERE p.store_id = ? AND p.visible = 1 AND v.stock > 0 AND v.${col} != '' ORDER BY v.${col}`).all(storeId) as any[]).map((r) => r.val as string);
  return { sizes: sortSizes(q("size")), colors: q("color") };
}

const SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL", "2XL", "3XL", "4XL"];
export function sortSizes(s: string[]): string[] {
  return [...s].sort((a, b) => {
    const ia = SIZE_ORDER.indexOf(a.toUpperCase()), ib = SIZE_ORDER.indexOf(b.toUpperCase());
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    const na = parseFloat(a), nb = parseFloat(b);
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    return a.localeCompare(b);
  });
}
