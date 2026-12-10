import { tmpdir } from "node:os";
import sharp from "sharp";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const IMAGE_WIDTHS = [400, 800, 1600] as const;

export class UploadError extends Error {
  constructor(public messageKey: "upload.too_big" | "upload.not_image" | "upload.unreadable" | "upload.not_video" | "upload.video_too_big" | "upload.video_hevc") {
    super(messageKey);
  }
}

export function uploadDir(): string {
  if (process.env.UPLOAD_DIR) return process.env.UPLOAD_DIR;
  // tests never touch the real photo folder
  if (process.env.NODE_ENV === "test") return join(tmpdir(), `storefront-test-uploads-${process.pid}`);
  return join(import.meta.dir, "..", "..", "uploads");
}

function sniff(b: Uint8Array): string | null {
  const s = (o: number, sig: number[]) => sig.every((x, i) => b[o + i] === x);
  if (s(0, [0xff, 0xd8, 0xff])) return "jpeg";
  if (s(0, [0x89, 0x50, 0x4e, 0x47])) return "png";
  if (s(0, [0x52, 0x49, 0x46, 0x46]) && s(8, [0x57, 0x45, 0x42, 0x50])) return "webp";
  if (s(4, [0x66, 0x74, 0x79, 0x70])) {
    const brand = String.fromCharCode(...b.slice(8, 12));
    if (/^(heic|heix|hevc|mif1|msf1)$/.test(brand)) return "heic";
    if (/^(avif|avis)$/.test(brand)) return "avif";
  }
  return null;
}

/** Validates and stores an image as 3 webp sizes. Returns path base relative to the upload dir. */
export async function saveUpload(storeId: number, file: Blob, opts: { crop45?: boolean } = {}): Promise<{ pathBase: string }> {
  if (file.size > MAX_UPLOAD_BYTES) throw new UploadError("upload.too_big");
  const buf = new Uint8Array(await file.arrayBuffer());
  if (!sniff(buf)) throw new UploadError("upload.not_image");

  let meta: sharp.Metadata;
  try {
    meta = await sharp(buf).metadata();
    if (!meta.width || !meta.height) throw new Error("no size");
  } catch {
    throw new UploadError("upload.unreadable");
  }

  const rel = `${storeId}/${crypto.randomUUID()}`;
  const dir = join(uploadDir(), String(storeId));
  mkdirSync(dir, { recursive: true });
  const written: string[] = [];
  try {
    for (const w of IMAGE_WIDTHS) {
      const out = join(uploadDir(), `${rel}-${w}.webp`);
      // Product photos share one 4:5 shape so the shop's grid looks even; the crop keeps the most detailed part.
      const resize = opts.crop45 ? { width: w, height: Math.round(w * 1.25), fit: "cover" as const, position: sharp.strategy.attention } : { width: w, withoutEnlargement: false };
      await sharp(buf).rotate().resize(resize).webp({ quality: 80 }).toFile(out);
      written.push(out);
    }
  } catch {
    for (const f of written) rmSync(f, { force: true });
    throw new UploadError("upload.unreadable");
  }
  return { pathBase: rel };
}

export function imageUrl(pathBase: string, width: (typeof IMAGE_WIDTHS)[number] = 800): string {
  return `/uploads/${pathBase}-${width}.webp`;
}

export function imageSrcset(pathBase: string): string {
  return IMAGE_WIDTHS.map((w) => `/uploads/${pathBase}-${w}.webp ${w}w`).join(", ");
}

/** Tab icon: square PNGs for browsers (32) and phone home screens (180, 512). */
export async function saveIcon(storeId: number, file: Blob): Promise<{ pathBase: string }> {
  const buf = await readImage(file);
  const rel = `${storeId}/${crypto.randomUUID()}`;
  mkdirSync(join(uploadDir(), String(storeId)), { recursive: true });
  try {
    for (const w of [32, 180, 512]) {
      await sharp(buf).rotate().resize({ width: w, height: w, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toFile(join(uploadDir(), `${rel}-${w}.png`));
    }
  } catch {
    for (const w of [32, 180, 512]) rmSync(join(uploadDir(), `${rel}-${w}.png`), { force: true });
    throw new UploadError("upload.unreadable");
  }
  return { pathBase: rel };
}

/** Photo shown when a link to the shop is shared (WhatsApp, Facebook): 1200 x 630. */
export async function saveShareImage(storeId: number, file: Blob): Promise<{ pathBase: string }> {
  const buf = await readImage(file);
  const rel = `${storeId}/${crypto.randomUUID()}`;
  mkdirSync(join(uploadDir(), String(storeId)), { recursive: true });
  try {
    await sharp(buf).rotate().resize({ width: 1200, height: 630, fit: "cover", position: sharp.strategy.attention }).jpeg({ quality: 82, mozjpeg: true }).toFile(join(uploadDir(), `${rel}-share.jpg`));
  } catch {
    throw new UploadError("upload.unreadable");
  }
  return { pathBase: rel };
}

async function readImage(file: Blob): Promise<Uint8Array> {
  if (file.size > MAX_UPLOAD_BYTES) throw new UploadError("upload.too_big");
  const buf = new Uint8Array(await file.arrayBuffer());
  if (!sniff(buf)) throw new UploadError("upload.not_image");
  return buf;
}
