import { test, expect } from "bun:test";
import { makeTestDb, makeStore, request } from "./helpers";
import { createApp } from "../src/server";
import { createProduct, createCategory, type ProductInput } from "../src/catalog/products";

function input(over: Partial<ProductInput> = {}): ProductInput {
  return {
    categoryId: null, nameAr: "قطعة", nameEn: "Piece", descAr: "", descEn: "",
    price: 10000, oldPrice: null, saleEndsAt: null, visible: true,
    variants: [{ size: "S", color: "black", stock: 2 }], ...over,
  };
}

function setup() {
  const db = makeTestDb();
  const store = makeStore(db, { slug: "demo", name: "Maison Test" });
  const other = makeStore(db, { slug: "other", name: "Other Shop" });
  const app = createApp(db);
  return { db, store, other, app };
}

test("each public route returns 200 with the store name", async () => {
  const { app } = setup();
  for (const path of ["/", "/about", "/store", "/sales", "/contact", "/?lang=en", "/store?lang=en"]) {
    const res = await request(app, path);
    expect(res.status, path).toBe(200);
    expect(await res.text(), path).toContain("Maison Test");
  }
});

test("?lang=en sets a lang cookie and English layout", async () => {
  const { app } = setup();
  const res = await request(app, "/about?lang=en");
  expect(res.headers.get("set-cookie")).toContain("lang=en");
  expect(await res.text()).toContain(`<html lang="en"`);
});

test("/store?size=M lists only products with an M variant in stock", async () => {
  const { db, store, app } = setup();
  createProduct(db, store.id, input({ nameEn: "Has M", variants: [{ size: "M", color: "red", stock: 1 }] }));
  createProduct(db, store.id, input({ nameEn: "M sold out", variants: [{ size: "M", color: "red", stock: 0 }] }));
  createProduct(db, store.id, input({ nameEn: "Only S" }));
  const body = await (await request(app, "/store?size=M&lang=en")).text();
  expect(body).toContain("Has M");
  expect(body).not.toContain("M sold out");
  expect(body).not.toContain("Only S");
});

test("/store?category filters by category slug", async () => {
  const { db, store, app } = setup();
  const cat = createCategory(db, store.id, { nameAr: "رجال", nameEn: "Men", slug: "men" });
  createProduct(db, store.id, input({ nameEn: "Shirt", categoryId: cat }));
  createProduct(db, store.id, input({ nameEn: "Dress" }));
  const body = await (await request(app, "/store?category=men&lang=en")).text();
  expect(body).toContain("Shirt");
  expect(body).not.toContain(">Dress<");
});

test("/sales lists only on-sale products", async () => {
  const { db, store, app } = setup();
  createProduct(db, store.id, input({ nameEn: "Discounted", price: 8000, oldPrice: 10000 }));
  createProduct(db, store.id, input({ nameEn: "Full price" }));
  const body = await (await request(app, "/sales?lang=en")).text();
  expect(body).toContain("Discounted");
  expect(body).not.toContain("Full price");
});

test("product page shows price, WhatsApp link and 404s for other store's product", async () => {
  const { db, store, other, app } = setup();
  db.query("UPDATE stores SET settings_json = ? WHERE id = ?").run(JSON.stringify({ whatsapp: "0591234567" }), store.id);
  const id = createProduct(db, store.id, input({ nameEn: "Coat", price: 18000 }));
  const otherId = createProduct(db, other.id, input({ nameEn: "Theirs" }));
  const res = await request(app, `/store/${id}?lang=en`);
  const body = await res.text();
  expect(res.status).toBe(200);
  expect(body).toContain("Coat");
  expect(body).toContain("₪180");
  expect(body).toContain("https://wa.me/970591234567?text=");
  expect((await request(app, `/store/${otherId}`)).status).toBe(404);
  expect((await request(app, `/store/abc`)).status).toBe(404);
});

test("hidden products don't appear and their page 404s", async () => {
  const { db, store, app } = setup();
  const id = createProduct(db, store.id, input({ nameEn: "Secret", visible: false }));
  expect(await (await request(app, "/store?lang=en")).text()).not.toContain("Secret");
  expect((await request(app, `/store/${id}`)).status).toBe(404);
});

