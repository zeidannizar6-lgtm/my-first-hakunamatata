import { cleanRules } from "./rules";
import { behindCloudflare, isCloudflareIp } from "../auth/client-ip";
import { cleanBlocks } from "../catalog/site-pages";
import { withActor } from "../catalog/stock-log";
// Store management for the operator: copy a store as a template, move a whole store to another
// server (download one file, upload it there), pause and delete.
// Copying is "export, then import", so both use the same code and the same checks.
import type { Database } from "bun:sqlite";
import { copyFileSync, readFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { resolve4 } from "node:dns/promises";
import { uploadDir } from "../catalog/images";
import { dropBufferedVisits } from "../reports/visits";
import { sanitizeTheme } from "../render/theme";
import { DEFAULT_SETTINGS, type Theme } from "../types";

export type Parts = {
  design: boolean; // colours, fonts, logo, icons, layout choices
  pages: boolean; // page texts and page photos (banner, about, lookbook...)
  catalog: boolean; // sections, products, sizes, stock, photos
  zones: boolean; // delivery areas and fees
  codes: boolean; // discount codes
  contact: boolean; // phone, WhatsApp, Instagram, address, hours, map
  alerts: boolean; // order alert tokens (secret)
  history: boolean; // orders, messages, restock requests, visitor counts, AI keys
  team: boolean; // owner and staff logins
  domains: boolean;
};
/** For a new client: the look and the catalogue, nothing that belongs to the original shop's owner. */
export const TEMPLATE_PARTS: Parts = { design: true, pages: true, catalog: true, zones: true, codes: true, contact: false, alerts: false, history: false, team: false, domains: false };
/** Moving the same store to another server: everything. */
export const MOVE_PARTS: Parts = { design: true, pages: true, catalog: true, zones: true, codes: true, contact: true, alerts: true, history: true, team: true, domains: true };

export class PackageError extends Error {}

type Row = Record<string, unknown>;
export type StorePackage = {
  format: "storefront-store";
  version: 1;
  exportedAt: string;
  source: { slug: string; name: string };
  parts: Parts;
  store: { name: string; defaultLocale: string; theme: Row; settings: Row; plan?: string; paidUntil?: string | null; pageLimit?: number };
  categories: Row[]; products: Row[]; variants: Row[]; images: Row[]; zones: Row[]; pages: Row[]; codes: Row[];
  orders: Row[]; orderItems: Row[]; messages: Row[]; restock: Row[]; visits: Row[]; aiKeys: Row[];
  /** Moves only (missing in older files). */
  stockLog?: Row[]; payments?: Row[];
  /** The owner's own pages (missing in older files). */
  sitePages?: Row[];
  /** Collections (with the catalogue); reviews and launch sign-ups (history only). */
  collections?: Row[]; reviews?: Row[]; comingSignups?: Row[]; credits?: Row[]; giftCards?: Row[]; giftLedger?: Row[];
  users: Row[]; domains: string[];
  /** Photos and font files, path inside the store's folder → bytes (or a file on this server, while exporting). */
  files: Record<string, Uint8Array | FileRef>;
};

/** A photo still on this server's disk: read only when the download streams, so big stores don't fill memory. */
export class FileRef {
  constructor(readonly path: string, readonly size: number) {}
}

const MAGIC = "STOREFRONT-PACKAGE-1\n";

/** The download: a short text header, the store's data as JSON, then every photo's raw bytes one after another.
 *  Streamed one photo at a time, so a big store never has to fit in memory. */
export function encodePackage(pkg: StorePackage): ReadableStream<Uint8Array> {
  const index: Record<string, [number, number]> = {};
  const entries = Object.entries(pkg.files);
  let offset = 0;
  for (const [name, f] of entries) {
    const size = f instanceof FileRef ? f.size : f.byteLength;
    index[name] = [offset, size];
    offset += size;
  }
  const enc = new TextEncoder();
  const header = enc.encode(JSON.stringify({ ...pkg, files: index }));
  const queue: (() => Uint8Array)[] = [() => enc.encode(`${MAGIC}${header.byteLength}\n`), () => header,
    ...entries.map(([, f]) => () => {
      if (!(f instanceof FileRef)) return f;
      const bytes = readFileSync(f.path);
      if (bytes.byteLength !== f.size) throw new Error(`A photo changed while the store was downloading: ${f.path}`);
      return bytes;
    })];
  return new ReadableStream({
    pull(c) {
      const next = queue.shift();
      if (next) c.enqueue(next()); else c.close();
    },
  });
}

export function decodePackage(bytes: Uint8Array): StorePackage {
  const bad = () => new PackageError("This file isn't a store package from this system.");
  const td = new TextDecoder();
  if (td.decode(bytes.subarray(0, MAGIC.length)) !== MAGIC) throw bad();
  const nl = bytes.indexOf(10, MAGIC.length);
  const len = Number(td.decode(bytes.subarray(MAGIC.length, nl)));
  if (nl < 0 || !Number.isSafeInteger(len) || len <= 0 || nl + 1 + len > bytes.length) throw new PackageError("The store package is damaged or incomplete.");
  let head: any;
  try { head = JSON.parse(td.decode(bytes.subarray(nl + 1, nl + 1 + len))); } catch { throw new PackageError("The store package is damaged or incomplete."); }
  const start = nl + 1 + len;
  const files: Record<string, Uint8Array> = {};
  for (const [name, pos] of Object.entries((head?.files ?? {}) as Record<string, [number, number]>)) {
    const [o, l] = Array.isArray(pos) ? pos : [NaN, NaN];
    if (!Number.isSafeInteger(o) || !Number.isSafeInteger(l) || o < 0 || l < 0 || start + o + l > bytes.length) throw new PackageError("The store package is damaged or incomplete.");
    files[name] = bytes.subarray(start + o, start + o + l);
  }
  return { ...head, files };
}

const SAFE_REL = /^[\w-]+(\/[\w-]+)?(\.(mp4|webm))?$/;
const CONTACT_KEYS = ["whatsapp", "phone", "instagram", "facebook", "tiktok", "snapchat", "addressAr", "addressEn", "mapUrl", "hoursAr", "hoursEn", "mapQuery"];
const ALERT_KEYS = ["alertTelegramToken", "alertTelegramChat", "alertWhatsappPhone", "alertWhatsappKey", "alertWebhook"];
const PAGE_IMAGE_KEYS = ["hero_image", "hero2_image", "hero3_image", "about_image", "lookbook_image", "service_image", "store_banner", "sales_banner", "contact_banner", "hero_video", "store_video", "sales_video", "contact_video"];

const all = (db: Database, sql: string, ...args: unknown[]) => db.query(sql).all(...(args as any[])) as Row[];
const strip = (r: Row, ...keys: string[]) => { const c = { ...r }; for (const k of keys) delete c[k]; return c; };
/** "12/abc" → "abc": paths are stored with the store id in front. */
const rel = (storeId: number, p: unknown) => (typeof p === "string" && p.startsWith(`${storeId}/`) ? p.slice(String(storeId).length + 1) : null);

export function exportStore(db: Database, storeId: number, parts: Parts): StorePackage {
  const s = db.query("SELECT * FROM stores WHERE id = ?").get(storeId) as any;
  if (!s) throw new PackageError("Store not found.");
  const theme = JSON.parse(s.theme_json || "{}");
  const settings = JSON.parse(s.settings_json || "{}");
  const used = new Set<string>(); // file name prefixes inside the store's folder
  const use = (p: unknown) => { const r = rel(storeId, p); if (r) used.add(r); return r; };

  const pkgTheme: Row = {};
  if (parts.design) {
    Object.assign(pkgTheme, theme);
    for (const k of ["logoPath", "faviconPath", "sharePath"]) pkgTheme[k] = theme[k] ? use(theme[k]) : null;
    pkgTheme.customFonts = (theme.customFonts ?? []).map((f: any) => ({ ...f, file: use(f.file) }));
    pkgTheme.sectionStyles = Object.fromEntries(Object.entries((theme.sectionStyles ?? {}) as Record<string, any>).map(([k, v]) => [k, { ...v, media: v?.media ? use(v.media) : null }]));
  }
  const pkgSettings: Row = {};
  for (const k of [...(parts.contact ? CONTACT_KEYS : []), ...(parts.alerts ? ALERT_KEYS : [])]) if (settings[k] !== undefined) pkgSettings[k] = settings[k];
  if (parts.contact) pkgSettings.aiEnabled = !!settings.aiEnabled;
  if (parts.design) Object.assign(pkgSettings, cleanRules(settings));

  const products = parts.catalog ? all(db, "SELECT * FROM products WHERE store_id = ? ORDER BY id", storeId) : [];
  const pids = products.map((p) => p.id);
  const inProducts = pids.length ? `(${pids.join(",")})` : "(NULL)";
  const images = parts.catalog ? all(db, `SELECT * FROM images WHERE product_id IN ${inProducts} ORDER BY id`).map((i) => ({ ...i, path_base: use(i.path_base) })) : [];
  const pages = parts.pages ? all(db, "SELECT key, value_ar, value_en FROM page_content WHERE store_id = ?", storeId).map((p) =>
    PAGE_IMAGE_KEYS.includes(p.key as string) ? { ...p, value_ar: p.value_ar ? use(p.value_ar) ?? "" : "", value_en: p.value_en ? use(p.value_en) ?? "" : "" } : p) : [];
  const orders = parts.history ? all(db, "SELECT * FROM orders WHERE store_id = ? ORDER BY id", storeId) : [];
  const oids = orders.map((o) => o.id);

  const sitePages = parts.pages ? all(db, "SELECT slug, title_ar, title_en, blocks_json, in_menu, in_footer, visible, sort FROM site_pages WHERE store_id = ? ORDER BY sort, id", storeId).map((p) => ({
      ...p, blocks_json: JSON.stringify((JSON.parse(String(p.blocks_json || "[]")) as any[]).map((b) => ({ ...b, media: b?.media ? use(b.media) : null, medias: Array.isArray(b?.medias) ? b.medias.map((m: unknown) => use(m)).filter(Boolean) : undefined }))),
    })) : [];
  const collections = parts.catalog ? all(db, "SELECT * FROM collections WHERE store_id = ? ORDER BY sort, id", storeId).map((c) => ({
      ...strip(c, "store_id"), cover: c.cover ? use(c.cover) : null,
      products: all(db, "SELECT product_id, sort, hold FROM collection_products WHERE collection_id = ? ORDER BY sort", c.id),
    })) : [];
  const files: Record<string, FileRef> = {};
  const root = join(uploadDir(), String(storeId));
  const walk = (dir: string, prefix: string) => {
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const name = prefix + e.name;
      if (e.isDirectory()) walk(join(dir, e.name), name + "/");
      else if ([...used].some((u) => name === u || name.startsWith(u + "-"))) { const full = join(dir, e.name); files[name] = new FileRef(full, statSync(full).size); }
    }
  };
  walk(root, "");

  return {
    format: "storefront-store", version: 1, exportedAt: new Date().toISOString(),
    source: { slug: s.slug, name: s.name }, parts,
    store: { name: s.name, defaultLocale: s.default_locale, theme: pkgTheme, settings: pkgSettings, ...(parts.history ? { plan: s.plan, paidUntil: s.paid_until, pageLimit: s.page_limit } : {}) },
    categories: parts.catalog ? all(db, "SELECT * FROM categories WHERE store_id = ? ORDER BY id", storeId) : [],
    products, variants: parts.catalog ? all(db, `SELECT * FROM variants WHERE product_id IN ${inProducts} ORDER BY id`) : [], images,
    zones: parts.zones || parts.history ? all(db, "SELECT * FROM delivery_zones WHERE store_id = ? ORDER BY id", storeId) : [],
    pages, codes: parts.codes ? all(db, "SELECT * FROM discount_codes WHERE store_id = ? ORDER BY id", storeId) : [],
    orders, orderItems: oids.length ? all(db, `SELECT * FROM order_items WHERE order_id IN (${oids.join(",")}) ORDER BY id`) : [],
    messages: parts.history ? all(db, "SELECT * FROM messages WHERE store_id = ? ORDER BY id", storeId) : [],
    restock: parts.history ? all(db, "SELECT * FROM restock_requests WHERE store_id = ? ORDER BY id", storeId) : [],
    visits: parts.history ? all(db, "SELECT * FROM visit_stats WHERE store_id = ? AND demo = 0", storeId) : [],
    aiKeys: parts.history ? all(db, "SELECT * FROM ai_keys WHERE store_id = ?", storeId) : [],
    users: parts.team ? all(db, "SELECT email, password_hash, role, access, perms FROM users WHERE store_id = ? ORDER BY id", storeId) : [],
    sitePages,
    collections,
    reviews: parts.history && parts.catalog ? all(db, "SELECT * FROM reviews WHERE store_id = ? ORDER BY id", storeId) : [],
    credits: parts.history ? all(db, "SELECT * FROM credit_ledger WHERE store_id = ? ORDER BY id", storeId) : [],
    giftCards: parts.history ? all(db, "SELECT * FROM gift_cards WHERE store_id = ? ORDER BY id", storeId) : [],
    giftLedger: parts.history ? all(db, "SELECT * FROM gift_card_ledger WHERE store_id = ? ORDER BY id", storeId) : [],
    comingSignups: parts.history && parts.catalog ? all(db, "SELECT * FROM coming_signups WHERE store_id = ? ORDER BY id", storeId) : [],
    stockLog: parts.history ? all(db, "SELECT * FROM stock_log WHERE store_id = ? ORDER BY id", storeId) : [],
    payments: parts.history ? all(db, "SELECT * FROM store_payments WHERE store_id = ? ORDER BY id", storeId) : [],
    domains: parts.domains ? (all(db, "SELECT domain FROM store_domains WHERE store_id = ?", storeId) as any[]).map((d) => d.domain) : [],
    files,
  };
}

