import type { Database } from "bun:sqlite";
import type { Locale } from "../types";

export type Zone = { id: number; storeId: number; cityAr: string; cityEn: string; fee: number };

export function listZones(db: Database, storeId: number): Zone[] {
  return (db.query("SELECT * FROM delivery_zones WHERE store_id = ? ORDER BY fee, id").all(storeId) as any[]).map((z) => ({
    id: z.id, storeId: z.store_id, cityAr: z.city_ar, cityEn: z.city_en, fee: z.fee,
  }));
}

export function getZone(db: Database, storeId: number, id: number): Zone | null {
  return listZones(db, storeId).find((z) => z.id === id) ?? null;
}

export function createZone(db: Database, storeId: number, z: { cityAr: string; cityEn: string; fee: number }): number {
  return (db.query("INSERT INTO delivery_zones (store_id, city_ar, city_en, fee) VALUES (?, ?, ?, ?) RETURNING id")
    .get(storeId, z.cityAr.trim(), z.cityEn.trim(), Math.max(0, Math.round(z.fee))) as any).id;
}

/** Replace all zones of a store (settings editor). */
export function replaceZones(db: Database, storeId: number, zones: { cityAr: string; cityEn: string; fee: number }[]): void {
  db.transaction(() => {
    db.query("DELETE FROM delivery_zones WHERE store_id = ?").run(storeId);
    for (const z of zones) if (z.cityAr.trim() || z.cityEn.trim()) createZone(db, storeId, z);
  })();
}

export function zoneName(z: { cityAr: string; cityEn: string }, l: Locale): string {
  return l === "en" ? z.cityEn || z.cityAr : z.cityAr || z.cityEn;
}

export const DEFAULT_ZONES = [
  { cityAr: "الخليل", cityEn: "Hebron", fee: 2000 },
  { cityAr: "بيت لحم", cityEn: "Bethlehem", fee: 2000 },
  { cityAr: "رام الله والبيرة", cityEn: "Ramallah & Al-Bireh", fee: 2500 },
  { cityAr: "نابلس", cityEn: "Nablus", fee: 2500 },
  { cityAr: "جنين", cityEn: "Jenin", fee: 3000 },
  { cityAr: "القدس", cityEn: "Jerusalem", fee: 3000 },
  { cityAr: "الداخل (أراضي 48)", cityEn: "Inside 1948 areas", fee: 7000 },
];
