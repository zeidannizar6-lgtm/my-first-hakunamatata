// A folder per store on the operator's computer (or server): links, logins as they were set, and a store file.
// Default: the "passwords" folder next to the program. Never sent anywhere; writing problems never fail a request.
import type { Database } from "bun:sqlite";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getStoreById } from "./resolve";
import { exportStore, encodePackage, MOVE_PARTS } from "./manage";
import { planLabel } from "./billing";
import { localToday } from "../reports/range";

/** The program's own folder (the one with START-HERE), whatever folder it was started from. */
const PROJECT_DIR = join(import.meta.dir, "..", "..");

export function storeFilesDir(): string {
  if (process.env.STORE_FILES_DIR) return process.env.STORE_FILES_DIR;
  return process.env.NODE_ENV === "test" ? join(tmpdir(), "storefront-test-files") : join(PROJECT_DIR, "passwords");
}
/**
 * On the laptop the folder is always kept. On a real server (NODE_ENV=production) only when STORE_FILES_DIR is set,
 * so passwords aren't written to a server disk by surprise.
 */
export const folderEnabled = () => process.env.NODE_ENV !== "production" || !!process.env.STORE_FILES_DIR;
const folderOf = (slug: string) => { const d = join(storeFilesDir(), slug); mkdirSync(d, { recursive: true }); return d; };
const safe = (fn: () => void) => { if (!folderEnabled()) return; try { fn(); } catch (e) { console.error("Store folder not updated:", (e as Error).message); } };

/** Adds a line to the store's passwords.txt each time a password is set. */
export function recordPassword(slug: string, email: string, password: string, who: string): void {
  safe(() => {
    const file = join(folderOf(slug), "passwords.txt");
    if (!existsSync(file)) writeFileSync(file, `Logins for ${slug}, written each time a password was set in the operator panel, on the Team page or by START-HERE.\nThe newest line for an email is the latest password set there. If an owner changes their own password in Settings, it is not written here (that one is private to them).\nKeep this file private. Delete it after handing the logins to the client if you like.\n\n`);
    appendFileSync(file, `${localStamp()}  ${email}  ${password}  (${who})\n`);
  });
}

/** Rewrites store-info.txt and README.txt: addresses, plan, logins (emails only). */
export function writeStoreInfo(db: Database, storeId: number): void {
  safe(() => {
    const st = getStoreById(db, storeId);
    if (!st) return;
    const domains = (db.query("SELECT domain FROM store_domains WHERE store_id = ? ORDER BY rowid").all(storeId) as any[]).map((d) => d.domain as string);
    const users = db.query("SELECT email, access FROM users WHERE store_id = ? ORDER BY id").all(storeId) as any[];
    const dir = folderOf(st.slug);
    const shop = domains[0] ? `https://${domains[0]}` : `http://${st.slug}.localhost:3000`;
    writeFileSync(join(dir, "store-info.txt"), [
      `${st.name}  (short id: ${st.slug})`, `Updated ${localStamp()}`, "",
      `Shop:          ${shop}`, `Owner panel:   ${shop}/admin`, `On this laptop: http://${st.slug}.localhost:3000  and  http://${st.slug}.localhost:3000/admin`,
      `Domains:       ${domains.join(", ") || "none yet"}`, "",
      `Plan:          ${planLabel(st.plan)}`, `Paid until:    ${st.paidUntil ?? "no end date"}`, `Shop status:   ${st.status === "paused" ? "paused" : "live"}`, "",
      "Logins (passwords are in passwords.txt):", ...users.map((u) => `  ${u.email}  ${u.access === "staff" ? "staff" : "owner"}`), "",
    ].join("\n"));
    writeFileSync(join(dir, "README.txt"), [
      "What's in this folder:", "  store-info.txt   addresses, plan and who can log in",
      "  passwords.txt    every password as it was set (newest line wins)",
      "  *.store          the whole store in one file. Upload it on any operator panel (Upload a store) to bring the store back or move it.",
      "", "Update the store file from the operator panel: the store → Domains and copies → Update store folder.", "",
    ].join("\n"));
  });
}

/** Saves the whole store as one .store file (replacing the previous one). */
export async function writeStoreBackup(db: Database, storeId: number): Promise<string | null> {
  if (!folderEnabled()) return null;
  try {
    const st = getStoreById(db, storeId);
    if (!st) return null;
    const dir = folderOf(st.slug);
    const name = `${st.slug}-whole-store-${localToday()}.store`;
    const tmp = join(dir, `${name}.part`);
    await Bun.write(tmp, new Response(encodePackage(exportStore(db, storeId, MOVE_PARTS))));
    for (const f of readdirSync(dir)) if (f.endsWith(".store")) rmSync(join(dir, f), { force: true });
    await Bun.write(join(dir, name), Bun.file(tmp));
    rmSync(tmp, { force: true });
    return join(dir, name);
  } catch (e) {
    console.error("Store file not saved:", (e as Error).message);
    return null;
  }
}

/**
 * On start: makes sure every store has its folder and info file. Logins saved by START-HERE in
 * stores/<slug>/owner-login.txt and staff-login.txt are copied into passwords.txt the first time.
 */
export function syncAllStoreFolders(db: Database, storesDir = join(PROJECT_DIR, "stores")): void {
  safe(() => {
    for (const r of db.query("SELECT id, slug FROM stores").all() as any[]) {
      writeStoreInfo(db, r.id);
      const pw = join(storeFilesDir(), r.slug, "passwords.txt");
      if (existsSync(pw)) continue;
      for (const f of ["owner-login.txt", "staff-login.txt"]) {
        const src = join(storesDir, r.slug, f);
        if (!existsSync(src)) continue;
        const text = readFileSync(src, "utf8");
        const email = text.match(/Email:\s*(\S+)/)?.[1], password = text.match(/Password:\s*(\S+)/)?.[1];
        if (email && password) recordPassword(r.slug, email, password, `${f.startsWith("staff") ? "staff" : "owner"}, from the stores folder`);
      }
    }
  });
}

/** "2026-12-08 18:47" in shop time (UTC+2), for the text files. */
function localStamp(): string {
  return new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 16).replace("T", " ");
}

/** Writes a store file for every store that has none, or whose newest one is over a day old. Runs at start and daily. */
export async function ensureStoreFiles(db: Database): Promise<void> {
  if (!folderEnabled()) return;
  for (const r of db.query("SELECT id, slug FROM stores").all() as any[]) {
    const dir = join(storeFilesDir(), r.slug);
    const newest = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".store")).map((f) => statSync(join(dir, f)).mtimeMs).sort().pop() : undefined;
    if (newest && Date.now() - newest < 86_400_000) continue;
    await writeStoreBackup(db, r.id);
  }
}
