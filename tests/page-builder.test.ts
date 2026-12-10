import { test, expect } from "bun:test";
import { sanitizeTheme } from "../src/render/theme";
import { DEFAULT_THEME, HOME_SECTIONS } from "../src/types";
import { setPageContent } from "../src/catalog/content";
import { saveCollection } from "../src/catalog/collections";
import { setup, shop, post, owner, type Env } from "./round4-helpers";

const themeOf = (env: Env) => JSON.parse((env.db.query("SELECT theme_json t FROM stores WHERE id = ?").get(env.store.id) as any).t);
// the Design form as the page sends it: every built-in section shown, in order
const homeForm = (extra: Record<string, string | string[]> = {}) => {
  const f: Record<string, string | string[]> = { homeForm: "1" };
  HOME_SECTIONS.forEach((k, i) => { f[`show_${k}`] = "1"; f[`order_${k}`] = String(i + 1); });
  return { ...f, ...extra };
};

test("the theme keeps good extra sections and their places, and drops broken ones", () => {
  const t = sanitizeTheme({ ...DEFAULT_THEME,
    homeBlocks: [{ id: "abc1", kind: "intro", textAr: "مرحبا", textEn: "Hello", col: "" }, { id: "x", kind: "intro" }, { id: "bad9", kind: "weird" }] as any,
    homeSections: ["features", "b_abc1", "b_gone", "intro"] as any, sectionsV: 2,
    sectionStyles: { b_abc1: { bg: "color", color: "#112233", pad: "l", align: "center" } } as any });
  expect(t.homeBlocks).toEqual([{ id: "abc1", kind: "intro", textAr: "مرحبا", textEn: "Hello", col: "" }]);
  expect(t.homeSections).toEqual(["features", "b_abc1", "intro"]);
  expect((t.sectionStyles as any).b_abc1.pad).toBe("l");
});

test("duplicating the welcome text makes a second one the owner can change, shown right after the first", async () => {
  const env = await setup();
  setPageContent(env.db, env.store.id, "home_intro", "أهلاً بكم", "Welcome to Alpha");
  const r = await post(env, "/admin/design", homeForm({ blockAction: "dup:intro" }));
  expect(r.status).toBe(303);
  const th = themeOf(env);
  expect(th.homeBlocks).toHaveLength(1);
  const b = th.homeBlocks[0];
  expect(b).toMatchObject({ kind: "intro", textAr: "أهلاً بكم", textEn: "Welcome to Alpha" });
  expect(th.homeSections.indexOf(`b_${b.id}`)).toBe(th.homeSections.indexOf("intro") + 1);
  // the owner edits the copy
  await post(env, "/admin/design", homeForm({ [`show_b_${b.id}`]: "1", [`order_b_${b.id}`]: "3", [`blk_${b.id}_ar`]: "عرض نهاية الأسبوع", [`blk_${b.id}_en`]: "Weekend offer: 2 for 1" }));
  const page = await shop(env, "/");
  expect(page).toContain("Welcome to Alpha");
  expect(page).toContain("Weekend offer: 2 for 1");
});

test("adding promises and a countdown, then deleting one; the Design page lists them under the page builder", async () => {
  const env = await setup();
  const soon = new Date(Date.now() + 5 * 864e5).toISOString();
  saveCollection(env.db, env.store.id, null, { nameAr: "العيد", nameEn: "Eid drop", descAr: "", descEn: "", slug: "eid", launchAt: soon, onHome: true, hold: false, cover: null, productIds: [] } as any);
  await post(env, "/admin/design", homeForm({ blockAction: "add:features" }));
  await post(env, "/admin/design", homeForm({ blockAction: "add:coming" }));
  let th = themeOf(env);
  expect(th.homeBlocks.map((b: any) => b.kind)).toEqual(["features", "coming"]);
  const [p, c] = th.homeBlocks;
  const keep = (b: any, i: number) => ({ [`show_b_${b.id}`]: "1", [`order_b_${b.id}`]: String(20 + i) });
  await post(env, "/admin/design", homeForm({ ...keep(p, 0), ...keep(c, 1), [`blk_${p.id}_en`]: "Free gift wrap | On every order\nSame-day in Hebron", [`blk_${c.id}_col`]: "eid" }));
  let page = await shop(env, "/");
  expect(page).toContain("Free gift wrap");
  expect(page).toContain("On every order");
  expect(page).toContain("Same-day in Hebron");
  expect((page.match(/Eid drop/g) ?? []).length).toBeGreaterThanOrEqual(2); // the built-in countdown and the added one
  const design = await (await owner(env, "/admin/design?lang=en")).text();
  expect(design).toContain("Page builder");
  expect(design).toContain(`value="del:${p.id}"`);
  // delete the promises copy
  await post(env, "/admin/design", homeForm({ ...keep(p, 0), ...keep(c, 1), blockAction: `del:${p.id}` }));
  th = themeOf(env);
  expect(th.homeBlocks.map((b: any) => b.kind)).toEqual(["coming"]);
  expect(th.homeSections).not.toContain(`b_${p.id}`);
  page = await shop(env, "/");
  expect(page).not.toContain("Free gift wrap");
});

test("an extra section that's switched off stays saved but doesn't show; a look click doesn't remove extra sections", async () => {
  const env = await setup();
  await post(env, "/admin/design", homeForm({ blockAction: "add:intro" }));
  const b = themeOf(env).homeBlocks[0];
  await post(env, "/admin/design", homeForm({ [`blk_${b.id}_en`]: "Hidden hello" })); // no show_b_… = off
  expect(themeOf(env).homeBlocks).toHaveLength(1);
  expect(await shop(env, "/")).not.toContain("Hidden hello");
  await post(env, "/admin/design", { primary: "#123456" }); // a save without the page builder part
  expect(themeOf(env).homeBlocks).toHaveLength(1);
});
