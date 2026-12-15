import { test, expect } from "bun:test";
import { SEASONS, SEASON_KINDS, activeSeason, christmasCountdown } from "../src/catalog/seasons";
import { setup, shop, post } from "./round4-helpers";

const themeOf = (env: any) => (env.db.query("SELECT theme_json t FROM stores WHERE id = ?").get(env.store.id) as any).t;
const settingsOf = (env: any) => JSON.parse((env.db.query("SELECT settings_json s FROM stores WHERE id = ?").get(env.store.id) as any).s);

test("ready-made seasonal styles for each season (Christmas has six), each with its own id and names", () => {
  expect(SEASON_KINDS).toEqual(["christmas", "easter", "ramadan", "halloween", "blackfriday"]);
  for (const k of SEASON_KINDS) expect(SEASONS.filter((s) => s.kind === k)).toHaveLength(k === "christmas" ? 6 : 5);
  expect(new Set(SEASONS.map((s) => s.id)).size).toBe(26);
  for (const s of SEASONS) expect(s.en.length * s.ar.length).toBeGreaterThan(0);
});

test("the Bethlehem night counts down to both Christmases", () => {
  expect(christmasCountdown("2026-12-15")).toEqual([{ key: "xmas", days: 10, target: "2026-12-25" }, { key: "orthodox", days: 23, target: "2027-01-07" }]);
  expect(christmasCountdown("2026-12-25")[0]).toEqual({ key: "xmas", days: 0, target: "2026-12-25" });
  expect(christmasCountdown("2027-01-03")).toEqual([{ key: "orthodox", days: 4, target: "2027-01-07" }]);
});

test("a season stops by itself after its last day", () => {
  expect(activeSeason("ramadan-3", "2027-03-30", "2027-03-30")?.id).toBe("ramadan-3");
  expect(activeSeason("ramadan-3", "2027-03-30", "2027-03-31")).toBeUndefined();
  expect(activeSeason("ramadan-3", undefined, "2030-01-01")?.id).toBe("ramadan-3");
  expect(activeSeason("nope-1", undefined, "2027-01-01")).toBeUndefined();
});

test("turning a season on and off leaves the look untouched, and the shop wears the decorations over it", async () => {
  const env = await setup();
  await post(env, "/admin/design", { headerStyle: "line" });
  const before = themeOf(env);
  await post(env, "/admin/design", { headerStyle: "line", seasonForm: "1", season: "christmas-5", seasonTextEn: "Gifts for everyone" });
  expect(themeOf(env)).toBe(before);
  expect(settingsOf(env).season).toBe("christmas-5");
  const page = await shop(env, "/");
  expect(page).toContain("season-christmas");
  expect(page).toContain("head-line");
  expect(page).toContain("/assets/seasonal.css");
  expect(page).toContain("/assets/seasonal.js");
  expect(page).toContain("Gifts for everyone");
  expect(page).toContain("season-strip");
  // picking a look later keeps the season
  await post(env, "/admin/design", { headerStyle: "pill", primary: "#112233" });
  expect(settingsOf(env).season).toBe("christmas-5");
  // turn it off
  await post(env, "/admin/design", { headerStyle: "pill", seasonForm: "1", season: "" });
  expect(settingsOf(env).season).toBeUndefined();
  const off = await shop(env, "/");
  expect(off).not.toContain("seasonal.css");
  expect(off).not.toContain("season-on");
});

test("a light version draws its band live too; a past last day hides it; the preview address shows any season once", async () => {
  const env = await setup();
  await post(env, "/admin/design", { seasonForm: "1", season: "ramadan-1" });
  let page = await shop(env, "/");
  expect(page).toContain("season-ramadan");
  expect(page).toContain("seasonal.js");
  await post(env, "/admin/design", { seasonForm: "1", season: "ramadan-1", seasonUntil: "2020-01-01" });
  page = await shop(env, "/");
  expect(page).not.toContain("season-ramadan");
  expect(await shop(env, "/?season=halloween-4")).toContain("season-halloween");
  expect(await shop(env, "/?season=<script>")).not.toContain("<script>\"");
});

test("the one-time change turns off the season and the 3D carousel and nothing else, only once", async () => {
  const { openDb } = await import("../src/db/index");
  const { mkdtempSync } = await import("node:fs");
  const path = mkdtempSync("/tmp/onetime-") + "/db.sqlite";
  let db = openDb(path);
  db.exec("DELETE FROM one_time_changes");
  db.query("INSERT INTO stores (slug, name, theme_json, settings_json) VALUES ('x', 'X', ?, ?)").run(JSON.stringify({ primary: "#123456", fx3d: ["tilt", "ring", "float"] }), JSON.stringify({ season: "christmas-6", whatsapp: "0599" }));
  db.close(); db = openDb(path);
  const r = db.query("SELECT theme_json t, settings_json s FROM stores WHERE slug = 'x'").get() as any;
  expect(JSON.parse(r.t)).toEqual({ primary: "#123456", fx3d: ["tilt", "float"] });
  expect(JSON.parse(r.s)).toEqual({ season: "", whatsapp: "0599" });
  // a shop that turns them back on keeps them on after the next start
  db.query("UPDATE stores SET settings_json = ? WHERE slug = 'x'").run(JSON.stringify({ season: "christmas-6" }));
  db.close(); db = openDb(path);
  expect(JSON.parse((db.query("SELECT settings_json s FROM stores WHERE slug = 'x'").get() as any).s).season).toBe("christmas-6");
});
