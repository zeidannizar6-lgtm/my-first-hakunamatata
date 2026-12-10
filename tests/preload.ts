// Runs before every test file: photos and store folders always go to throwaway folders,
// so running the tests can never touch a real shop's files.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.NODE_ENV = "test";
process.env.UPLOAD_DIR ||= mkdtempSync(join(tmpdir(), "sf-uploads-"));
process.env.STORE_FILES_DIR ||= mkdtempSync(join(tmpdir(), "sf-folders-"));
