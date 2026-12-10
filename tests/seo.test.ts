import { test, expect } from "bun:test";
import { makeTestDb, makeStore, request } from "./helpers";
import { createApp } from "../src/server";
import { createProduct } from "../src/catalog/products";

function setup() {
  const db = makeTestDb();
  const s = makeStore(db, { slug: "alpha", name: "Alpha" });
  const id = createProduct(db, s.id, { categoryId: null, nameAr: "قميص", nameEn: "Shirt", descAr: "", descEn: "", price: 9000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "", stock: 2 }] });
  const hidden = createProduct(db, s.id, { categoryId: null, nameAr: "مخفي", nameEn: "Hidden", descAr: "", descEn: "", price: 9000, oldPrice: null, saleEndsAt: null, visible: false, variants: [{ size: "M", color: "", stock: 2 }] });
  return { app: createApp(db), id, hidden };
}

test("robots.txt allows the shop, hides the panel, and points to the sitemap", async () => {
  const { app } = setup();
  const res = await request(app, "/robots.txt", {}, "alpha.localhost");
  expect(res.status).toBe(200);
  const body = await res.text();
  expect(body).toContain("Disallow: /admin");
  expect(body).toMatch(/Sitemap: https?:\/\/alpha\.localhost[^\s]*\/sitemap\.xml/);
});

test("sitemap.xml lists pages and visible products only", async () => {
  const { app, id, hidden } = setup();
  const res = await request(app, "/sitemap.xml", {}, "alpha.localhost");
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toContain("xml");
  const xml = await res.text();
  expect(xml).toContain(`/store/${id}</loc>`);
  expect(xml).not.toContain(`/store/${hidden}</loc>`);
  expect(xml).toContain("/contact</loc>");
});

test("every store has an icon for the browser tab", async () => {
  const { app } = setup();
  const svg = await request(app, "/favicon.svg", {}, "alpha.localhost");
  expect(svg.status).toBe(200);
  expect(svg.headers.get("content-type")).toContain("svg");
  expect(await svg.text()).toContain(">A<");
  const ico = await request(app, "/favicon.ico", {}, "alpha.localhost");
  expect([200, 301, 302]).toContain(ico.status);
  const home = await (await request(app, "/", {}, "alpha.localhost")).text();
  expect(home).toContain('rel="icon"');
});

test("pages carry a canonical link and preload their main font", async () => {
  const { app } = setup();
  const html = await (await request(app, "/about?lang=en", {}, "alpha.localhost")).text();
  expect(html).toMatch(/<link rel="canonical" href="https?:\/\/alpha\.localhost[^"]*\/about\?lang=en">/);
  expect(html).toMatch(/<link rel="preload" href="\/assets\/fonts\/[\w-]+\.woff" as="font" type="font\/woff" crossorigin>/);
});