export type ImportOptions = {
  slug: string;
  name: string;
  defaultLocale?: string;
  /** Owner login for the new store; required when the package carries no logins. */
  ownerEmail?: string;
  passwordHash?: string;
  /** Leave out parts of the package. */
  parts?: Partial<Parts>;
};

/** Inserts a row, keeping only columns this database has (packages from older or newer versions still load). */
function insert(db: Database, table: string, row: Row): number {
  const cols = new Set((db.query(`PRAGMA table_info(${table})`).all() as any[]).map((c) => c.name));
  const keys = Object.keys(row).filter((k) => cols.has(k) && k !== "id");
  const r = db.query(`INSERT INTO ${table} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")}) RETURNING rowid AS id`).get(...(keys.map((k) => row[k]) as any[])) as any;
  return r.id;
}

export function validatePackage(pkg: unknown): asserts pkg is StorePackage {
  const p = pkg as StorePackage;
  if (!p || typeof p !== "object" || p.format !== "storefront-store" || p.version !== 1 || !p.store || typeof p.files !== "object") {
    throw new PackageError("This file isn't a store package from this system.");
  }
  for (const k of ["categories", "products", "variants", "images", "zones", "pages", "codes", "orders", "orderItems", "messages", "restock", "visits", "aiKeys", "users", "domains"] as const) {
    if (!Array.isArray(p[k])) throw new PackageError("The store package is damaged or incomplete.");
  }
  for (const v of Object.values(p.files)) if (!(v instanceof Uint8Array) && !(v instanceof FileRef)) throw new PackageError("The store package is damaged or incomplete.");
  for (const name of Object.keys(p.files)) if (!/^[\w-]+(\/[\w-]+)?\.(webp|png|jpg|woff2|woff|ttf|otf|mp4|webm)$/.test(name)) throw new PackageError("The store package contains a file that isn't allowed.");
  // every path stays inside the new store's own folder
  const SAFE = /^[\w-]+(\/[\w-]+)?(\.(woff2|woff|ttf|otf|mp4|webm))?$/;
  const bad = (v: unknown) => v != null && v !== "" && (typeof v !== "string" || !SAFE.test(v));
  const t = (p.store.theme ?? {}) as any;
  if ([t.logoPath, t.faviconPath, t.sharePath, ...((t.customFonts as any[]) ?? []).map((x) => x?.file), ...Object.values((t.sectionStyles ?? {}) as Record<string, any>).map((x) => x?.media)].some(bad)
    || p.images.some((i) => bad(i.path_base))
    || p.pages.some((x) => PAGE_IMAGE_KEYS.includes(x.key as string) && (bad(x.value_ar) || bad(x.value_en)))) {
    throw new PackageError("The store package contains a photo path that isn't allowed.");
  }
  // logins in a package can only be shop logins, never a platform operator
  if (p.users.some((u) => u.role !== "owner" || typeof u.email !== "string" || typeof u.password_hash !== "string")) {
    throw new PackageError("The store package contains a login that isn't allowed.");
  }
}

