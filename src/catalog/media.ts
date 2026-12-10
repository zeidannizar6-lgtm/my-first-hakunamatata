// Background videos: stored as uploaded (MP4 or WEBM, checked by their first bytes), muted and looped on the page.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { uploadDir, UploadError } from "./images";

export const MAX_VIDEO_BYTES = 40 * 1024 * 1024;

const IMAGE_BRANDS = new Set(["heic", "heix", "heim", "heis", "hevc", "hevx", "mif1", "msf1", "avif", "avis"]);

export function sniffVideo(b: Uint8Array): "mp4" | "webm" | null {
  if (b.length >= 12 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) { // ....ftyp (MP4, MOV from iPhone)
    const brand = String.fromCharCode(b[8], b[9], b[10], b[11]).toLowerCase();
    return IMAGE_BRANDS.has(brand) ? null : "mp4"; // HEIC/AVIF photos use the same box
  }
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "webm"; // EBML
  return null;
}

/** Saves a video under the store's media folder. Returns the stored path, e.g. "12/media/ab12….mp4". */
export async function saveVideo(storeId: number, file: Blob): Promise<string> {
  if (file.size > MAX_VIDEO_BYTES) throw new UploadError("upload.video_too_big");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffVideo(bytes);
  if (!kind) throw new UploadError("upload.not_video");
  // iPhone "High Efficiency" video (HEVC) plays on Apple devices but not on many Android phones and computers
  if (kind === "mp4" && hasHevc(bytes)) throw new UploadError("upload.video_hevc");
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  const rel = `${storeId}/media/${id}.${kind}`;
  mkdirSync(join(uploadDir(), String(storeId), "media"), { recursive: true });
  writeFileSync(join(uploadDir(), rel), bytes);
  return rel;
}

export const isVideoPath = (p: string | null | undefined): p is string => !!p && /\.(mp4|webm)$/.test(p);

export function deleteMedia(rel: string | null | undefined): void {
  if (rel && /^\d+\/media\/[\w-]+\.(mp4|webm)$/.test(rel)) rmSync(join(uploadDir(), rel), { force: true });
}

/**
 * Reads the video format from each "stsd" box of the file's index: [size]stsd [version+flags] [count] [entry size] [format].
 * Only that exact spot is checked, so random bytes inside the picture data can't trigger it.
 */
export function hasHevc(b: Uint8Array): boolean {
  for (let i = 4; i + 20 <= b.length; i++) {
    if (b[i] !== 0x73 || b[i + 1] !== 0x74 || b[i + 2] !== 0x73 || b[i + 3] !== 0x64) continue; // "stsd"
    const f = String.fromCharCode(b[i + 16], b[i + 17], b[i + 18], b[i + 19]);
    if (f === "hvc1" || f === "hev1") return true;
  }
  return false;
}
