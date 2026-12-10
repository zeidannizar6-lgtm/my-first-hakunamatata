// More design options: layout choices, uploaded fonts, tab icon, sharing photo, home sections, page banners.
import { test, expect, beforeEach } from "bun:test";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import type { Database } from "bun:sqlite";
import { makeTestDb, makeStore, request, type App } from "./helpers";
import { createApp } from "../src/server";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { resetLoginLimits } from "../src/auth/ratelimit";
import { createCategory, createProduct, addImage } from "../src/catalog/products";
import { resolveStore } from "../src/stores/resolve";
import { sanitizeTheme, themeCss, HOME_SECTIONS, FONTS, AR_FONTS } from "../src/render/theme";
import { DEFAULT_THEME, type Store } from "../src/types";

process.env.UPLOAD_DIR = mkdtempSync(join(tmpdir(), "design-"));
beforeEach(() => resetLoginLimits());

type Who = { cookie: string; csrf: string };
type Env = { db: Database; app: App; a: Store; owner: Who; staff: Who };
const login = (db: Database, uid: number): Who => { const s = createSession(db, uid); return { cookie: sessionCookie(s.id).split(";")[0], csrf: s.csrf }; };
async function setup(): Promise<Env> {
  const db = makeTestDb();
  const a = makeStore(db, { slug: "alpha", name: "Alpha" });
  const cat = createCategory(db, a.id, { nameAr: "جاكيتات", nameEn: "Jackets" });
  const p = createProduct(db, a.id, { categoryId: cat, nameAr: "ج", nameEn: "Jacket", descAr: "", descEn: "", price: 1000, oldPrice: 2000, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "", stock: 2 }] });
  addImage(db, a.id, p, `${a.id}/jacket`);
  const ownerId = await createUser(db, { storeId: a.id, email: "owner@alpha.ps", password: "correct-horse", role: "owner" });
  const staffId = await createUser(db, { storeId: a.id, email: "staff@alpha.ps", password: "staff-pass-1", role: "owner", access: "staff" });
  return { db, app: createApp(db), a, owner: login(db, ownerId), staff: login(db, staffId) };
}
const theme = (env: Env) => resolveStore(env.db, "alpha.localhost")!.theme;
const setTheme = (env: Env, patch: Record<string, unknown>) =>
  env.db.query("UPDATE stores SET theme_json = ? WHERE id = ?").run(JSON.stringify({ ...theme(env), ...patch }), env.a.id);
const shop = async (env: Env, path = "/?lang=en") => (await request(env.app, path, {}, "alpha.localhost")).text();
const bodyTag = (html: string) => html.match(/<body[^>]*>/)![0];
function post(env: Env, who: Who, path: string, fields: Record<string, string | Blob>, files: Record<string, [Uint8Array, string]> = {}) {
  const fd = new FormData();
  fd.set("_csrf", who.csrf);
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  for (const [k, [bytes, name]] of Object.entries(files)) fd.append(k, new File([bytes], name));
  return request(env.app, path, { method: "POST", body: fd, headers: { cookie: who.cookie } }, "alpha.localhost");
}
const DESIGN_BASE = { name: "Alpha", primary: "#231b2e", accent: "#8e3b5c", bg: "#f1eef3", text: "#231b2e", fontHeading: "anton", fontBody: "dmsans", fontArHeading: "elmessiri", fontArBody: "plexar", radius: "round", heroStyle: "editorial" };
const fontBytes = (magic: number[], size = 64) => { const b = new Uint8Array(size); b.set(magic); return b; };
const WOFF2 = [0x77, 0x4f, 0x46, 0x32], WOFF = [0x77, 0x4f, 0x46, 0x46], TTF = [0x00, 0x01, 0x00, 0x00], OTF = [0x4f, 0x54, 0x54, 0x4f];
const png = (w = 256, h = 256) => sharp({ create: { width: w, height: h, channels: 3, background: "#cc3355" } }).png().toBuffer().then((b) => new Uint8Array(b));

// ---------- saved themes ----------
test("older saved themes get a default for every new option", () => {
  const t = sanitizeTheme({ primary: "#111111" } as any);
  expect(t).toMatchObject({ headerStyle: "float", logoPlace: "center", footerStyle: "dark", footerName: true, cardShape: "portrait", gridCols: 4, phoneCols: 2, textSize: "m", motion: "full", faviconPath: null, sharePath: null, customFonts: [] });
  expect(t.homeSections).toEqual([...HOME_SECTIONS]);
});

