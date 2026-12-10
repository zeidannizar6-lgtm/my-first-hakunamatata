import { test, expect, beforeAll } from "bun:test";
import { mkdtempSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { makeTestDb, makeStore } from "./helpers";
import {
  createProduct, getProduct, updateProduct, deleteProduct, listProducts, applySale, type ProductInput,
} from "../src/catalog/products";
import { formatMoney, effectivePrice, isOnSale } from "../src/catalog/pricing";
import { saveUpload, UploadError } from "../src/catalog/images";

const UP = mkdtempSync(join(tmpdir(), "up-"));
process.env.UPLOAD_DIR = UP;
let jpg: Buffer;

beforeAll(async () => {
  jpg = await sharp({ create: { width: 1200, height: 1500, channels: 3, background: "#a0522d" } }).jpeg().toBuffer();
});

export function input(over: Partial<ProductInput> = {}): ProductInput {
  return {
    categoryId: null, nameAr: "فستان", nameEn: "Dress", descAr: "", descEn: "",
    price: 15000, oldPrice: null, saleEndsAt: null, visible: true,
    variants: [{ size: "M", color: "black", stock: 3 }],
    ...over,
  };
}

test("product from store A not visible to store B", () => {
  const db = makeTestDb();
  const a = makeStore(db), b = makeStore(db);
  const id = createProduct(db, a.id, input());
  expect(getProduct(db, a.id, id)?.nameEn).toBe("Dress");
  expect(getProduct(db, b.id, id)).toBeNull();
  expect(updateProduct(db, b.id, id, input({ nameEn: "Hacked" }))).toBe(false);
  expect(deleteProduct(db, b.id, id)).toBe(false);
  expect(getProduct(db, a.id, id)?.nameEn).toBe("Dress");
  expect(listProducts(db, b.id, {}).length).toBe(0);
});

test("filters by size, color, price range and onSale", () => {
  const db = makeTestDb();
  const s = makeStore(db);
  createProduct(db, s.id, input({ nameEn: "A", price: 5000, variants: [{ size: "S", color: "red", stock: 1 }] }));
  createProduct(db, s.id, input({ nameEn: "B", price: 9000, variants: [{ size: "M", color: "black", stock: 2 }] }));
  createProduct(db, s.id, input({ nameEn: "C", price: 20000, oldPrice: 25000, variants: [{ size: "M", color: "red", stock: 0 }] }));
  const names = (f: Parameters<typeof listProducts>[2]) => listProducts(db, s.id, f).map((p) => p.nameEn).sort();
  expect(names({ size: "M" })).toEqual(["B"]); // C's M is out of stock
  expect(names({ color: "red" })).toEqual(["A"]);
  expect(names({ min: 6000, max: 21000 })).toEqual(["B", "C"]);
  expect(names({ onSale: true })).toEqual(["C"]);
  expect(listProducts(db, s.id, { sort: "price_asc" }).map((p) => p.nameEn)).toEqual(["A", "B", "C"]);
});

test("hidden products excluded when visibleOnly", () => {
  const db = makeTestDb();
  const s = makeStore(db);
  createProduct(db, s.id, input({ visible: false }));
  expect(listProducts(db, s.id, { visibleOnly: true }).length).toBe(0);
  expect(listProducts(db, s.id, {}).length).toBe(1);
});

test("applySale 20% on 15000 gives price 12000 old 15000", () => {
  const db = makeTestDb();
  const s = makeStore(db);
  const id = createProduct(db, s.id, input());
  expect(applySale(db, s.id, { productIds: [id], percent: 20, endsAt: null })).toBe(1);
  const p = getProduct(db, s.id, id)!;
  expect(p.price).toBe(12000);
  expect(p.oldPrice).toBe(15000);
});

test("expired sale shows old price", () => {
  const db = makeTestDb();
  const s = makeStore(db);
  const id = createProduct(db, s.id, input({ price: 8000, oldPrice: 10000, saleEndsAt: "2026-01-01T00:00:00Z" }));
  const p = getProduct(db, s.id, id)!;
  const now = new Date("2026-06-01T00:00:00Z");
  expect(isOnSale(p, now)).toBe(false);
  expect(effectivePrice(p, now)).toBe(10000);
  expect(effectivePrice(p, new Date("2025-12-01T00:00:00Z"))).toBe(8000);
});

test("formatMoney", () => {
  expect(formatMoney(9950, "en")).toBe("₪99.50");
  expect(formatMoney(12000, "ar")).toBe("₪120");
});

test("upload rejects txt", async () => {
  const f = new File(["hello"], "a.txt", { type: "text/plain" });
  await expect(saveUpload(1, f)).rejects.toBeInstanceOf(UploadError);
});

test("upload rejects 11MB", async () => {
  const f = new File([new Uint8Array(11 * 1024 * 1024)], "big.jpg", { type: "image/jpeg" });
  await expect(saveUpload(1, f)).rejects.toBeInstanceOf(UploadError);
});

test("upload rejects corrupt image with jpeg magic", async () => {
  const bytes = new Uint8Array(2000);
  bytes.set([0xff, 0xd8, 0xff, 0xe0]);
  const before = existsSync(join(UP, "7")) ? readdirSync(join(UP, "7")).length : 0;
  await expect(saveUpload(7, new File([bytes], "x.jpg"))).rejects.toBeInstanceOf(UploadError);
  const after = existsSync(join(UP, "7")) ? readdirSync(join(UP, "7")).length : 0;
  expect(after).toBe(before);
});

test("upload accepts jpg and writes 3 sizes", async () => {
  const { pathBase } = await saveUpload(3, new File([jpg], "p.jpg", { type: "image/jpeg" }));
  for (const w of [400, 800, 1600]) expect(existsSync(join(UP, `${pathBase}-${w}.webp`))).toBe(true);
  const meta = await sharp(join(UP, `${pathBase}-400.webp`)).metadata();
  expect(meta.width).toBe(400);
});
