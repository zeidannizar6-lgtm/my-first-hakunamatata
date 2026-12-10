import type { Database } from "bun:sqlite";
import type { Store } from "../types";
import { getSession, type SessionInfo } from "./session";

function redirect(to: string): Response {
  return new Response(null, { status: 302, headers: { location: to } });
}

export function isStaff(s: SessionInfo): boolean {
  return s.user.role === "owner" && s.user.access === "staff";
}

/** Owner of this store (full access), or an operator impersonating this store. Staff are sent to their products page. */
export function requireOwner(db: Database, req: Request, store: Store): SessionInfo | Response {
  const s = getSession(db, req);
  if (!s) return redirect("/admin/login");
  if (s.user.role === "owner" && s.user.storeId === store.id) return isStaff(s) ? redirect("/admin/products") : s;
  if (s.user.role === "operator" && s.impersonatedStoreId === store.id) return s;
  return redirect("/admin/login");
}

/** Anyone who works on this store: the owner, a staff login, or an impersonating operator. */
export function requireTeam(db: Database, req: Request, store: Store): SessionInfo | Response {
  const s = getSession(db, req);
  if (!s) return redirect("/admin/login");
  if (s.user.role === "owner" && s.user.storeId === store.id) return s;
  if (s.user.role === "operator" && s.impersonatedStoreId === store.id) return s;
  return redirect("/admin/login");
}

export function requireOperator(db: Database, req: Request): SessionInfo | Response {
  const s = getSession(db, req);
  if (!s || s.user.role !== "operator" || s.impersonatedStoreId) return redirect("/login");
  return s;
}

export type StaffPerm = "orders" | "sell";
/** Owners and operators can do everything; staff only what the owner allowed. */
export function can(s: SessionInfo, perm: StaffPerm): boolean {
  return !isStaff(s) || !!s.user.perms?.includes(perm);
}
/** Team member allowed to do `perm`. Staff without it go back to their products page. */
export function requirePerm(perm: StaffPerm) {
  return (db: Database, req: Request, store: Store): SessionInfo | Response => {
    const s = requireTeam(db, req, store);
    if (s instanceof Response) return s;
    return can(s, perm) ? s : redirect("/admin/products");
  };
}
