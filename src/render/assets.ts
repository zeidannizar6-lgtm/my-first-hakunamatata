import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const PUBLIC_DIR = join(import.meta.dir, "..", "..", "public");
const FILES = ["app.css", "app.js", "admin.css", "admin.js"];
let cached: { key: string; v: string } | null = null;

/** Short hash of the CSS/JS files so browsers fetch new versions after an update. */
export function assetVersion(): string {
  const key = FILES.map((f) => { try { return statSync(join(PUBLIC_DIR, f)).mtimeMs; } catch { return 0; } }).join("|");
  if (cached?.key === key) return cached.v;
  const h = createHash("sha1");
  for (const f of FILES) { try { h.update(readFileSync(join(PUBLIC_DIR, f))); } catch {} }
  cached = { key, v: h.digest("hex").slice(0, 10) };
  return cached.v;
}
