import { withActor } from "../catalog/stock-log";
// Loads a whole store from a folder: stores/<slug>/store.json + photos/ + logo.
// This is how each new store is set up from its Instagram material.
//
//   bun src/seed/import-store.ts stores/alhafiri            create the store
//   bun src/seed/import-store.ts stores/alhafiri --replace  delete and re-create it (its orders are deleted too)
//   bun src/seed/import-store.ts --all stores               create every store folder that isn't in the database yet
import type { Database } from "bun:sqlite";
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { createHash } from "node:crypto";
import { openDb } from "../db/index";
import { createProduct, createCategory, addImage, type ProductInput } from "../catalog/products";
import { saveUpload } from "../catalog/images";
import { setPageContent, type PageKey } from "../catalog/content";
import { createZone, DEFAULT_ZONES } from "../orders/zones";
import { hashPassword } from "../auth/password";
import { randomToken } from "../auth/session";
import { sanitizeTheme } from "../render/theme";
import { DEFAULT_SETTINGS, DEFAULT_THEME } from "../types";
import { saveCollection, collectionBySlug } from "../catalog/collections";

type Bilingual = { ar: string; en: string };
export type StoreFile = {
  slug: string;
  /** While a store is being prepared, re-import it whenever this file changes. Set false once it's live. */
  autoUpdate?: boolean;
  name: string;
  defaultLocale?: "ar" | "en";
  domains?: string[];
  ownerEmail: string;
  logo?: string;
  /** Raise this to send a new design to a store that's already in use: its look, page texts and any new products
   *  and collections are applied once; orders, customers and existing products are never touched. */
  designVersion?: number;
  theme?: Record<string, unknown>;
  settings?: Record<string, string | boolean | number | number[]>;
  zones?: { cityAr: string; cityEn: string; fee: number }[];
  pages?: Partial<Record<PageKey, string | Bilingual>>;
  categories?: { slug: string; ar: string; en: string }[];
  /** Collections, products picked by their English (or Arabic) name; launchInDays makes it a coming one with a countdown. */
  collections?: { slug: string; ar: string; en: string; descAr?: string; descEn?: string; cover?: string; products?: string[]; onHome?: boolean; launchInDays?: number | null; hold?: boolean }[];
  products: {
    category?: string; ar: string; en?: string; descAr?: string; descEn?: string;
    price: number; oldPrice?: number; sizes?: string[]; colors?: string[]; stock?: number;
    photos?: { file: string; color?: string }[];
  }[];
};

async function upload(storeId: number, dir: string, file: string): Promise<string> {
  const path = join(dir, "photos", file);
  const alt = join(dir, file);
  const p = existsSync(path) ? path : alt;
  if (!existsSync(p)) throw new Error(`Photo not found: ${file}`);
  const { pathBase } = await saveUpload(storeId, new Blob([readFileSync(p)]));
  return pathBase;
}

/** Every photo store.json names, checked before anything is written, so a typo can't leave half a shop. */
function missingPhotos(dir: string, spec: StoreFile): string[] {
  const files = [spec.logo, ...(spec.products ?? []).flatMap((p) => (p.photos ?? []).map((x) => x.file)), ...(spec.collections ?? []).map((c) => c.cover),
    ...Object.entries(spec.pages ?? {}).filter(([k, v]) => k.endsWith("_image") && typeof v === "string").map(([, v]) => v as string)];
  return [...new Set(files.filter((f): f is string => typeof f === "string" && !!f))].filter((f) => !existsSync(join(dir, "photos", f)) && !existsSync(join(dir, f)));
}

function logoHash(dir: string, file: string): string {
  const p = existsSync(join(dir, "photos", file)) ? join(dir, "photos", file) : join(dir, file);
  return existsSync(p) ? createHash("sha1").update(readFileSync(p)).digest("hex") : "";
}

export function storeFileHash(dir: string): string {
  return createHash("sha1").update(readFileSync(join(dir, "store.json"))).digest("hex");
}

