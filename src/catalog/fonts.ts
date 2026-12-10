import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CustomFont } from "../types";
import { uploadDir } from "./images";

export const MAX_FONT_BYTES = 3 * 1024 * 1024;
export const MAX_FONTS = 8;

export class FontError extends Error {
  constructor(public messageKey: "font.not_font" | "font.too_big" | "font.too_many") {
    super(messageKey);
  }
}

/** Font type from the file's first bytes, never from its name. */
export function sniffFont(b: Uint8Array): { ext: "woff2" | "woff" | "ttf" | "otf"; format: CustomFont["format"] } | null {
  const is = (sig: number[]) => sig.every((x, i) => b[i] === x);
  if (is([0x77, 0x4f, 0x46, 0x32])) return { ext: "woff2", format: "woff2" }; // wOF2
  if (is([0x77, 0x4f, 0x46, 0x46])) return { ext: "woff", format: "woff" }; // wOFF
  if (is([0x00, 0x01, 0x00, 0x00]) || is([0x74, 0x72, 0x75, 0x65])) return { ext: "ttf", format: "truetype" }; // TrueType / "true"
  if (is([0x4f, 0x54, 0x54, 0x4f])) return { ext: "otf", format: "opentype" }; // OTTO
  return null;
}

/** Stores an uploaded font under the store's own fonts folder with a random name. */
export async function saveFont(storeId: number, file: Blob, name: string, existing: CustomFont[]): Promise<CustomFont> {
  if (existing.length >= MAX_FONTS) throw new FontError("font.too_many");
  if (file.size > MAX_FONT_BYTES) throw new FontError("font.too_big");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffFont(bytes);
  if (!kind || bytes.length < 12) throw new FontError("font.not_font");
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  const rel = `${storeId}/fonts/${id}.${kind.ext}`;
  mkdirSync(join(uploadDir(), String(storeId), "fonts"), { recursive: true });
  writeFileSync(join(uploadDir(), rel), bytes);
  return { id, name: name.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 40), file: rel, format: kind.format };
}

export function deleteFontFile(f: CustomFont): void {
  rmSync(join(uploadDir(), f.file), { force: true });
}
