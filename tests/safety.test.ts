import { test, expect } from "bun:test";
import { join } from "node:path";
import { uploadDir } from "../src/catalog/images";
import { storeFilesDir } from "../src/stores/folder";

test("tests can never write to or delete from the real photo and passwords folders", () => {
  const project = join(import.meta.dir, "..");
  const saved = process.env.UPLOAD_DIR;
  delete process.env.UPLOAD_DIR;
  try {
    expect(uploadDir().startsWith(project)).toBe(false);
  } finally {
    if (saved) process.env.UPLOAD_DIR = saved;
  }
  if (!process.env.STORE_FILES_DIR) expect(storeFilesDir().startsWith(project)).toBe(false);
});
