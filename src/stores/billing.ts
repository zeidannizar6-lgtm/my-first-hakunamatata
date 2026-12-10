// Plans: how long a client has paid for. When the paid-until day passes, the shop shows the back-soon page.
import type { Database } from "bun:sqlite";
import type { Store } from "../types";
import { localToday } from "../reports/range";

export type Plan = "month" | "year" | "2year" | "trial" | "free";
export const PLANS: { id: Plan; label: string }[] = [
  { id: "month", label: "Monthly" }, { id: "year", label: "Yearly" }, { id: "2year", label: "Two years" },
  { id: "trial", label: "Free trial (14 days)" }, { id: "free", label: "No end date" },
];
export const planLabel = (p: string | undefined) => PLANS.find((x) => x.id === p)?.label ?? "No end date";

/** "2026-01-31" + month → "2026-02-28": the same day next period, or the month's last day. */
export function addPeriod(day: string, p: "month" | "year" | "2year" | "trial"): string {
  const [y, m, d] = day.split("-").map(Number);
  if (p === "trial") return new Date(Date.UTC(y, m - 1, d + 14)).toISOString().slice(0, 10);
  const months = p === "month" ? 1 : p === "year" ? 12 : 24;
  const ty = y + Math.floor((m - 1 + months) / 12), tm = (m - 1 + months) % 12;
  const last = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return `${ty}-${String(tm + 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

export const isExpired = (st: Pick<Store, "paidUntil">, today = localToday()) => !!st.paidUntil && st.paidUntil < today;
/** Shoppers can use the shop: not paused by the operator and the plan hasn't run out. */
export const isOpen = (st: Pick<Store, "status" | "paidUntil">) => st.status !== "paused" && !isExpired(st);
export function daysLeft(st: Pick<Store, "paidUntil">, today = localToday()): number | null {
  if (!st.paidUntil) return null;
  return Math.round((Date.parse(st.paidUntil) - Date.parse(today)) / 86400000);
}

export function initialPaidUntil(plan: Plan): string | null {
  return plan === "free" ? null : addPeriod(localToday(), plan);
}

export type Renewal = { period: "month" | "year" | "2year" | "date" | "none"; until?: string; amount?: number; note?: string };

/** Extends from the later of today and the current end date, records the payment, returns the new end date. */
export function renew(db: Database, storeId: number, r: Renewal): string | null {
  const cur = (db.query("SELECT paid_until FROM stores WHERE id = ?").get(storeId) as any)?.paid_until as string | null;
  const today = localToday();
  let until: string | null;
  if (r.period === "none") until = null;
  else if (r.period === "date") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.until ?? "")) throw new Error("bad date");
    until = r.until!;
  } else until = addPeriod(cur && cur > today ? cur : today, r.period);
  const plan = r.period === "none" ? "free" : r.period === "date" ? undefined : r.period;
  db.transaction(() => {
    db.query("UPDATE stores SET paid_until = ?, plan = COALESCE(?, plan) WHERE id = ?").run(until, plan ?? null, storeId);
    if (r.amount || r.note || r.period !== "date") {
      db.query("INSERT INTO store_payments (store_id, amount, period, paid_until, note) VALUES (?, ?, ?, ?, ?)")
        .run(storeId, Math.max(0, Math.round(r.amount ?? 0)), r.period, until, (r.note ?? "").slice(0, 200));
    }
  })();
  return until;
}

export type Payment = { amount: number; period: string; paidUntil: string | null; note: string; createdAt: string };
export function payments(db: Database, storeId: number): Payment[] {
  return (db.query("SELECT * FROM store_payments WHERE store_id = ? ORDER BY id DESC LIMIT 50").all(storeId) as any[])
    .map((r) => ({ amount: r.amount, period: r.period, paidUntil: r.paid_until, note: r.note, createdAt: r.created_at }));
}
