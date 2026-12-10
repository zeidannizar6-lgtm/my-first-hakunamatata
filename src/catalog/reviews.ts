import { COUNTS } from "../orders/sale";
// Customer reviews: stars and words on a piece. The owner approves them (or turns on auto-approve).
// A phone number is optional and never shown; when it bought this piece, the review says "Verified buyer".
import type { Database } from "bun:sqlite";

export type Review = { id: number; productId: number; name: string; rating: number; body: string; verified: boolean; status: "pending" | "approved" | "hidden"; featured: boolean; createdAt: string; phone: string };
const rowTo = (r: any): Review => ({ id: r.id, productId: r.product_id, name: r.name, rating: r.rating, body: r.body, verified: !!r.verified, status: r.status, featured: !!r.featured, createdAt: r.created_at, phone: r.phone });

export function addReview(db: Database, storeId: number, productId: number, r: { name: string; rating: number; body: string; phone: string | null; approve: boolean }): number {
  const verified = r.phone ? !!db.query(`SELECT 1 FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.store_id = ? AND o.phone = ? AND i.product_id = ? AND ${COUNTS('o')}`).get(storeId, r.phone, productId) : false;
  return (db.query("INSERT INTO reviews (store_id, product_id, name, rating, body, phone, verified, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id")
    .get(storeId, productId, r.name.slice(0, 60), r.rating, r.body.slice(0, 1500), r.phone ?? "", verified ? 1 : 0, r.approve ? "approved" : "pending") as any).id;
}

export function approvedReviews(db: Database, storeId: number, productId: number, limit = 30): Review[] {
  return (db.query("SELECT * FROM reviews WHERE store_id = ? AND product_id = ? AND status = 'approved' ORDER BY featured DESC, id DESC LIMIT ?").all(storeId, productId, limit) as any[]).map(rowTo);
}
export function ratingSummary(db: Database, storeId: number, productId: number): { avg: number; count: number } {
  const r = db.query("SELECT AVG(rating) avg, COUNT(*) n FROM reviews WHERE store_id = ? AND product_id = ? AND status = 'approved'").get(storeId, productId) as any;
  return { avg: r.avg ?? 0, count: r.n };
}
/** For the home page: the owner's favourites, or else recent 4–5 star reviews. */
export function homeReviews(db: Database, storeId: number, limit = 6): (Review & { productNameAr: string; productNameEn: string })[] {
  const q = (where: string) => (db.query(`SELECT r.*, p.name_ar, p.name_en FROM reviews r JOIN products p ON p.id = r.product_id WHERE r.store_id = ? AND r.status = 'approved' AND p.visible = 1 AND ${where} ORDER BY r.id DESC LIMIT ?`).all(storeId, limit) as any[]);
  const rows = q("r.featured = 1");
  const list = rows.length ? rows : q("r.rating >= 4 AND length(r.body) >= 10");
  return list.map((r) => ({ ...rowTo(r), productNameAr: r.name_ar, productNameEn: r.name_en }));
}
export function listReviews(db: Database, storeId: number, status: string): (Review & { productNameAr: string; productNameEn: string })[] {
  return (db.query("SELECT r.*, p.name_ar, p.name_en FROM reviews r JOIN products p ON p.id = r.product_id WHERE r.store_id = ? AND r.status = ? ORDER BY r.id DESC LIMIT 300").all(storeId, status) as any[])
    .map((r) => ({ ...rowTo(r), productNameAr: r.name_ar, productNameEn: r.name_en }));
}
export function pendingReviewCount(db: Database, storeId: number): number {
  return (db.query("SELECT COUNT(*) n FROM reviews WHERE store_id = ? AND status = 'pending'").get(storeId) as any).n;
}
export function reviewAction(db: Database, storeId: number, id: number, action: string): void {
  const sql: Record<string, string> = {
    approve: "UPDATE reviews SET status = 'approved' WHERE id = ? AND store_id = ?",
    hide: "UPDATE reviews SET status = 'hidden', featured = 0 WHERE id = ? AND store_id = ?",
    feature: "UPDATE reviews SET featured = 1, status = 'approved' WHERE id = ? AND store_id = ?",
    unfeature: "UPDATE reviews SET featured = 0 WHERE id = ? AND store_id = ?",
    delete: "DELETE FROM reviews WHERE id = ? AND store_id = ?",
  };
  if (sql[action]) db.query(sql[action]).run(id, storeId);
}
