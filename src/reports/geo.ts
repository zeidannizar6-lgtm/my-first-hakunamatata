// Which country an IP address belongs to, from small lists shipped with the code (no outside service).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

type Table = { starts: BigUint64Array; ends: BigUint64Array; cc: string[] };
const tables: Partial<Record<4 | 6, Table | null>> = {};

function load(kind: 4 | 6): Table | null {
  if (kind in tables) return tables[kind]!;
  try {
    const buf = gunzipSync(readFileSync(join(import.meta.dir, "geo", `ip${kind}-country.bin.gz`)));
    const size = kind === 4 ? 10 : 18, n = buf.length / size, view = new DataView(buf.buffer, buf.byteOffset, buf.length);
    const t: Table = { starts: new BigUint64Array(n), ends: new BigUint64Array(n), cc: new Array(n) };
    for (let i = 0; i < n; i++) {
      const o = i * size;
      if (kind === 4) { t.starts[i] = BigInt(view.getUint32(o)); t.ends[i] = BigInt(view.getUint32(o + 4)); }
      else { t.starts[i] = view.getBigUint64(o); t.ends[i] = view.getBigUint64(o + 8); }
      t.cc[i] = String.fromCharCode(buf[o + size - 2], buf[o + size - 1]);
    }
    return (tables[kind] = t);
  } catch (e) {
    console.error("Country lookup unavailable:", (e as Error).message);
    return (tables[kind] = null);
  }
}

function ipNumber(ip: string): { kind: 4 | 6; n: bigint } | null {
  const v4 = ip.replace(/^::ffff:/i, "").match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const p = v4.slice(1).map(Number);
    return p.every((x) => x < 256) ? { kind: 4, n: BigInt(((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3]) } : null;
  }
  if (!ip.includes(":")) return null;
  let [head, tail] = ip.split("::");
  const h = head ? head.split(":") : [], t = tail !== undefined && tail ? tail.split(":") : [];
  const groups = tail !== undefined ? [...h, ...Array(8 - h.length - t.length).fill("0"), ...t] : h;
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/i.test(g))) return null;
  return { kind: 6, n: groups.slice(0, 4).reduce((a, g) => (a << 16n) + BigInt(parseInt(g, 16)), 0n) };
}

/** Two-letter country code (e.g. "PS"), or "" when unknown (local addresses, bad input). */
export function countryOf(ip: string): string {
  const x = ipNumber(ip.trim());
  if (!x) return "";
  const t = load(x.kind);
  if (!t) return "";
  let lo = 0, hi = t.starts.length - 1, at = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (t.starts[mid] <= x.n) { at = mid; lo = mid + 1; } else hi = mid - 1; }
  return at >= 0 && x.n <= t.ends[at] ? t.cc[at] : "";
}
