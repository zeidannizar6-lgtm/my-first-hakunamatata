import { test, expect } from "bun:test";
import { sanitizeTheme } from "../src/render/theme";
import { DEFAULT_THEME, HEADER_STYLES, FOOTER_STYLES } from "../src/types";
import { socialUrl } from "../src/render/layout";
import { BRAND_PATHS } from "../src/render/brand-icons";
import { setup, shop, post } from "./round4-helpers";

test("every header and footer in the library is kept by the theme check; unknown ones fall back to the defaults", () => {
  for (const h of HEADER_STYLES) expect(sanitizeTheme({ ...DEFAULT_THEME, headerStyle: h }).headerStyle).toBe(h);
  for (const f of FOOTER_STYLES) expect(sanitizeTheme({ ...DEFAULT_THEME, footerStyle: f }).footerStyle).toBe(f);
  expect(sanitizeTheme({ ...DEFAULT_THEME, headerStyle: "weird" as any }).headerStyle).toBe("float");
  expect(sanitizeTheme({ ...DEFAULT_THEME, footerStyle: "weird" as any }).footerStyle).toBe("dark");
  expect(sanitizeTheme({ ...DEFAULT_THEME, socialStyle: "nope" as any }).socialStyle).toBe("brand");
});

test("the shop wears the chosen header and footer as classes, and saving them on the Design page works", async () => {
  const env = await setup();
  await post(env, "/admin/design", { headerStyle: "stack", footerStyle: "boxed", socialStyle: "mono" });
  const page = await shop(env, "/");
  expect(page).toContain("head-stack");
  expect(page).toContain("foot-boxed");
  expect(page).toContain("social-mono");
});

test("social links: usernames or the app's own links only; anything else is dropped", () => {
  expect(socialUrl("facebook", "Al.Hafiri")).toBe("https://facebook.com/Al.Hafiri");
  expect(socialUrl("facebook", "https://www.facebook.com/Al.Hafiri")).toBe("https://www.facebook.com/Al.Hafiri");
  expect(socialUrl("facebook", "https://evil.example/x")).toBeNull();
  expect(socialUrl("facebook", "javascript:alert(1)")).toBeNull();
  expect(socialUrl("tiktok", "@alhafiri")).toBe("https://www.tiktok.com/@alhafiri");
  expect(socialUrl("snapchat", "alhafiri")).toBe("https://snapchat.com/add/alhafiri");
  expect(socialUrl("tiktok", "")).toBeNull();
});

test("the footer shows the real Facebook, Instagram and WhatsApp marks once the owner adds the accounts", async () => {
  const env = await setup();
  await post(env, "/admin/settings", { name: "Alpha", whatsapp: "0591234567", instagram: "alpha.shop", facebook: "alpha.page", tiktok: "alpha", defaultLocale: "ar" });
  const page = await shop(env, "/");
  for (const b of ["instagram", "facebook", "whatsapp", "tiktok"] as const) {
    expect(page).toContain(`brand-${b}`);
    expect(page).toContain(BRAND_PATHS[b].slice(0, 40));
  }
  expect(page).toContain('href="https://facebook.com/alpha.page"');
});

test("3D effects: off by default, saved from the Design page, and the shop loads the script only when one is on", async () => {
  expect(DEFAULT_THEME.fx3d).toEqual([]);
  expect(sanitizeTheme({ ...DEFAULT_THEME, fx3d: ["tilt", "bogus", "ring"] as any }).fx3d).toEqual(["tilt", "ring"]);
  const env = await setup();
  expect(await shop(env, "/")).not.toContain("fx3d.js");
  await post(env, "/admin/design", { fxForm: "1", fx3d: ["tilt", "ring", "float"] });
  const page = await shop(env, "/");
  expect(page).toContain("fx3d.js");
  expect(page).toMatch(/fx-tilt fx-ring fx-float/);
  await post(env, "/admin/design", { fxForm: "1" });
  expect(await shop(env, "/")).not.toContain("fx3d.js");
});

test("icon style: four choices, the shop wears the chosen one, and every icon carries a Classic shape where one exists", async () => {
  const { icons } = await import("../src/render/icons");
  expect(sanitizeTheme({ ...DEFAULT_THEME, iconStyle: "classic" }).iconStyle).toBe("classic");
  expect(sanitizeTheme({ ...DEFAULT_THEME, iconStyle: "odd" as any }).iconStyle).toBe("line");
  expect(String(icons.bag(20))).toContain('class="i-md"');
  expect(String(icons.whatsapp(20))).not.toContain("i-md");
  const env = await setup();
  await post(env, "/admin/design", { iconStyle: "classic" });
  expect(await shop(env, "/")).toContain("icons-classic");
});
