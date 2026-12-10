// Collections: pieces the owner groups under a name and cover ("Summer edit"). With a launch date in the
// future it's a coming collection: countdown and sign-ups, and its held pieces stay hidden until launch.
import type { Database } from "bun:sqlite";
import { uniqueSlugIn } from "./slugs";
import { sweepOrders } from "../orders/status";

export type Collection = {
  id: number; slug: string; nameAr: string; nameEn: string; descAr: string; descEn: string; cover: string | null;
  onHome: boolean; sort: number; launchAt: string | null; released: boolean; productIds: number[];
};
const rowTo = (db: Database, r: any): Collection => ({
  id: r.id, slug: r.slug, nameAr: r.name_ar, nameEn: r.name_en, descAr: r.desc_ar, descEn: r.desc_en, cover: r.cover, onHome: !!r.on_home,
  sort: r.sort, launchAt: r.launch_at, released: !!r.released,
  productIds: (db.query("SELECT product_id FROM collection_products WHERE collection_id = ? ORDER BY sort, product_id").all(r.id) as any[]).map((x) => x.product_id),
});

export const isComing = (c: Pick<Collection, "launchAt">, now = Date.now()) => !!c.launchAt && Date.parse(c.launchAt) > now;

export function listCollections(db: Database, storeId: number): Collection[] {
  return (db.query("SELECT * FROM collections WHERE store_id = ? ORDER BY sort, id").all(storeId) as any[]).map((r) => rowTo(db, r));
}
export function getCollection(db: Database, storeId: number, id: number): Collection | null {
  const r = db.query("SELECT * FROM collections WHERE id = ? AND store_id = ?").get(id, storeId);
  return r ? rowTo(db, r) : null;
}
export function collectionBySlug(db: Database, storeId: number, slug: string): Collection | null {
  const r = db.query("SELECT * FROM collections WHERE store_id = ? AND slug = ?").get(storeId, slug);
  return r ? rowTo(db, r) : null;
}

export type CollectionInput = { nameAr: string; nameEn: string; descAr: string; descEn: string; cover?: string | null; onHome: boolean; launchAt: string | null; hold: boolean; productIds: number[]; slug?: string };

/** Creates or updates; held pieces of a coming collection are hidden now and shown again at launch. */
export function saveCollection(db: Database, storeId: number, id: number | null, c: CollectionInput): number {
  return db.transaction(() => {
    const launch = c.launchAt && !Number.isNaN(Date.parse(c.launchAt)) ? new Date(c.launchAt).toISOString() : null;
    const coming = !!launch && Date.parse(launch) > Date.now();
    const heldBefore = id == null ? [] : (db.query("SELECT product_id FROM collection_products WHERE collection_id = ? AND hold = 1").all(id) as any[]).map((r) => r.product_id as number);
    const ids = [...new Set(c.productIds)].filter((pid) => db.query("SELECT 1 FROM products WHERE id = ? AND store_id = ?").get(pid, storeId));
    if (id == null) {
      const slug = uniqueSlugIn(db, "collections", storeId, c.slug || c.nameEn, "collection");
      const sort = (db.query("SELECT COALESCE(MAX(sort), -1) + 1 n FROM collections WHERE store_id = ?").get(storeId) as any).n;
      id = (db.query("INSERT INTO collections (store_id, slug, name_ar, name_en, desc_ar, desc_en, cover, on_home, sort, launch_at, released) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id")
        .get(storeId, slug, c.nameAr, c.nameEn, c.descAr, c.descEn, c.cover ?? null, c.onHome ? 1 : 0, sort, launch, coming ? 0 : 1) as any).id as number;
    } else {
      const slug = c.slug !== undefined ? uniqueSlugIn(db, "collections", storeId, c.slug || c.nameEn, "collection", id) : null;
      db.query(`UPDATE collections SET name_ar = ?, name_en = ?, desc_ar = ?, desc_en = ?, on_home = ?, launch_at = ?, released = ?${slug ? ", slug = ?" : ""}${c.cover !== undefined ? ", cover = ?" : ""} WHERE id = ? AND store_id = ?`)
        .run(...([c.nameAr, c.nameEn, c.descAr, c.descEn, c.onHome ? 1 : 0, launch, coming ? 0 : 1, ...(slug ? [slug] : []), ...(c.cover !== undefined ? [c.cover] : []), id, storeId] as any[]));
    }
    db.query("DELETE FROM collection_products WHERE collection_id = ?").run(id);
    const ins = db.query("INSERT INTO collection_products (collection_id, product_id, sort, hold) VALUES (?, ?, ?, ?)");
    const holdNow = new Set<number>();
    ids.forEach((pid, i) => {
      const hold = coming && c.hold;
      ins.run(id, pid, i, hold ? 1 : 0);
      if (hold) { holdNow.add(pid); db.query("UPDATE products SET visible = 0 WHERE id = ? AND store_id = ?").run(pid, storeId); }
    });
    // anything this collection was hiding and no longer hides goes back on show
    for (const pid of heldBefore) if (!holdNow.has(pid)) db.query("UPDATE products SET visible = 1 WHERE id = ? AND store_id = ?").run(pid, storeId);
    return id;
  })();
}

export function deleteCollection(db: Database, storeId: number, id: number): void {
  db.transaction(() => {
    // pieces held for a launch that will never come go back on show
    db.query("UPDATE products SET visible = 1 WHERE store_id = ? AND id IN (SELECT product_id FROM collection_products WHERE collection_id = ? AND hold = 1)").run(storeId, id);
    db.query("DELETE FROM collections WHERE id = ? AND store_id = ?").run(id, storeId);
  })();
}

/** Launch time passed: show the held pieces and mark the collection released. Cheap; runs on shop pages. */
/** Everything that happens on its own with time: launches open, unfinished payments and expired holds are cancelled. */
export function tidyStore(db: Database, storeId: number): void {
  releaseDue(db, storeId);
  sweepOrders(db, storeId);
}

export function releaseDue(db: Database, storeId: number): number {
  const due = db.query("SELECT id FROM collections WHERE store_id = ? AND released = 0 AND (launch_at IS NULL OR launch_at <= ?)").all(storeId, new Date().toISOString()) as any[];
  for (const c of due) db.transaction(() => {
    db.query("UPDATE products SET visible = 1 WHERE store_id = ? AND id IN (SELECT product_id FROM collection_products WHERE collection_id = ? AND hold = 1)").run(storeId, c.id);
    db.query("UPDATE collection_products SET hold = 0 WHERE collection_id = ?").run(c.id);
    db.query("UPDATE collections SET released = 1 WHERE id = ?").run(c.id);
  })();
  return due.length;
}

export function addSignup(db: Database, storeId: number, collectionId: number, phone: string): void {
  db.query("INSERT OR IGNORE INTO coming_signups (store_id, collection_id, phone) VALUES (?, ?, ?)").run(storeId, collectionId, phone);
}
export function signups(db: Database, collectionId: number): { phone: string; createdAt: string }[] {
  return (db.query("SELECT phone, created_at FROM coming_signups WHERE collection_id = ? ORDER BY id DESC LIMIT 500").all(collectionId) as any[]).map((r) => ({ phone: r.phone, createdAt: r.created_at }));
}