test("unknown option values fall back to defaults; home sections keep known ones once, in order", () => {
  const t = sanitizeTheme({ headerStyle: "giant", logoPlace: "moon", footerStyle: "neon", footerName: "yes", cardShape: "circle", gridCols: 9, phoneCols: 0, textSize: "xxl", motion: "wild", homeSections: ["rail", "bogus", "rail", "sale"], sectionsV: 2 } as any);
  expect(t).toMatchObject({ headerStyle: "float", logoPlace: "center", footerStyle: "dark", footerName: true, cardShape: "portrait", gridCols: 4, phoneCols: 2, textSize: "m", motion: "full" });
  expect(t.homeSections).toEqual(["rail", "sale"]);
  expect(sanitizeTheme({ homeSections: [], sectionsV: 2 } as any).homeSections).toEqual([]);
});

test("a theme saved before the new shop sections gets them once, next to their neighbours; removing one later sticks", () => {
  const old = sanitizeTheme({ homeSections: ["features", "intro", "categories", "rail", "sale", "insta"] } as any);
  expect(old.homeSections).toEqual(["features", "intro", "coming", "categories", "collections", "rail", "best", "sale", "reviews", "insta"]);
  expect(sanitizeTheme({ ...old, homeSections: old.homeSections.filter((k) => k !== "best") }).homeSections).not.toContain("best");
});

test("there are more built-in fonts to pick from, each with its own file", () => {
  expect(Object.keys(FONTS).length).toBeGreaterThanOrEqual(13);
  expect(Object.keys(AR_FONTS).length).toBeGreaterThanOrEqual(13);
  for (const f of [...Object.values(FONTS), ...Object.values(AR_FONTS)]) {
    for (const m of (f.face ?? "").matchAll(/url\(\/assets\/fonts\/([\w-]+\.woff)\)/g)) expect(existsSync(join("public/fonts", m[1]))).toBe(true);
  }
});

// ---------- uploaded fonts in the page CSS ----------
test("an uploaded font gets a generated family name; the owner's label never reaches the page CSS", () => {
  const t = sanitizeTheme({ customFonts: [{ id: "a1b2c3d4", name: "My </style><script>x</script>", file: "1/fonts/a1b2c3d4.woff2", format: "woff2" }], fontHeading: "u:a1b2c3d4", fontArHeading: "u:a1b2c3d4" } as any);
  const en = themeCss(t, "en"), ar = themeCss(t, "ar");
  expect(en).toContain('@font-face{font-family:"cf-a1b2c3d4";src:url(/uploads/1/fonts/a1b2c3d4.woff2) format("woff2");font-display:swap}');
  expect(en).toContain('--f-head:"cf-a1b2c3d4"');
  expect(ar).toContain('--f-ar-head:"cf-a1b2c3d4"');
  for (const css of [en, ar]) { expect(css).not.toContain("</style>"); expect(css).not.toContain("script"); expect(css).not.toContain("My "); }
});

test("bad font entries are dropped and choices that pointed at them fall back", () => {
  const t = sanitizeTheme({ customFonts: [
    { id: "../x", name: "a", file: "1/fonts/x.woff2", format: "woff2" },
    { id: "abcd1234", name: "b", file: "../../etc/passwd", format: "woff2" },
    { id: "abcd1235", name: "c", file: "1/fonts/abcd1235.exe", format: "exe" },
    { id: "abcd1236", name: "d", file: "1/fonts/abcd1236.ttf", format: "woff2" },
  ], fontHeading: "u:abcd1234", fontBody: "u:nope" } as any);
  expect(t.customFonts).toEqual([]);
  expect(t.fontHeading).toBe(DEFAULT_THEME.fontHeading);
  expect(t.fontBody).toBe(DEFAULT_THEME.fontBody);
});

// ---------- font upload ----------
test("the owner uploads a font, picks it, and the shop loads it", async () => {
  const env = await setup();
  const res = await post(env, env.owner, "/admin/design/fonts", { fontName: "Brand serif" }, { font: [fontBytes(WOFF2), "brand.woff2"] });
  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/admin/design?ok=font_added#fonts");
  const [f] = theme(env).customFonts;
  expect(f).toMatchObject({ name: "Brand serif", format: "woff2" });
  expect(f.file).toBe(`${env.a.id}/fonts/${f.id}.woff2`);
  expect(existsSync(join(process.env.UPLOAD_DIR!, f.file))).toBe(true);
  const served = await request(env.app, `/uploads/${f.file}`, {}, "alpha.localhost");
  expect(served.status).toBe(200);
  expect(served.headers.get("content-type")).toContain("font/woff2");
  expect(await (await request(env.app, "/admin/design", { headers: { cookie: env.owner.cookie } }, "alpha.localhost")).text()).toContain(`value="u:${f.id}"`);
  await post(env, env.owner, "/admin/design", { ...DESIGN_BASE, fontHeading: `u:${f.id}` });
  expect(theme(env).fontHeading).toBe(`u:${f.id}`);
  expect(await shop(env)).toContain(`font-family:"cf-${f.id}"`);
});

