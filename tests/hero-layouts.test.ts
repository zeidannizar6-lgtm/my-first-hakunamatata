import { test, expect } from "bun:test";
import { existsSync, readFileSync } from "fs";
import { HERO_LAYOUTS, HERO_IDS } from "../src/render/hero-layouts";
import { sanitizeTheme } from "../src/render/theme";
import { DEFAULT_THEME } from "../src/types";
import { setup, shop, post, owner } from "./round4-helpers";

/** split a selector list on its top-level commas (not the ones inside :is(...)) */
const splitTop = (sel: string) => { const out: string[] = []; let depth = 0, cur = ""; for (const ch of sel) { if (ch === "(") depth++; if (ch === ")") depth--; if (ch === "," && !depth) { out.push(cur); cur = ""; } else cur += ch; } return [...out, cur]; };
const css = (id: string) => readFileSync(new URL(`../public/heroes/${id}.css`, import.meta.url), "utf8");

test("there are more than 50 banner layouts, each with a unique id, both names and a drawn thumbnail", () => {
  expect(HERO_LAYOUTS.length).toBeGreaterThan(50);
  expect(new Set(HERO_IDS).size).toBe(HERO_IDS.length);
  // the body class is hero-<id>, so an id must not clash with a part of the banner itself
  const parts = ["grid", "media", "copy", "name", "title", "logo", "actions", "scroll", "video", "tiles", "band", "ring"];
  for (const h of HERO_LAYOUTS) {
    expect(parts).not.toContain(h.id);
    expect(h.id).toMatch(/^[a-z]+$/);
    expect(h.en.length).toBeGreaterThan(2);
    expect(h.ar).toMatch(/[؀-ۿ]/);
    expect(h.thumb).toMatch(/<(rect|circle|path|ellipse)/);
  }
});

test("every new layout has its own small style file that only styles its own banner", () => {
  for (const h of HERO_LAYOUTS.filter((x) => x.css)) {
    expect(existsSync(new URL(`../public/heroes/${h.id}.css`, import.meta.url))).toBe(true);
    const text = css(h.id).replace(/\/\*[\s\S]*?\*\//g, "");
    // every rule's selectors (inside or outside @media) mention .hero-<id>
    for (const m of text.matchAll(/(?:^|[;}])\s*([^\s@{};][^{};]*)\{/g)) {
      const sel = m[1].trim();
      if (!sel) continue;
      for (const part of splitTop(sel)) expect(`${h.id}: ${part.trim()} → ${part.includes(`.hero-${h.id}`)}`).toEndWith("true");
    }
    expect(text.length).toBeLessThan(8000);
  }
});

test("the theme check keeps every layout and turns unknown ones back into the default", () => {
  for (const id of HERO_IDS) expect(sanitizeTheme({ ...DEFAULT_THEME, heroStyle: id }).heroStyle).toBe(id);
  expect(sanitizeTheme({ ...DEFAULT_THEME, heroStyle: "x\"><script>" }).heroStyle).toBe(DEFAULT_THEME.heroStyle);
});

test("choosing a layout on the Design page saves it; the shop then loads only that layout's styles and parts", async () => {
  const env = await setup();
  const design = await (await owner(env, "/admin/design?lang=en")).text();
  for (const h of HERO_LAYOUTS) expect(design).toContain(`name="heroStyle" value="${h.id}"`);
  expect(design).toContain('data-more="9"');

  await post(env, "/admin/design", { heroStyle: "sticker" });
  let page = await shop(env, "/");
  expect(page).toContain("hero-sticker");
  expect(page).toContain("/assets/heroes/sticker.css");
  expect(page).toContain('class="hero-ring"');
  expect(page).not.toContain('class="hero-band"');
  expect(page).not.toContain("/assets/heroes/glass.css");

  await post(env, "/admin/design", { heroStyle: "editorial" });
  page = await shop(env, "/");
  expect(page).not.toContain("/assets/heroes/");
  expect(page).not.toContain('class="hero-ring"');
  expect(page).not.toContain('class="hero-tiles"');
});

test("?hero= previews a layout without saving it, and only real layout names are accepted", async () => {
  const env = await setup();
  const pv = await shop(env, "/?hero=sash");
  expect(pv).toContain("hero-sash");
  expect(pv).toContain('class="hero-band"');
  expect(pv).toContain("/assets/heroes/sash.css");
  const bad = await shop(env, "/?hero=" + encodeURIComponent('x"><script>alert(1)</script>'));
  expect(bad).not.toContain("<script>alert(1)");
  expect(bad).toContain(`hero-${DEFAULT_THEME.heroStyle}`);
  // the saved choice didn't change
  expect(await shop(env, "/")).not.toContain("hero-sash");
});

test("the moving name band and the ring show the shop's name as text, never as code", async () => {
  const env = await setup();
  env.db.query("UPDATE stores SET name = ? WHERE id = ?").run(`<img src=x onerror=alert(1)>`, env.store.id);
  for (const id of ["sash", "sticker", "polaroid"]) {
    const page = await shop(env, `/?hero=${id}`);
    expect(page).not.toContain("<img src=x");
  }
});