export function importPackage(db: Database, pkg: StorePackage, opts: ImportOptions): number {
  validatePackage(pkg);
  const want = { ...pkg.parts, ...opts.parts };
  const on = (k: keyof Parts) => !!(pkg.parts[k] && want[k]);
  const slug = opts.slug.toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(slug) || ["admin", "www", "api"].includes(slug)) throw new PackageError("The short id must be 2-40 lowercase letters, numbers or dashes.");
  if (db.query("SELECT 1 FROM stores WHERE slug = ?").get(slug)) throw new PackageError(`The short id "${slug}" is already used.`);
  const users = on("team") ? pkg.users : [];
  for (const u of users) if (db.query("SELECT 1 FROM users WHERE email = ?").get(u.email as string)) throw new PackageError(`The login ${u.email} is already used on this server.`);
  for (const d of on("domains") ? pkg.domains : []) if (db.query("SELECT 1 FROM store_domains WHERE domain = ?").get(d)) throw new PackageError(`The domain ${d} is already used by another store on this server.`);
  if (!users.some((u) => u.access === "full" && u.role === "owner")) {
    if (!opts.ownerEmail || !opts.passwordHash) throw new PackageError("Add an owner email and password for the new store.");
    if (db.query("SELECT 1 FROM users WHERE email = ?").get(opts.ownerEmail)) throw new PackageError("That owner email is already used by another account.");
  }

  const newId = withActor(db, { label: "Store setup", reason: `Copied from ${pkg.source.name || "a store file"}` }, () => {
    const id = (db.query("INSERT INTO stores (slug, name, default_locale, theme_json, settings_json) VALUES (?, ?, ?, '{}', '{}') RETURNING id")
      .get(slug, opts.name, (opts.defaultLocale ?? pkg.store.defaultLocale) === "en" ? "en" : "ar") as any).id as number;
    const path = (r: unknown) => (typeof r === "string" && r ? `${id}/${r}` : null);
    // design
    let theme: Row = {};
    if (on("design")) {
      const t = pkg.store.theme;
      theme = { ...t, logoPath: path(t.logoPath), faviconPath: path(t.faviconPath), sharePath: path(t.sharePath),
        customFonts: ((t.customFonts as any[]) ?? []).map((f) => ({ ...f, file: path(f.file) })),
        sectionStyles: Object.fromEntries(Object.entries((t.sectionStyles ?? {}) as Record<string, any>).map(([k, v]) => [k, { ...v, media: path(v?.media) }])) };
    }
    const settings: Row = { ...DEFAULT_SETTINGS };
    for (const [k, v] of Object.entries(pkg.store.settings)) {
      if ((CONTACT_KEYS.includes(k) || k === "aiEnabled") && on("contact")) settings[k] = v;
      if (ALERT_KEYS.includes(k) && on("alerts")) settings[k] = v;
    }
    if (on("design")) Object.assign(settings, cleanRules(pkg.store.settings));
    db.query("UPDATE stores SET theme_json = ?, settings_json = ? WHERE id = ?").run(JSON.stringify(sanitizeTheme(theme as Partial<Theme>)), JSON.stringify(settings), id);
    if (on("history") && pkg.store.plan) {
      const until = typeof pkg.store.paidUntil === "string" && /^\d{4}-\d{2}-\d{2}$/.test(pkg.store.paidUntil) ? pkg.store.paidUntil : null;
      db.query("UPDATE stores SET plan = ?, paid_until = ?, page_limit = ? WHERE id = ?").run(String(pkg.store.plan).slice(0, 10), until, [10, 20, 50, 100].includes(Number(pkg.store.pageLimit)) ? Number(pkg.store.pageLimit) : 10, id);
    }
    // catalogue
    const cat = new Map<unknown, number>(), prod = new Map<unknown, number>(), vari = new Map<unknown, number>(), zone = new Map<unknown, number>();
    if (on("catalog")) {
      for (const c of pkg.categories) cat.set(c.id, insert(db, "categories", { ...strip(c, "store_id"), store_id: id }));
      for (const p of pkg.products) prod.set(p.id, insert(db, "products", { ...strip(p, "store_id"), store_id: id, category_id: p.category_id == null ? null : cat.get(p.category_id) ?? null, pairs: "[]" }));
      for (const p of pkg.products) {
        const pairs = (JSON.parse((p.pairs as string) || "[]") as unknown[]).map((x) => prod.get(x)).filter((x) => x != null);
        db.query("UPDATE products SET pairs = ? WHERE id = ?").run(JSON.stringify(pairs), prod.get(p.id)!);
      }
      for (const v of pkg.variants) if (prod.has(v.product_id)) vari.set(v.id, insert(db, "variants", { ...v, product_id: prod.get(v.product_id) }));
      for (const im of pkg.images) if (prod.has(im.product_id) && im.path_base) insert(db, "images", { ...im, product_id: prod.get(im.product_id), path_base: path(im.path_base) });
    }
    if (on("zones") || on("history")) for (const z of pkg.zones) zone.set(z.id, insert(db, "delivery_zones", { ...strip(z, "store_id"), store_id: id }));
    if (on("pages")) for (const p of pkg.pages) {
      const img = PAGE_IMAGE_KEYS.includes(p.key as string);
      db.query("INSERT INTO page_content (store_id, key, value_ar, value_en) VALUES (?, ?, ?, ?)").run(id, p.key as string,
        img ? path(p.value_ar) ?? "" : (p.value_ar as string), img ? path(p.value_en) ?? "" : (p.value_en as string));
    }
    if (on("pages")) for (const sp of Array.isArray(pkg.sitePages) ? pkg.sitePages : []) {
      // paths in the file are inside the store's folder ("uuid", "media/x.mp4"): give them the new store's number, then check them
      const raw = (() => { try { return JSON.parse(String(sp.blocks_json ?? "[]")); } catch { return []; } })();
      const blocks = cleanBlocks((Array.isArray(raw) ? raw : []).map((b: any) => ({ ...b,
        media: typeof b?.media === "string" && SAFE_REL.test(b.media) ? path(b.media) : null,
        medias: Array.isArray(b?.medias) ? b.medias.filter((m: unknown) => typeof m === "string" && SAFE_REL.test(m)).map((m: string) => path(m)) : undefined })));
      db.query("INSERT INTO site_pages (store_id, slug, title_ar, title_en, blocks_json, in_menu, in_footer, visible, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(id, String(sp.slug ?? "").replace(/[^a-z0-9-]/g, "").slice(0, 60) || `page-${Math.random().toString(36).slice(2, 7)}`, String(sp.title_ar ?? "").slice(0, 120), String(sp.title_en ?? "").slice(0, 120),
          JSON.stringify(blocks), sp.in_menu ? 1 : 0, sp.in_footer ? 1 : 0, sp.visible ? 1 : 0, Number(sp.sort) || 0);
    }
    const coll = new Map<unknown, number>();
    if (on("catalog")) for (const c of Array.isArray(pkg.collections) ? pkg.collections : []) {
      const cover = typeof c.cover === "string" && SAFE_REL.test(c.cover) ? path(c.cover) : null;
      const cid = insert(db, "collections", { ...strip(c, "store_id", "products"), store_id: id, cover,
        slug: String(c.slug ?? "").replace(/[^a-z0-9-]/g, "").slice(0, 60) || `collection-${Math.random().toString(36).slice(2, 7)}` });
      coll.set(c.id, cid);
      for (const cp of Array.isArray(c.products) ? (c.products as Row[]) : []) if (prod.has(cp.product_id))
        db.query("INSERT OR IGNORE INTO collection_products (collection_id, product_id, sort, hold) VALUES (?, ?, ?, ?)").run(cid, prod.get(cp.product_id)!, Number(cp.sort) || 0, cp.hold ? 1 : 0);
    }
    if (on("codes")) for (const c of pkg.codes) insert(db, "discount_codes", { ...strip(c, "store_id"), store_id: id, uses: on("history") ? c.uses : 0 });
    // history
    if (on("history")) {
      const ord = new Map<unknown, number>();
      for (const o of pkg.orders) ord.set(o.id, insert(db, "orders", { ...strip(o, "store_id"), store_id: id, zone_id: o.zone_id == null ? null : zone.get(o.zone_id) ?? null }));
      for (const i of pkg.orderItems) if (ord.has(i.order_id)) insert(db, "order_items", { ...i, order_id: ord.get(i.order_id), product_id: i.product_id == null ? null : prod.get(i.product_id) ?? null, variant_id: i.variant_id == null ? null : vari.get(i.variant_id) ?? null });
      for (const m of pkg.messages) insert(db, "messages", { ...strip(m, "store_id"), store_id: id });
      for (const r of pkg.restock) if (prod.has(r.product_id)) insert(db, "restock_requests", { ...strip(r, "store_id"), store_id: id, product_id: prod.get(r.product_id) });
      for (const v of pkg.visits) db.query("INSERT INTO visit_stats (store_id, day, kind, key, demo, n) VALUES (?, ?, ?, ?, 0, ?)").run(id, v.day as string, v.kind as string, v.key as string, v.n as number);
      // the stock trail: written last-to-first order kept; triggers would log the import itself, so rows go straight in
      for (const e of Array.isArray(pkg.stockLog) ? pkg.stockLog : []) insert(db, "stock_log", { ...strip(e, "store_id"), store_id: id,
        product_id: e.product_id == null ? null : prod.get(e.product_id) ?? null, variant_id: e.variant_id == null ? null : vari.get(e.variant_id) ?? null });
      const gifts = new Map<unknown, number>();
      for (const g of Array.isArray(pkg.giftCards) ? pkg.giftCards : []) gifts.set(g.id, insert(db, "gift_cards", { ...strip(g, "store_id"), store_id: id }));
      for (const g of Array.isArray(pkg.giftLedger) ? pkg.giftLedger : []) if (gifts.has(g.card_id))
        insert(db, "gift_card_ledger", { ...strip(g, "store_id"), store_id: id, card_id: gifts.get(g.card_id), order_id: g.order_id == null ? null : ord.get(g.order_id) ?? null });
      for (const c of Array.isArray(pkg.credits) ? pkg.credits : []) insert(db, "credit_ledger", { ...strip(c, "store_id"), store_id: id, order_id: c.order_id == null ? null : ord.get(c.order_id) ?? null });
      for (const r of Array.isArray(pkg.reviews) ? pkg.reviews : []) if (prod.has(r.product_id)) insert(db, "reviews", { ...strip(r, "store_id"), store_id: id, product_id: prod.get(r.product_id) });
      for (const g of Array.isArray(pkg.comingSignups) ? pkg.comingSignups : []) if (coll.has(g.collection_id)) insert(db, "coming_signups", { ...strip(g, "store_id"), store_id: id, collection_id: coll.get(g.collection_id) });
      for (const p of Array.isArray(pkg.payments) ? pkg.payments : []) insert(db, "store_payments", { ...strip(p, "store_id"), store_id: id });
      for (const k of pkg.aiKeys) if (!db.query("SELECT 1 FROM ai_keys WHERE key_hash = ?").get(k.key_hash as string)) insert(db, "ai_keys", { ...strip(k, "store_id"), store_id: id });
    }
    for (const u of users) insert(db, "users", { ...u, store_id: id });
    if (!users.some((u) => u.access === "full" && u.role === "owner")) db.query("INSERT INTO users (store_id, email, password_hash, role) VALUES (?, ?, ?, 'owner')").run(id, opts.ownerEmail!.toLowerCase(), opts.passwordHash!);
    for (const d of on("domains") ? pkg.domains : []) db.query("INSERT INTO store_domains (domain, store_id) VALUES (?, ?)").run(d, id);
    return id;
  });

  // files last: the database rows are in, so a failure here leaves a store with missing photos, never a half store
  const root = join(uploadDir(), String(newId));
  removeFolder(root); // ids are reused: never mix in photos a deleted store left behind
  for (const [name, f] of Object.entries(pkg.files)) {
    const dest = join(root, name);
    mkdirSync(dirname(dest), { recursive: true });
    if (f instanceof FileRef) copyFileSync(f.path, dest);
    else writeFileSync(dest, f);
  }
  return newId;
}

