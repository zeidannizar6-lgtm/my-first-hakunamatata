import type { Database } from "bun:sqlite";
import type { Locale, Store } from "../types";

export type Ctx = {
  db: Database;
  req: Request;
  url: URL;
  store: Store;
  locale: Locale;
  params: Record<string, string>;
  /** Absolute origin for links shared outside the site (WhatsApp, Open Graph). */
  origin: string;
};

export function redirect(to: string, status = 303, headers: Record<string, string> = {}): Response {
  return new Response(null, { status, headers: { location: to, ...headers } });
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8" } });
}

export async function readForm(req: Request): Promise<FormData | null> {
  try {
    return await req.formData();
  } catch {
    return null;
  }
}

export function str(form: FormData, key: string, max = 2000): string {
  const v = form.get(key);
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}
