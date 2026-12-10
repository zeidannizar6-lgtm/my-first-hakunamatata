import { test, expect } from "bun:test";
import { LOOKS, LOOK_FAMILIES, lookById } from "../src/catalog/looks";
import { FONTS, AR_FONTS, sanitizeTheme, onColor } from "../src/render/theme";
import { DEFAULT_THEME } from "../src/types";

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test("there are at least 40 ready-made looks, each with its own id, names in both languages and a family", () => {
  expect(LOOKS.length).toBeGreaterThanOrEqual(40);
  expect(new Set(LOOKS.map((l) => l.id)).size).toBe(LOOKS.length);
  for (const l of LOOKS) {
    expect(l.en.length).toBeGreaterThan(1);
    expect(l.ar.length).toBeGreaterThan(1);
    expect(LOOK_FAMILIES.map((f) => f.id)).toContain(l.family);
  }
  expect(lookById(LOOKS[3].id)).toBe(LOOKS[3]);
});

test("every look is complete and survives the theme check unchanged (valid fonts and options)", () => {
  for (const l of LOOKS) {
    const t = sanitizeTheme({ ...DEFAULT_THEME, ...l.theme });
    for (const [k, v] of Object.entries(l.theme)) expect([l.id, k, (t as any)[k]]).toEqual([l.id, k, v]);
    expect(l.theme.fontHeading in FONTS && l.theme.fontBody in FONTS).toBe(true);
    expect(l.theme.fontArHeading in AR_FONTS && l.theme.fontArBody in AR_FONTS).toBe(true);
  }
});

test("every look is readable: text on background, and button and sale-tag colours with their text", () => {
  for (const l of LOOKS) {
    const t = l.theme;
    expect([l.id, "text", contrast(t.text, t.bg) >= 4.5]).toEqual([l.id, "text", true]);
    expect([l.id, "primary", contrast(t.primary, onColor(t.primary)) >= 4.5]).toEqual([l.id, "primary", true]);
    expect([l.id, "accent", contrast(t.accent, onColor(t.accent)) >= 3]).toEqual([l.id, "accent", true]);
    expect([l.id, "primary on bg", contrast(t.primary, t.bg) >= 3]).toEqual([l.id, "primary on bg", true]);
  }
});

test("looks differ from each other (no two share all four colours)", () => {
  const keys = LOOKS.map((l) => [l.theme.primary, l.theme.accent, l.theme.bg, l.theme.text].join());
  expect(new Set(keys).size).toBe(LOOKS.length);
});

test("whatever accent a look (or owner) picks, the shop adjusts it just enough for readable sale tags and prices", async () => {
  const { accentSurface, inkOn, contrastRatio } = await import("../src/render/theme");
  for (const l of LOOKS) {
    const s = accentSurface(l.theme.accent);
    expect([l.id, contrastRatio(s, onColor(s)) >= 4.5]).toEqual([l.id, true]);
    expect([l.id, contrastRatio(inkOn(l.theme.accent, l.theme.bg), l.theme.bg) >= 4.5]).toEqual([l.id, true]);
  }
  expect(accentSurface("#8e3b5c")).toBe("#8e3b5c"); // already readable: unchanged
});

test("softer note text stays readable on every look's background", async () => {
  const { mutedOn, contrastRatio } = await import("../src/render/theme");
  for (const l of LOOKS) expect([l.id, contrastRatio(mutedOn(l.theme.text, l.theme.bg), l.theme.bg) >= 4.5]).toEqual([l.id, true]);
});

test("the library: 150+ looks, unique names in both languages, every family used, and the first 46 looks keep their ids and order", async () => {
  const { HEADER_STYLES, FOOTER_STYLES } = await import("../src/types");
  expect(LOOKS.length).toBeGreaterThanOrEqual(150);
  expect(new Set(LOOKS.map((l) => l.en.toLowerCase())).size).toBe(LOOKS.length);
  expect(new Set(LOOKS.map((l) => l.ar)).size).toBe(LOOKS.length);
  for (const f of LOOK_FAMILIES) expect([f.id, LOOKS.filter((l) => l.family === f.id).length >= 4]).toEqual([f.id, true]);
  expect(LOOKS.slice(0, 6).map((l) => l.id)).toEqual(["classic-tailor", "oxford", "heritage", "navy-club", "gentleman", "city-modern"]);
  expect(LOOKS[45].id).toBe("sea-breeze");
  // the header and footer library is shown off by the looks
  for (const h of HEADER_STYLES) expect([h, LOOKS.some((l) => l.theme.headerStyle === h)]).toEqual([h, true]);
  for (const f of FOOTER_STYLES) expect([f, LOOKS.some((l) => l.theme.footerStyle === f)]).toEqual([f, true]);
});

test("looks in the same family don't look alike: close colours never come with the same fonts, header and footer", () => {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const dist = (a: string, b: string) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
  for (const f of LOOK_FAMILIES) {
    const fam = LOOKS.filter((l) => l.family === f.id);
    for (let i = 0; i < fam.length; i++) for (let j = i + 1; j < fam.length; j++) {
      const a = fam[i].theme, b = fam[j].theme;
      const close = dist(a.primary, b.primary) + dist(a.accent, b.accent) + dist(a.bg, b.bg) < 60;
      const sameDress = a.fontHeading === b.fontHeading && a.headerStyle === b.headerStyle && a.footerStyle === b.footerStyle;
      expect([fam[i].id, fam[j].id, close && sameDress]).toEqual([fam[i].id, fam[j].id, false]);
    }
  }
});