export function copyStore(db: Database, sourceId: number, opts: ImportOptions & { parts: Parts }): number {
  return importPackage(db, exportStore(db, sourceId, { ...opts.parts, history: false, team: false, domains: false }), opts);
}

/** Deletes a store, its photos and every login, and stops START-HERE from re-creating it from its folder. */
export function deleteStore(db: Database, storeId: number): { photos: number } {
  const s = db.query("SELECT slug FROM stores WHERE id = ?").get(storeId) as any;
  if (!s) return { photos: 0 };
  db.transaction(() => {
    db.query("DELETE FROM sessions WHERE store_id = ? OR user_id IN (SELECT id FROM users WHERE store_id = ?)").run(storeId, storeId);
    // Explicit, not only ON DELETE CASCADE: store ids are reused, so leftovers would land in the next new store.
    const tables = (db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as any[]).map((t) => t.name as string);
    const has = (t: string, col: string) => (db.query(`PRAGMA table_info(${t})`).all() as any[]).some((c) => c.name === col);
    for (const t of tables) {
      if (t === "stores") continue;
      if (has(t, "order_id") && t !== "orders") db.query(`DELETE FROM ${t} WHERE order_id IN (SELECT id FROM orders WHERE store_id = ?)`).run(storeId);
      if (has(t, "product_id") && !has(t, "store_id")) db.query(`DELETE FROM ${t} WHERE product_id IN (SELECT id FROM products WHERE store_id = ?)`).run(storeId);
    }
    for (const t of tables) if (t !== "stores" && has(t, "store_id")) db.query(`DELETE FROM ${t} WHERE store_id = ?`).run(storeId);
    db.query("DELETE FROM stores WHERE id = ?").run(storeId);
    db.query("INSERT OR REPLACE INTO store_imports (slug, hash) VALUES (?, 'deleted')").run(s.slug);
  })();
  dropBufferedVisits(db, storeId);
  const dir = join(uploadDir(), String(storeId));
  const photos = existsSync(dir) && statSync(dir).isDirectory() ? readdirSync(dir, { recursive: true }).length : 0;
  removeFolder(dir);
  return { photos };
}