test("woff, ttf and otf files are accepted too, by their content", async () => {
  const env = await setup();
  for (const [magic, fmt] of [[WOFF, "woff"], [TTF, "truetype"], [OTF, "opentype"]] as const) {
    await post(env, env.owner, "/admin/design/fonts", { fontName: fmt }, { font: [fontBytes([...magic]), "font.bin"] });
  }
  expect(theme(env).customFonts.map((f) => f.format)).toEqual(["woff", "truetype", "opentype"]);
});

test("files that are not fonts are refused whatever they are called, and so are huge ones", async () => {
  const env = await setup();
  const r1 = await post(env, env.owner, "/admin/design/fonts", { fontName: "x" }, { font: [await png(), "sneaky.woff2"] });
  expect(r1.headers.get("location")).toBe("/admin/design?err=font.not_font#fonts");
  const r2 = await post(env, env.owner, "/admin/design/fonts", { fontName: "x" }, { font: [fontBytes(WOFF2, 3 * 1024 * 1024 + 1), "big.woff2"] });
  expect(r2.headers.get("location")).toBe("/admin/design?err=font.too_big#fonts");
  expect(theme(env).customFonts).toEqual([]);
});

test("a store can keep up to 8 uploaded fonts", async () => {
  const env = await setup();
  for (let i = 0; i < 8; i++) await post(env, env.owner, "/admin/design/fonts", { fontName: `f${i}` }, { font: [fontBytes(WOFF2), "f.woff2"] });
  const r = await post(env, env.owner, "/admin/design/fonts", { fontName: "one more" }, { font: [fontBytes(WOFF2), "f.woff2"] });
  expect(r.headers.get("location")).toBe("/admin/design?err=font.too_many#fonts");
  expect(theme(env).customFonts).toHaveLength(8);
});

test("removing a font deletes its file and resets choices that used it", async () => {
  const env = await setup();
  await post(env, env.owner, "/admin/design/fonts", { fontName: "Gone soon" }, { font: [fontBytes(WOFF2), "g.woff2"] });
  const [f] = theme(env).customFonts;
  await post(env, env.owner, "/admin/design", { ...DESIGN_BASE, fontBody: `u:${f.id}` });
  const r = await post(env, env.owner, `/admin/design/fonts/${f.id}/delete`, {});
  expect(r.status).toBe(303);
  expect(theme(env).customFonts).toEqual([]);
  expect(theme(env).fontBody).toBe(DEFAULT_THEME.fontBody);
  expect(existsSync(join(process.env.UPLOAD_DIR!, f.file))).toBe(false);
});

test("staff can't upload fonts or change the design", async () => {
  const env = await setup();
  const r = await post(env, env.staff, "/admin/design/fonts", { fontName: "x" }, { font: [fontBytes(WOFF2), "x.woff2"] });
  expect(r.headers.get("location")).toBe("/admin/products");
  await post(env, env.staff, "/admin/design", { ...DESIGN_BASE, headerStyle: "solid" });
  expect(theme(env).customFonts).toEqual([]);
  expect(theme(env).headerStyle).toBe("float");
});

// ---------- layout options ----------
test("layout choices are saved from the Design page and change the shop", async () => {
  const env = await setup();
  await post(env, env.owner, "/admin/design", {
    ...DESIGN_BASE, headerStyle: "solid", logoPlace: "start", footerStyle: "light", footerName: "0", cardShape: "square", gridCols: "3", phoneCols: "1", textSize: "l", motion: "calm",
    homeForm: "1", show_rail: "1", order_rail: "1", show_categories: "1", order_categories: "2", order_features: "3",
  });
  expect(theme(env)).toMatchObject({ headerStyle: "solid", logoPlace: "start", footerStyle: "light", footerName: false, cardShape: "square", gridCols: 3, phoneCols: 1, textSize: "l", motion: "calm", homeSections: ["rail", "categories"] });
  const html = await shop(env);
  for (const cls of ["head-solid", "logo-start", "foot-light", "cards-square", "cols-3", "pcols-1", "text-l", "motion-calm"]) expect(bodyTag(html)).toContain(cls);
  expect(html).not.toContain("data-wordmark");
  expect(html).not.toContain('class="features');
  expect(html.indexOf("rail-section")).toBeLessThan(html.indexOf("cat-grid"));
});

