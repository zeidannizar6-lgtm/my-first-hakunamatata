import { test, expect } from "bun:test";
import { setup, owner } from "./round4-helpers";
import { request } from "./helpers";

test("every owner page has the phone preview of the shop, open by default on the Design page", async () => {
  const env = await setup();
  const design = await (await owner(env, "/admin/design?lang=en")).text();
  expect(design).toContain("data-pv-toggle");
  expect(design).toMatch(/<aside class="a-pv"[^>]*data-auto="1"/);
  expect(design).toContain('data-src="/?lang=en"');
  expect(design).toContain('data-pv-mode="shop"');
  expect(design).toContain('data-pv-mode="panel"');
  // inside the preview the panel hides its own preview, so it never nests
  expect(design).toContain('window.self !== window.top');
  const products = await (await owner(env, "/admin/products?lang=en")).text();
  expect(products).toMatch(/<aside class="a-pv"[^>]*data-auto=""/);
});

test("the shop may be shown inside its own panel but not on other sites", async () => {
  const env = await setup();
  const r = await request(env.app, "/", {}, "alpha.localhost");
  expect(r.headers.get("content-security-policy")).toContain("frame-ancestors 'self'");
});
