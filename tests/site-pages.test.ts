import { test, expect, beforeEach } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { makeTestDb, makeStore, request } from "./helpers";
import { createApp } from "../src/server";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { resetLoginLimits } from "../src/auth/ratelimit";
import { listSitePages, getSitePage } from "../src/catalog/site-pages";
import { exportStore, importPackage, copyStore, encodePackage, decodePackage, MOVE_PARTS, TEMPLATE_PARTS } from "../src/stores/manage";

beforeEach(() => resetLoginLimits());
async function setup() {
  const db = makeTestDb();
  const store = makeStore(db, { slug: "alpha", name: "Alpha" });
  const ownerId = await createUser(db, { storeId: store.id, email: "owner@alpha.ps", password: "correct-horse", role: "owner" });
  const staffId = await createUser(db, { storeId: store.id, email: "sara@alpha.ps", password: "correct-horse", role: "owner", access: "staff" });
  const as = (id: number) => { const s = createSession(db, id); return { cookie: sessionCookie(s.id).split(";")[0], csrf: s.csrf }; };
  return { db, store, app: createApp(db), owner: as(ownerId), staff: as(staffId) };
}
type Env = Awaited<ReturnType<typeof setup>>;
type Who = { cookie: string; csrf: string };
const get = (env: Env, path: string, who?: Who) => request(env.app, path, who ? { headers: { cookie: who.cookie } } : {}, "alpha.localhost");
function post(env: Env, who: Who, path: string, fields: Record<string, string | File>) {
  const fd = new FormData(); fd.set("_csrf", who.csrf);
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return request(env.app, path, { method: "POST", body: fd, headers: { cookie: who.cookie } }, "alpha.localhost");
}
const photo = async () => new File([await sharp({ create: { width: 800, height: 1000, channels: 3, background: "#a33" } }).jpeg().toBuffer()], "p.jpg", { type: "image/jpeg" });
async function newPage(env: Env, en = "Our story", ar = "قصتنا") {
  const r = await post(env, env.owner, "/admin/site-pages", { title_en: en, title_ar: ar });
  expect(r.status).toBe(303);
  return Number(r.headers.get("location")!.match(/\/admin\/site-pages\/(\d+)/)![1]);
}

test("owner adds a page; it gets an address from its English title and appears in the menu", async () => {
  const env = await setup();
  const id = await newPage(env);
  const p = getSitePage(env.db, env.store.id, id)!;
  expect(p.slug).toBe("our-story");
  const shop = await (await get(env, "/p/our-story?lang=en")).text();
  expect(shop).toContain("Our story");
  expect(shop).toMatch(/<nav class="main-nav"[^]*href="\/p\/our-story"/);
});

test("blocks: add heading, text, photo, button and questions; reorder; remove; all show on the page", async () => {
  const env = await setup();
  const id = await newPage(env);
  for (const type of ["heading", "text", "image", "button", "faq"]) await post(env, env.owner, `/admin/site-pages/${id}`, { op: `add:${type}` });
  let p = getSitePage(env.db, env.store.id, id)!;
  expect(p.blocks.map((b) => b.type)).toEqual(["heading", "text", "image", "button", "faq"]);
  const [h, t, img, btn, faq] = p.blocks;
  const fields: Record<string, string | File> = {
    title_en: "Our story", title_ar: "قصتنا", slug: "our-story", in_menu: "1", visible: "1",
    [`b_${h.id}_text_en`]: "Since 1998", [`b_${h.id}_text_ar`]: "منذ 1998",
    [`b_${t.id}_text_en`]: "Three generations of tailors.\n\nMade in Hebron.", [`b_${t.id}_text_ar`]: "ثلاثة أجيال.",
    [`b_${img.id}_file`]: await photo(),
    [`b_${btn.id}_label_en`]: "Visit us", [`b_${btn.id}_label_ar`]: "زورونا", [`b_${btn.id}_link`]: "/contact",
    [`b_${faq.id}_text_en`]: "Do you deliver? | Yes, everywhere.", [`b_${faq.id}_text_ar`]: "هل توصلون؟ | نعم.",
    op: `up:${btn.id}`,
  };
  expect((await post(env, env.owner, `/admin/site-pages/${id}`, fields)).status).toBe(303);
  p = getSitePage(env.db, env.store.id, id)!;
  expect(p.blocks.map((b) => b.type)).toEqual(["heading", "text", "button", "image", "faq"]);
  const media = p.blocks[3].media!;
  expect(existsSync(join(process.env.UPLOAD_DIR!, `${media}-800.webp`))).toBe(true);
  const html = await (await get(env, "/p/our-story?lang=en")).text();
  for (const s of ["Since 1998", "Made in Hebron.", "Visit us", "Do you deliver?", `/uploads/${media}-800.webp`]) expect(html).toContain(s);
  expect(html.indexOf("Visit us")).toBeLessThan(html.indexOf(`/uploads/${media}`));
  await post(env, env.owner, `/admin/site-pages/${id}`, { op: `del:${faq.id}` });
  expect(getSitePage(env.db, env.store.id, id)!.blocks.length).toBe(4);
});