export async function importStore(db: Database, dir: string, opts: { replace?: boolean } = {}): Promise<{ storeId: number; slug: string; password: string }> {
  const spec = JSON.parse(readFileSync(join(dir, "store.json"), "utf8")) as StoreFile;
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(spec.slug)) throw new Error(`Invalid slug "${spec.slug}"`);
  const existing = db.query("SELECT id FROM stores WHERE slug = ?").get(spec.slug) as { id: number } | null;
  if (existing && !opts.replace) throw new Error(`Store "${spec.slug}" already exists. Use --replace to re-create it.`);
  const missing = missingPhotos(dir, spec);
  if (missing.length) throw new Error(`Photo${missing.length > 1 ? "s" : ""} not found in photos/: ${missing.join(", ")}`);
  if (existing) db.query("DELETE FROM stores WHERE id = ?").run(existing.id);
  db.query("DELETE FROM users WHERE email = ?").run(spec.ownerEmail.toLowerCase());

  const settings = { ...DEFAULT_SETTINGS, ...(spec.settings ?? {}), ...(spec.designVersion ? { designVersion: spec.designVersion } : {}) };
  const theme = sanitizeTheme({ ...DEFAULT_THEME, ...(spec.theme ?? {}) } as any);
  if (typeof spec.name !== "string" || !spec.name.trim()) throw new Error(`${spec.slug}: "name" in store.json must be the shop name as text`);
  const storeId = (db.query("INSERT INTO stores (slug, name, default_locale, theme_json, settings_json) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .get(spec.slug, spec.name, spec.defaultLocale === "ar" ? "ar" : "en", JSON.stringify(theme), JSON.stringify(settings)) as any).id as number;

  for (const d of spec.domains ?? []) {
    const domain = d.toLowerCase().replace(/^www\./, "");
    db.query("INSERT OR REPLACE INTO store_domains (domain, store_id) VALUES (?, ?)").run(domain, storeId);
  }
  for (const z of spec.zones?.length ? spec.zones : DEFAULT_ZONES) createZone(db, storeId, z);

  if (spec.logo) {
    const logoPath = await upload(storeId, dir, spec.logo);
    db.query("UPDATE stores SET theme_json = ? WHERE id = ?").run(JSON.stringify({ ...theme, logoPath }), storeId);
    db.query("UPDATE stores SET settings_json = json_set(settings_json, '$.logoHash', ?) WHERE id = ?").run(logoHash(dir, spec.logo), storeId);
  }

  const catIds = new Map<string, number>();
  for (const c of spec.categories ?? []) catIds.set(c.slug, createCategory(db, storeId, { nameAr: c.ar, nameEn: c.en, slug: c.slug }));

  await addProducts(db, storeId, dir, spec, catIds);
  await applyPages(db, storeId, dir, spec);
  await addCollections(db, storeId, dir, spec);

  const password = randomToken(9);
  db.query("INSERT INTO users (store_id, email, password_hash, role) VALUES (?, ?, ?, 'owner')").run(storeId, spec.ownerEmail.toLowerCase(), await hashPassword(password));
  db.query("INSERT OR REPLACE INTO store_imports (slug, hash) VALUES (?, ?)").run(spec.slug, storeFileHash(dir));
  return { storeId, slug: spec.slug, password };
}


/** Adds the file's products that the store doesn't have yet (matched by name), oldest first so the first in the file shows first. */
async function addProducts(db: Database, storeId: number, dir: string, spec: StoreFile, catIds: Map<string, number>): Promise<number> {
  const have = new Set((db.query("SELECT name_ar a, name_en e FROM products WHERE store_id = ?").all(storeId) as any[]).flatMap((r) => [r.a, r.e].filter(Boolean)));
  let n = 0;
  for (const p of [...spec.products].reverse()) {
    if (have.has(p.ar) || (p.en && have.has(p.en))) continue;
    const sizes = p.sizes?.length ? p.sizes : [""];
    const colors = p.colors?.length ? p.colors : [""];
    const input: ProductInput = {
      categoryId: p.category ? catIds.get(p.category) ?? null : null,
      nameAr: p.ar, nameEn: p.en ?? "", descAr: p.descAr ?? "", descEn: p.descEn ?? "",
      price: p.price, oldPrice: p.oldPrice && p.oldPrice > p.price ? p.oldPrice : null, saleEndsAt: null, visible: true,
      variants: sizes.flatMap((size) => colors.map((color) => ({ size, color, stock: p.stock ?? 3 }))),
    };
    const id = withActor(db, { label: "Store setup", reason: "Imported from the stores folder" }, () => createProduct(db, storeId, input));
    for (const ph of p.photos ?? []) addImage(db, storeId, id, await upload(storeId, dir, ph.file), ph.color ?? "");
    n++;
  }
  return n;
}

async function applyPages(db: Database, storeId: number, dir: string, spec: StoreFile): Promise<void> {
  for (const [key, value] of Object.entries(spec.pages ?? {}) as [PageKey, string | Bilingual][]) {
    if (key.endsWith("_image")) {
      if (typeof value === "string" && value) {
        const pb = await upload(storeId, dir, value);
        setPageContent(db, storeId, key, pb, pb);
      }
    } else if (value && typeof value === "object") {
      setPageContent(db, storeId, key, value.ar ?? "", value.en ?? "");
    }
  }
}

/** Creates the file's collections the store doesn't have yet (by address). */
async function addCollections(db: Database, storeId: number, dir: string, spec: StoreFile): Promise<void> {
  const products = db.query("SELECT id, name_ar a, name_en e FROM products WHERE store_id = ?").all(storeId) as any[];
  for (const c of spec.collections ?? []) {
    if (!/^[a-z0-9-]{1,60}$/.test(c.slug) || collectionBySlug(db, storeId, c.slug)) continue;
    const ids = (c.products ?? []).map((n) => products.find((p) => p.e === n || p.a === n)?.id).filter((x): x is number => !!x);
    const launchAt = c.launchInDays ? new Date(Date.now() + c.launchInDays * 864e5).toISOString() : null;
    saveCollection(db, storeId, null, {
      slug: c.slug, nameAr: c.ar, nameEn: c.en, descAr: c.descAr ?? "", descEn: c.descEn ?? "",
      cover: c.cover ? await upload(storeId, dir, c.cover) : null, onHome: c.onHome !== false, launchAt, hold: !!c.hold && !!launchAt, productIds: ids,
    });
  }
}

/** A newer designVersion for a store in use: new look and page texts, plus new categories, products and collections. */
/** Settings a design refresh may update: what the shop says, not how it takes money or messages. */
const DESIGN_SETTINGS = ["addressAr", "addressEn", "hoursAr", "hoursEn", "mapQuery", "mapUrl", "season", "seasonUntil", "seasonTextAr", "seasonTextEn"] as const;
async function refreshDesign(db: Database, storeId: number, dir: string, spec: StoreFile): Promise<void> {
  const row = db.query("SELECT theme_json t, settings_json s FROM stores WHERE id = ?").get(storeId) as { t: string; s: string };
  const cur = JSON.parse(row.t || "{}");
  // the logo, the shop's own fonts and its extra home sections' media stay
  const theme = sanitizeTheme({ ...DEFAULT_THEME, ...(spec.theme ?? {}), logoPath: cur.logoPath ?? null, faviconPath: cur.faviconPath ?? null, sharePath: cur.sharePath ?? null, customFonts: cur.customFonts ?? [] } as any);
  // shop-facing words travel with the design; the phone, payments, credits and alerts are the owner's and stay
  const words = Object.fromEntries(Object.entries(spec.settings ?? {}).filter(([k]) => (DESIGN_SETTINGS as readonly string[]).includes(k)));
  const settings = { ...JSON.parse(row.s || "{}"), ...words, designVersion: spec.designVersion ?? 0 };
  // a new logo file in the shop folder replaces the old one (a logo the owner uploaded in the panel is kept unless the file changes)
  if (spec.logo) {
    const hash = logoHash(dir, spec.logo);
    if (hash && hash !== settings.logoHash) { theme.logoPath = await upload(storeId, dir, spec.logo); settings.logoHash = hash; }
  }
  db.query("UPDATE stores SET theme_json = ?, settings_json = ?, default_locale = ? WHERE id = ?").run(JSON.stringify(theme), JSON.stringify(settings), spec.defaultLocale === "ar" ? "ar" : "en", storeId);
  const catIds = new Map<string, number>((db.query("SELECT id, slug FROM categories WHERE store_id = ?").all(storeId) as any[]).map((r) => [r.slug, r.id]));
  for (const c of spec.categories ?? []) if (!catIds.has(c.slug)) catIds.set(c.slug, createCategory(db, storeId, { nameAr: c.ar, nameEn: c.en, slug: c.slug }));
  await addProducts(db, storeId, dir, spec, catIds);
  await applyPages(db, storeId, dir, spec);
  await addCollections(db, storeId, dir, spec);
}

/** A store someone is using: re-importing would delete its orders, messages, staff and panel edits. */
function storeInUse(db: Database, slug: string): boolean {
  const r = db.query(
    `SELECT (SELECT COUNT(*) FROM orders o WHERE o.store_id = s.id) + (SELECT COUNT(*) FROM messages m WHERE m.store_id = s.id)
       + (SELECT COUNT(*) FROM users u WHERE u.store_id = s.id AND u.access = 'staff') n FROM stores s WHERE s.slug = ?`,
  ).get(slug) as { n: number } | null;
  return !!r && r.n > 0;
}

/** Imports every folder under `root` that has a store.json and isn't in the database yet. */
export async function importAll(db: Database, root: string): Promise<{ slug: string; password: string }[]> {
  if (!existsSync(root)) return [];
  const done: { slug: string; password: string }[] = [];
  for (const name of readdirSync(root, { withFileTypes: true })) {
    if (!name.isDirectory()) continue;
    const dir = join(root, name.name);
    if (!existsSync(join(dir, "store.json"))) continue;
    const spec = JSON.parse(readFileSync(join(dir, "store.json"), "utf8")) as StoreFile;
    const exists = db.query("SELECT 1 FROM stores WHERE slug = ?").get(spec.slug);
    // deleted in the operator panel: don't bring it back (import it on purpose with the single-store command)
    if (!exists && (db.query("SELECT hash FROM store_imports WHERE slug = ?").get(spec.slug) as any)?.hash === "deleted") continue;
    if (exists) {
      const last = db.query("SELECT hash FROM store_imports WHERE slug = ?").get(spec.slug) as { hash: string } | null;
      if (spec.autoUpdate === false || last?.hash === storeFileHash(dir)) continue;
      if (storeInUse(db, spec.slug)) {
        // settings the store has never had (a new feature switched on in store.json) are added; nothing it has is touched
        const row = db.query("SELECT id, settings_json s FROM stores WHERE slug = ?").get(spec.slug) as { id: number; s: string };
        let cur = JSON.parse(row.s || "{}");
        if ((spec.designVersion ?? 0) > (Number(cur.designVersion) || 0)) {
          await refreshDesign(db, row.id, dir, spec);
          cur = JSON.parse((db.query("SELECT settings_json s FROM stores WHERE id = ?").get(row.id) as { s: string }).s || "{}");
          console.log(`${spec.slug}: new design (version ${spec.designVersion}) applied: look, page texts, address and hours, new products and collections. Orders and existing products were not touched.`);
        }
        const fresh = Object.fromEntries(Object.entries(spec.settings ?? {}).filter(([k]) => !(k in cur)));
        if (Object.keys(fresh).length) {
          db.query("UPDATE stores SET settings_json = ? WHERE id = ?").run(JSON.stringify({ ...cur, ...fresh }), row.id);
          console.log(`${spec.slug}: added new settings from store.json: ${Object.keys(fresh).join(", ")}`);
        }
        console.warn(`${spec.slug}: the store already has orders, messages or staff logins, so other changes in store.json were not applied (only new settings are added). Make changes in its control panel, or re-import on purpose with --replace.`);
        db.query("INSERT OR REPLACE INTO store_imports (slug, hash) VALUES (?, ?)").run(spec.slug, storeFileHash(dir));
        continue;
      }
    }
    try {
      const r = await importStore(db, dir, { replace: !!exists });
      done.push({ slug: r.slug, password: r.password });
    } catch (e) {
      // one broken folder must not stop the other shops from loading
      console.error(`${name.name}: not imported. ${(e as Error).message}. Fix it in stores/${name.name}/ and start again.`);
    }
  }
  return done;
}

function saveLogin(dir: string, slug: string, email: string, password: string) {
  const port = process.env.PORT ?? "3000";
  writeFileSync(join(dir, "owner-login.txt"),
    `Shop:         http://${slug}.localhost:${port}\nOwner panel:  http://${slug}.localhost:${port}/admin\nEmail:        ${email}\nPassword:     ${password}\n`);
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const dbPath = process.env.DB_PATH ?? join(import.meta.dir, "..", "..", "data", "store.db");
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = openDb(dbPath);
  if (args[0] === "--all") {
    const root = args[1] ?? "stores";
    const done = await importAll(db, root);
    for (const r of done) {
      const dir = join(root, readdirSync(root).find((n) => existsSync(join(root, n, "store.json")) && JSON.parse(readFileSync(join(root, n, "store.json"), "utf8")).slug === r.slug)!);
      const email = JSON.parse(readFileSync(join(dir, "store.json"), "utf8")).ownerEmail;
      saveLogin(dir, r.slug, email, r.password);
      console.log(`Imported ${r.slug}: http://${r.slug}.localhost:${process.env.PORT ?? 3000}  (login saved in ${join(dir, "owner-login.txt")})`);
    }
    if (!done.length) console.log("All stores are already imported.");
  } else if (args[0]) {
    const dir = args[0];
    const r = await importStore(db, dir, { replace: args.includes("--replace") });
    const email = JSON.parse(readFileSync(join(dir, "store.json"), "utf8")).ownerEmail;
    saveLogin(dir, r.slug, email, r.password);
    console.log(`Imported ${basename(dir)} → http://${r.slug}.localhost:${process.env.PORT ?? 3000}`);
    console.log(`Owner login saved in ${join(dir, "owner-login.txt")}`);
  } else {
    console.error("Usage: bun src/seed/import-store.ts <store-folder> [--replace]   or   --all [stores-folder]");
    process.exit(1);
  }
}