test("product names are escaped", async () => {
  const { db, store, app } = setup();
  createProduct(db, store.id, input({ nameEn: `<img src=x onerror=alert(1)>` }));
  const body = await (await request(app, "/store?lang=en")).text();
  expect(body).not.toContain("<img src=x");
  expect(body).toContain("&lt;img src=x");
});

test("POST /contact saves a message; honeypot filled saves nothing", async () => {
  const { db, store, app } = setup();
  const send = (fields: Record<string, string>) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    return request(app, "/contact", { method: "POST", body: fd });
  };
  const bot = await send({ name: "Bot", body: "spam", website: "http://spam" });
  expect(bot.status).toBe(303);
  expect((db.query("SELECT COUNT(*) n FROM messages WHERE store_id = ?").get(store.id) as any).n).toBe(0);
  const ok = await send({ name: "Sara", phone: "0591234567", body: "Do you have size L?" });
  expect(ok.status).toBe(303);
  expect(ok.headers.get("location")).toBe("/contact?sent=1");
  expect((db.query("SELECT COUNT(*) n FROM messages WHERE store_id = ?").get(store.id) as any).n).toBe(1);
  const bad = await send({ name: "", body: "" });
  expect(bad.status).toBe(400);
});

test("unknown path returns styled 404", async () => {
  const { app } = setup();
  const res = await request(app, "/nope");
  expect(res.status).toBe(404);
  expect(await res.text()).toContain("Maison Test");
});

test("store search finds pieces by name in either language", async () => {
  const { makeTestDb, makeStore, request } = await import("./helpers");
  const { createApp } = await import("../src/server");
  const { createProduct } = await import("../src/catalog/products");
  const db = makeTestDb();
  const s = makeStore(db, { slug: "srch", name: "S" });
  const mk = (ar: string, en: string) => createProduct(db, s.id, { categoryId: null, nameAr: ar, nameEn: en, descAr: "", descEn: "", price: 1000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "", stock: 1 }] });
  mk("جاكيت جلد", "Leather jacket"); mk("قميص", "Shirt");
  const app = createApp(db);
  const en = await (await request(app, "/store?q=jacket&lang=en", {}, "srch.localhost")).text();
  expect(en).toContain("Leather jacket");
  expect(en).not.toContain(">Shirt<");
  const ar = await (await request(app, "/store?q=" + encodeURIComponent("قميص") + "&lang=ar", {}, "srch.localhost")).text();
  expect(ar).toContain("قميص");
  expect(ar).not.toContain("جاكيت جلد</h3>");
  expect(en).toContain('name="q"');
});

test("phone bottom bar and sizes on product cards", async () => {
  const { makeTestDb, makeStore, request } = await import("./helpers");
  const { createApp } = await import("../src/server");
  const { createProduct } = await import("../src/catalog/products");
  const db = makeTestDb();
  const s = makeStore(db, { slug: "bar", name: "B" });
  createProduct(db, s.id, { categoryId: null, nameAr: "ق", nameEn: "Tee", descAr: "", descEn: "", price: 1000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "S", color: "", stock: 1 }, { size: "XL", color: "", stock: 0 }, { size: "M", color: "", stock: 2 }] });
  const html = await (await request(createApp(db), "/store?lang=en", {}, "bar.localhost")).text();
  expect(html).toContain('class="dock"');
  expect(html).toMatch(/class="card-sizes"[^>]*>.*S.*M/s);
  expect(html).not.toMatch(/class="card-sizes"[^>]*>[^<]*(<[^>]+>[^<]*)*XL/);
});

test("home banner turns into a slideshow when extra banner photos exist", async () => {
  const { makeTestDb, makeStore, request } = await import("./helpers");
  const { createApp } = await import("../src/server");
  const { setPageContent } = await import("../src/catalog/content");
  const db = makeTestDb();
  const s = makeStore(db, { slug: "slides", name: "S" });
  setPageContent(db, s.id, "hero_image", "1/a", "1/a");
  setPageContent(db, s.id, "hero2_image", "1/b", "1/b");
  setPageContent(db, s.id, "hero3_image", "1/c", "1/c");
  const html = await (await request(createApp(db), "/", {}, "slides.localhost")).text();
  expect(html).toContain("data-slides");
  for (const k of ["1/a", "1/b", "1/c"]) expect(html).toContain(`/uploads/${k}-1600.webp`);
});
