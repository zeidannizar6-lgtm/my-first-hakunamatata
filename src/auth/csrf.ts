import { timingSafeEqual } from "node:crypto";

export function checkCsrf(session: { csrf: string }, form: FormData): boolean {
  const sent = form.get("_csrf");
  if (typeof sent !== "string" || sent.length !== session.csrf.length) return false;
  return timingSafeEqual(Buffer.from(sent), Buffer.from(session.csrf));
}