test("saving the design without the home sections part keeps the sections as they were", async () => {
  const env = await setup();
  setTheme(env, { homeSections: ["sale", "rail"] });
  await post(env, env.owner, "/admin/design", { ...DESIGN_BASE });
  expect(theme(env).homeSections).toEqual(["sale", "rail"]);
});

test("every value of every layout option renders", async () => {
  const env = await setup();
  const cases: [string, unknown, string][] = [
    ["headerStyle", "float", "head-float"], ["headerStyle", "solid", "head-solid"],
    ["logoPlace", "center", "logo-center"], ["logoPlace", "start", "logo-start"],
    ["footerStyle", "dark", "foot-dark"], ["footerStyle", "light", "foot-light"],
    ["cardShape", "portrait", "cards-portrait"], ["cardShape", "square", "cards-square"], ["cardShape", "tall", "cards-tall"],
    ["gridCols", 3, "cols-3"], ["gridCols", 4, "cols-4"], ["phoneCols", 1, "pcols-1"], ["phoneCols", 2, "pcols-2"],
    ["textSize", "s", "text-s"], ["textSize", "m", "text-m"], ["textSize", "l", "text-l"],
    ["motion", "full", "motion-full"], ["motion", "calm", "motion-calm"], ["motion", "off", "motion-off"],
  ];
  for (const [k, v, cls] of cases) {
    setTheme(env, { [k]: v });
    for (const path of ["/?lang=en", "/store?lang=ar"]) expect(bodyTag(await shop(env, path))).toContain(cls);
  }
  setTheme(env, { footerName: true });
  expect(await shop(env)).toContain("data-wordmark");
});

// ---------- tab icon and sharing photo ----------
test("the owner sets a tab icon and a sharing photo", async () => {
  const env = await setup();
  const r = await post(env, env.owner, "/admin/design", { ...DESIGN_BASE }, { favicon: [await png(300, 300), "icon.png"], share: [await png(1600, 1000), "share.png"] });
  expect(r.headers.get("location")).toBe("/admin/design?ok=saved");
  const t = theme(env);
  expect(t.faviconPath).toMatch(new RegExp(`^${env.a.id}/[\\w-]+$`));
  expect(t.sharePath).toMatch(new RegExp(`^${env.a.id}/[\\w-]+$`));
  for (const f of [`${t.faviconPath}-32.png`, `${t.faviconPath}-180.png`, `${t.sharePath}-share.jpg`]) expect(existsSync(join(process.env.UPLOAD_DIR!, f))).toBe(true);
  const contact = await shop(env, "/contact?lang=en");
  expect(contact).toContain(`<link rel="icon" href="/uploads/${t.faviconPath}-32.png" type="image/png" sizes="32x32">`);
  expect(contact).toContain(`<link rel="apple-touch-icon" href="/uploads/${t.faviconPath}-180.png">`);
  expect(contact).toContain(`<meta property="og:image" content="http://alpha.localhost/uploads/${t.sharePath}-share.jpg">`);
  const meta = await sharp(join(process.env.UPLOAD_DIR!, `${t.sharePath}-share.jpg`)).metadata();
  expect([meta.width, meta.height]).toEqual([1200, 630]);
  await post(env, env.owner, "/admin/design", { ...DESIGN_BASE, removeFavicon: "1", removeShare: "1" });
  expect(theme(env)).toMatchObject({ faviconPath: null, sharePath: null });
  expect(await shop(env, "/contact?lang=en")).toContain('<link rel="icon" href="/favicon.svg"');
});

test("a tab icon that is not a picture is refused", async () => {
  const env = await setup();
  const r = await post(env, env.owner, "/admin/design", { ...DESIGN_BASE }, { favicon: [fontBytes(WOFF2), "icon.png"] });
  expect(r.headers.get("location")).toBe("/admin/design?err=upload.not_image");
  expect(theme(env).faviconPath).toBeNull();
});

// ---------- page banners ----------
test("the Store, Sales and Contact pages can have their own banner photo", async () => {
  const env = await setup();
  const img = await png(1600, 900);
  await post(env, env.owner, "/admin/pages", {}, { store_banner: [img, "a.png"], sales_banner: [img, "b.png"], contact_banner: [img, "c.png"] });
  for (const path of ["/store?lang=en", "/sales?lang=en", "/contact?lang=en"]) {
    const html = await shop(env, path);
    expect(html).toMatch(/class="page-hero [^"]*has-image/);
    expect(html).toMatch(/class="page-hero-img" src="\/uploads\/\d+\/[\w-]+-1600\.webp"/);
  }
  await post(env, env.owner, "/admin/pages", { remove_store_banner: "1" });
  expect(await shop(env, "/store?lang=en")).not.toContain("page-hero-img");
});
