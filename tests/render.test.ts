import { test, expect } from "bun:test";
import { html, raw, render } from "../src/render/html";
import { themeCss } from "../src/render/theme";
import { t } from "../src/i18n/index";
import { publicLayout } from "../src/render/layout";
import { makeTestDb, makeStore } from "./helpers";
import { DEFAULT_THEME } from "../src/types";

test("html escapes <script> in product name", () => {
  const name = `<script>alert("x")</script>`;
  const out = render(html`<h1>${name}</h1>${raw("<b>ok</b>")}${[html`<i>${"&"}</i>`]}`);
  expect(out).toBe(`<h1>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;</h1><b>ok</b><i>&amp;</i>`);
});

test("ar layout has dir=rtl and lang=ar", async () => {
  const db = makeTestDb();
  const store = makeStore(db, { name: "متجر ليلى" });
  const res = publicLayout({ store, locale: "ar", title: "الرئيسية", description: "", body: html`<p>x</p>`, path: "/" });
  const body = await res.text();
  expect(body).toContain(`<html lang="ar" dir="rtl"`);
  expect(body).toContain("متجر ليلى");
  expect(res.headers.get("content-type")).toContain("text/html");
});

test("en layout has dir=ltr", async () => {
  const db = makeTestDb();
  const store = makeStore(db);
  const body = await publicLayout({ store, locale: "en", title: "Home", description: "", body: html``, path: "/" }).text();
  expect(body).toContain(`<html lang="en" dir="ltr"`);
  expect(body).toContain(">About us<");
  expect(body).toContain(">Sales<");
});

test("themeCss rejects non-hex color and unknown font", () => {
  const css = themeCss({ ...DEFAULT_THEME, primary: "red;}body{display:none", fontHeading: "url(evil)" as any });
  expect(css).not.toContain("display:none");
  expect(css).not.toContain("evil");
  expect(css).toContain(`--c-primary:${DEFAULT_THEME.primary}`);
});

test("t falls back ar→en→key", () => {
  expect(t("en", "nav.home")).toBe("Home");
  expect(t("ar", "nav.home")).toBe("الرئيسية");
  expect(t("ar", "test.only_en" as any)).toBe("Only English");
  expect(t("ar", "does.not.exist" as any)).toBe("does.not.exist");
  expect(t("en", "cart.items", { n: 3 })).toBe("3 items");
});