/** Removes a store's photo folder. Retries when Windows or OneDrive holds a file for a moment; never fails the request. */
function removeFolder(dir: string): void {
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch (e) {
    console.error(`Couldn't remove ${dir}:`, (e as Error).message);
  }
}

export function setStoreStatus(db: Database, storeId: number, status: "live" | "paused"): void {
  db.query("UPDATE stores SET status = ? WHERE id = ?").run(status === "paused" ? "paused" : "live", storeId);
}

export type DomainCheck = { domain: string; state: "ok" | "cloudflare" | "elsewhere" | "missing" | "unknown" | "error"; ips: string[] };

/** Does the domain point to this server yet? `serverIp` empty = we can only show where it points. */
export async function checkDomain(domain: string, serverIp: string, resolve: (d: string) => Promise<string[]> = resolve4): Promise<DomainCheck> {
  try {
    const ips = await Promise.race([resolve(domain), new Promise<string[]>((_, no) => setTimeout(() => no(new Error("timeout")), 4000))]);
    // behind Cloudflare a set-up domain shows Cloudflare's addresses, not the server's
    if (behindCloudflare() && ips.length && ips.every(isCloudflareIp)) return { domain, state: "cloudflare", ips };
    if (!serverIp) return { domain, state: "unknown", ips };
    return { domain, state: ips.includes(serverIp) ? "ok" : "elsewhere", ips };
  } catch (e: any) {
    return { domain, state: e?.code === "ENOTFOUND" || e?.code === "ENODATA" ? "missing" : "error", ips: [] };
  }
}