test("the number of pages is limited by what the operator allowed", async () => {
  const env = await setup();
  env.db.query("UPDATE stores SET page_limit = 2 WHERE id = ?").run(env.store.id);
  await newPage(env, "One", "واحد");
  await newPage(env, "Two", "اثنان");
  const r = await post(env, env.owner, "/admin/site-pages", { title_en: "Three", title_ar: "ثلاثة" });
  expect(r.status).toBe(400);
  expect(listSitePages(env.db, env.store.id).length).toBe(2);
  expect(await (await get(env, "/admin/site-pages?lang=en", env.owner)).text()).toContain("2 of 2");
});

test("hidden pages and deleted pages aren't shown to shoppers; staff can't edit pages", async () => {
  const env = await setup();
  const id = await newPage(env);
  await post(env, env.owner, `/admin/site-pages/${id}`, { title_en: "Our story", title_ar: "قصتنا", slug: "our-story", visible: "0" });
  expect((await get(env, "/p/our-story")).status).toBe(404);
  expect((await get(env, "/p/our-story", env.owner)).status).toBe(200);
  expect((await get(env, "/admin/site-pages", env.staff)).status).toBe(302);
  await post(env, env.owner, `/admin/site-pages/${id}/delete`, {});
  expect((await get(env, "/p/our-story", env.owner)).status).toBe(404);
});

test("addresses stay unique and safe", async () => {
  const env = await setup();
  const a = await newPage(env, "Sale!! 50%", "تخفيض");
  const b = await newPage(env, "Sale!! 50%", "تخفيض");
  expect(getSitePage(env.db, env.store.id, a)!.slug).toBe("sale-50");
  expect(getSitePage(env.db, env.store.id, b)!.slug).toBe("sale-50-2");
  const ar = await newPage(env, "", "من نحن");
  expect(getSitePage(env.db, env.store.id, ar)!.slug).toMatch(/^page-\d+$/);
  const r = await post(env, env.owner, `/admin/site-pages/${a}`, { title_en: "x", title_ar: "x", slug: "../admin" });
  expect(r.status).toBe(303);
  expect(getSitePage(env.db, env.store.id, a)!.slug).toBe("admin");
});

test("pages travel with copies and moves, photos included", async () => {
  const env = await setup();
  const id = await newPage(env);
  await post(env, env.owner, `/admin/site-pages/${id}`, { op: "add:image" });
  const bid = getSitePage(env.db, env.store.id, id)!.blocks[0].id;
  await post(env, env.owner, `/admin/site-pages/${id}`, { title_en: "Our story", title_ar: "قصتنا", slug: "our-story", visible: "1", [`b_${bid}_file`]: await photo() });
  const copy = copyStore(env.db, env.store.id, { slug: "beta", name: "Beta", ownerEmail: "o@beta.ps", passwordHash: "h", parts: TEMPLATE_PARTS });
  const cp = listSitePages(env.db, copy)[0];
  expect(cp.slug).toBe("our-story");
  expect(cp.blocks[0].media!.startsWith(`${copy}/`)).toBe(true);
  expect(existsSync(join(process.env.UPLOAD_DIR!, `${cp.blocks[0].media}-800.webp`))).toBe(true);
  const other = makeTestDb();
  const pkg = decodePackage(new Uint8Array(await new Response(encodePackage(exportStore(env.db, env.store.id, MOVE_PARTS))).arrayBuffer()));
  const nid = importPackage(other, pkg, { slug: "alpha", name: "Alpha" });
  expect(listSitePages(other, nid)[0].blocks[0].media!.startsWith(`${nid}/`)).toBe(true);
});

test("replaced, removed and deleted-page videos are cleaned up from disk", async () => {
  const env = await setup();
  const MP4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 2, 0, ...new Array(64).fill(7)]);
  const vid = () => new File([MP4], "v.mp4", { type: "video/mp4" });
  const id = await newPage(env);
  await post(env, env.owner, `/admin/site-pages/${id}`, { op: "add:video" });
  const bid = getSitePage(env.db, env.store.id, id)!.blocks[0].id;
  await post(env, env.owner, `/admin/site-pages/${id}`, { [`b_${bid}_file`]: vid() });
  const first = getSitePage(env.db, env.store.id, id)!.blocks[0].media!;
  await post(env, env.owner, `/admin/site-pages/${id}`, { [`b_${bid}_file`]: vid() });
  const second = getSitePage(env.db, env.store.id, id)!.blocks[0].media!;
  expect(first).not.toBe(second);
  expect(existsSync(join(process.env.UPLOAD_DIR!, first))).toBe(false);
  await post(env, env.owner, `/admin/site-pages/${id}`, { op: `del:${bid}` });
  expect(existsSync(join(process.env.UPLOAD_DIR!, second))).toBe(false);
  await post(env, env.owner, `/admin/site-pages/${id}`, { op: "add:banner" });
  const b2 = getSitePage(env.db, env.store.id, id)!.blocks[0].id;
  await post(env, env.owner, `/admin/site-pages/${id}`, { [`b_${b2}_file`]: vid() });
  const third = getSitePage(env.db, env.store.id, id)!.blocks[0].media!;
  await post(env, env.owner, `/admin/site-pages/${id}/delete`, {});
  expect(existsSync(join(process.env.UPLOAD_DIR!, third))).toBe(false);
});
