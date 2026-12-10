// The shop's header and footer ("chrome") on every page.
import { test, expect, afterEach } from "bun:test";
import { makeTestDb, makeStore, request } from "./helpers";
import { createApp } from "../src/server";
import { createCategory, createProduct, addImage, navCategories } from "../src/catalog/products";
import { setPageContent } from "../src/catalog/content";

afterEach(() => { delete process.env.CREDIT_NAME; delete process.env.CREDIT_URL; });

function setup() {
  const db = makeTestDb();
  const s = makeStore(db, { slug: "alpha", name: "Alpha" });
  const jackets = createCategory(db, s.id, { nameAr: "جاكيتات", nameEn: "Jackets" });
  const knit = createCategory(db, s.id, { nameAr: "تريكو", nameEn: "Knitwear" });
  const p = createProduct(db, s.id, { categoryId: jackets, nameAr: "ج", nameEn: "Leather jacket", descAr: "", descEn: "", price: 1000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "", stock: 1 }] });
  addImage(db, s.id, p, "1/jacket");
  createProduct(db, s.id, { categoryId: knit, nameAr: "ت", nameEn: "Sweater", descAr: "", descEn: "", price: 1000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "", stock: 1 }] });
  createCategory(db, s.id, { nameAr: "فارغ", nameEn: "Empty shelf" });
  setPageContent(db, s.id, "announcement", "توصيل لكل المناطق · الدفع عند الاستلام", "Delivery to all cities · Cash on delivery");
  db.query("UPDATE stores SET settings_json = ? WHERE id = ?").run(JSON.stringify({ whatsapp: "96550000000" }), s.id);
  return { db, s, app: createApp(db) };
}
const get = async (app: any, path = "/?lang=en") => (await request(app, path, {}, "alpha.localhost")).text();

test("announcements rotate one at a time instead of a scrolling ticker", async () => {
  const html = await get(setup().app);
  expect(html).toContain("data-rotator");
  expect(html).toContain("Delivery to all cities");
  expect(html).toContain("Cash on delivery");
  expect(html).not.toContain("announce-track");
});

test("the Store menu opens a panel with the store's categories and their photos", async () => {
  const html = await get(setup().app);
  expect(html).toContain("data-mega");
  expect(html).toContain('href="/store?category=jackets"');
  expect(html).toContain("Knitwear");
  expect(html).toContain("/uploads/1/jacket-400.webp");
});

test("the header has search, WhatsApp, language and bag", async () => {
  const html = await get(setup().app);
  expect(html).toMatch(/data-search-panel[\s\S]*action="\/store"[\s\S]*name="q"/);
  expect(html).toContain("data-open-search");
  expect(html).toContain('class="lang');
  expect(html).toContain("cart-btn");
  const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
  expect(header).toContain("wa.me/96550000000");
});

test("menus list only categories that have products, each with a photo from its first product", () => {
  const { db, s } = setup();
  const cats = navCategories(db, s.id);
  expect(cats.map((c) => c.slug)).toEqual(["jackets", "knitwear"]);
  expect(cats[0]).toMatchObject({ nameEn: "Jackets", cover: "1/jacket", count: 1 });
  expect(cats[1].cover).toBeNull();
});

test("the FAQ on the contact page can be linked to", async () => {
  const html = await get(setup().app, "/contact?lang=en");
  expect(html).toContain('id="faq"');
});

test("the footer lists real shop links, not a copy of the main menu, and ends with the store name", async () => {
  const html = await get(setup().app);
  const footer = html.slice(html.indexOf("<footer"), html.indexOf("</footer>"));
  expect(footer).toContain('href="/store?category=knitwear"');
  expect(footer).toContain('href="/contact#faq"');
  expect(footer).toContain("data-wordmark");
  expect(footer).toContain("data-to-top");
});

test("the website credit shows only when set, and is escaped", async () => {
  const { app } = setup();
  expect(await get(app)).not.toContain("footer-credit");
  process.env.CREDIT_NAME = "Gold <b>Tech</b>";
  process.env.CREDIT_URL = "https://goldtech.example";
  const html = await get(app);
  expect(html).toContain("footer-credit");
  expect(html).toContain("Gold &lt;b&gt;Tech&lt;/b&gt;");
  expect(html).toContain('href="https://goldtech.example/"');
  process.env.CREDIT_URL = "javascript:alert(1)";
  expect(await get(app)).not.toContain("javascript:alert");
});

test("Arabic pages get the same header and footer, right to left", async () => {
  const html = await get(setup().app, "/?lang=ar");
  expect(html).toContain('dir="rtl"');
  expect(html).toContain("توصيل لكل المناطق");
  expect(html).toContain("جاكيتات");
});
