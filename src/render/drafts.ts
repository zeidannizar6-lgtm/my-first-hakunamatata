import { randomBytes } from "node:crypto";
import type { Theme } from "../types";

/** Unsaved designs for the phone preview: kept in memory for a short while, never saved. */
export type Draft = { theme: Theme; name: string | null; settings: Record<string, unknown> | null };
type Entry = Draft & { storeId: number; at: number };

const TTL = 30 * 60 * 1000;
const MAX = 400;
const drafts = new Map<string, Entry>();

export function putDraft(storeId: number, d: Draft): string {
  const now = Date.now();
  for (const [k, v] of drafts) if (now - v.at > TTL) drafts.delete(k);
  while (drafts.size >= MAX) drafts.delete(drafts.keys().next().value!);
  const token = randomBytes(12).toString("hex");
  drafts.set(token, { ...d, storeId, at: now });
  return token;
}

/** The draft for this shop, if the code is real, fresh and belongs to it. */
export function draftFor(storeId: number, token: string | null): Draft | null {
  if (!token || !/^[a-f0-9]{24}$/.test(token)) return null;
  const e = drafts.get(token);
  if (!e || e.storeId !== storeId || Date.now() - e.at > TTL) return null;
  return e;
}
