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

process.env.UPLOAD_DIR = mkdtempSync(join(tmpdir(), "design2-"));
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
// smallest believable MP4 / WebM headers (the server checks the first bytes, not the name)
const MP4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 2, 0, 0x69, 0x73, 0x6f, 0x6d, 0x69, 0x73, 0x6f, 0x32, ...new Array(200).fill(7)]);
const SECTIONS_ON = Object.fromEntries(HOME_SECTIONS.map((k, i) => [[`show_${k}`, "1"], [`order_${k}`, String(i + 1)]]).flat());

test("new design settings: button style, spacing, card style, photo hover and heading style", async () => {
  const env = await setup();
  const r = await post(env, env.owner, "/admin/design", { ...DESIGN_BASE, buttonStyle: "outline", spacing: "airy", cardStyle: "shadow", imageHover: "zoom", headingCase: "upper" });
  expect(r.status).toBe(303);
  const t = theme(env);
  expect([t.buttonStyle, t.spacing, t.cardStyle, t.imageHover, t.headingCase]).toEqual(["outline", "airy", "shadow", "zoom", "upper"]);
  const b = bodyTag(await shop(env));
  for (const c of ["bs-outline", "space-airy", "cs-shadow", "hv-zoom", "case-upper"]) expect(b).toContain(c);
});

test("a home section gets its own colour, padding and alignment", async () => {
  const env = await setup();
  await post(env, env.owner, "/admin/design", { ...DESIGN_BASE, homeForm: "1", ...SECTIONS_ON, sbg_rail: "color", scolor_rail: "#123456", spad_rail: "l", salign_rail: "center" });
  expect(theme(env).sectionStyles.rail).toEqual({ bg: "color", color: "#123456", media: null, pad: "l", align: "center" });
  const html = await shop(env);
  expect(html).toMatch(/data-sec="rail"[^>]*style="[^"]*--sec-bg:#123456/);
  expect(html).toMatch(/class="[^"]*sec-pad-l[^"]*sec-center/);
});

test("a home section can have a video background (only real video files are accepted)", async () => {
  const env = await setup();
  const r = await post(env, env.owner, "/admin/design", { ...DESIGN_BASE, homeForm: "1", ...SECTIONS_ON, sbg_rail: "video" }, { smedia_rail: [MP4, "clip.mp4"] });
  expect(r.status).toBe(303);
  const media = theme(env).sectionStyles.rail!.media!;
  expect(media).toMatch(new RegExp(`^${env.a.id}/media/[\\w-]+\\.mp4$`));
  expect(existsSync(join(process.env.UPLOAD_DIR!, media))).toBe(true);
  const html = await shop(env);
  expect(html).toContain(`<video class="sec-video" src="/uploads/${media}"`);
  expect(html).toMatch(/<video class="sec-video"[^>]*muted[^>]*playsinline/);
  const bad = await post(env, env.owner, "/admin/design", { ...DESIGN_BASE, homeForm: "1", ...SECTIONS_ON, sbg_rail: "video" }, { smedia_rail: [new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]), "x.mp4"] });
  expect(bad.headers.get("location")).toContain("err=upload.not_video");
});

test("the home banner can be a video, with the first banner photo as its still picture", async () => {
  const env = await setup();
  const r = await post(env, env.owner, "/admin/pages", {}, { hero_video: [MP4, "hero.mp4"] });
  expect(r.status).toBe(303);
  const v = (env.db.query("SELECT value_ar FROM page_content WHERE store_id = ? AND key = 'hero_video'").get(env.a.id) as any).value_ar;
  expect(v).toMatch(/\.mp4$/);
  const html = await shop(env);
  expect(html).toMatch(new RegExp(`<video class="hero-video"[^>]*src="/uploads/${v}"`));
});

test("videos are sent in parts when a phone asks for a range (iPhones need this)", async () => {
  const env = await setup();
  await post(env, env.owner, "/admin/pages", {}, { hero_video: [MP4, "hero.mp4"] });
  const v = (env.db.query("SELECT value_ar FROM page_content WHERE store_id = ? AND key = 'hero_video'").get(env.a.id) as any).value_ar;
  const r = await request(env.app, `/uploads/${v}`, { headers: { range: "bytes=0-9" } }, "alpha.localhost");
  expect(r.status).toBe(206);
  expect(r.headers.get("content-range")).toBe(`bytes 0-9/${MP4.length}`);
  expect((await r.arrayBuffer()).byteLength).toBe(10);
  expect(r.headers.get("content-type")).toContain("video/mp4");
});

test("choosing a file while 'Page colour' is selected shows that file", async () => {
  const env = await setup();
  await post(env, env.owner, "/admin/design", { ...DESIGN_BASE, homeForm: "1", ...SECTIONS_ON, sbg_rail: "none" }, { smedia_rail: [MP4, "c.mp4"] });
  expect(theme(env).sectionStyles.rail!.bg).toBe("video");
});

test("HEIC photos and iPhone 'High Efficiency' (HEVC) videos aren't taken as background videos", async () => {
  const env = await setup();
  const heic = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0, 0x6d, 0x69, 0x66, 0x31, 0x68, 0x65, 0x69, 0x63, ...new Array(100).fill(1)]);
  const r1 = await post(env, env.owner, "/admin/pages", {}, { hero_video: [heic, "p.heic"] });
  expect(r1.headers.get("location")).toContain("err=upload.not_video");
  const hevc = new Uint8Array([...MP4, ...new TextEncoder().encode("....moov....trak"), 0, 0, 0, 40, ...new TextEncoder().encode("stsd"), 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 24, ...new TextEncoder().encode("hvc1"), ...new Array(30).fill(0)]);
  const r2 = await post(env, env.owner, "/admin/pages", {}, { hero_video: [hevc, "iphone.mov"] });
  expect(r2.headers.get("location")).toContain("err=upload.video_hevc");
});

test("owner forms take several videos at once (up to 200 MB in one save)", async () => {
  const env = await setup();
  const big = { "content-length": String(150 * 1024 * 1024), "content-type": "multipart/form-data; boundary=x", cookie: env.owner.cookie };
  const r = await request(env.app, "/admin/pages", { method: "POST", body: "--x--", headers: big }, "alpha.localhost");
  expect(r.status).not.toBe(413);
  const shop = await request(env.app, "/checkout", { method: "POST", body: "x", headers: big }, "alpha.localhost");
  expect(shop.status).toBe(413);
});
