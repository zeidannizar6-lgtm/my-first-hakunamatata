import { test, expect } from "bun:test";
import { setup, shop, post } from "./round4-helpers";
import { request } from "./helpers";

test("an unsaved design can be previewed in the phone, and nothing is saved until Save is pressed", async () => {
  const env = await setup();
  const before = env.db.query("SELECT theme_json FROM stores WHERE id = ?").get(env.store.id);
  const r = await post(env, "/admin/design/preview", { heroStyle: "glass", primary: "#123456", headerStyle: "pill", seasonForm: "1", season: "christmas-5", seasonUntil: "2099-01-01" });
  expect(r.status).toBe(200);
  const { token } = await r.json() as { token: string };
  expect(token).toMatch(/^[a-f0-9]{24}$/);

  const pv = await shop(env, `/?pv=${token}`);
  expect(pv).toContain("hero-glass");
  expect(pv).toContain("head-pill");
  expect(pv).toContain("#123456");
  expect(pv).toContain("season-christmas");
  expect(pv).toContain(`data-pv="${token}"`);
  expect(pv).toContain("draft-note");
  // other pages inside the phone keep the preview too
  expect(await shop(env, `/store?pv=${token}`)).toContain("head-pill");

  // the real shop is untouched, and so is the database
  const live = await shop(env, "/");
  expect(live).not.toContain("hero-glass");
  expect(live).not.toContain("draft-note");
  expect(env.db.query("SELECT theme_json FROM stores WHERE id = ?").get(env.store.id)).toEqual(before);
  expect(JSON.stringify(env.db.query("SELECT settings_json FROM stores WHERE id = ?").get(env.store.id))).not.toContain("christmas");
});

test("the preview needs the owner and the form code, and a code only works on its own shop", async () => {
  const env = await setup();
  const fd = new FormData(); fd.set("heroStyle", "glass");
  const noCode = await request(env.app, "/admin/design/preview", { method: "POST", body: fd, headers: { cookie: env.owner.cookie } }, "alpha.localhost");
  expect(noCode.status).toBe(403);
  const anon = await post(env, "/admin/design/preview", { heroStyle: "glass" }, false);
  expect(anon.status).not.toBe(200);
  const { token } = await (await post(env, "/admin/design/preview", { heroStyle: "glass" })).json() as { token: string };
  env.db.query("INSERT INTO stores (slug, name, default_locale, theme_json, settings_json) VALUES ('beta', 'Beta', 'ar', '{}', '{}')").run();
  const other = await (await request(env.app, `/?pv=${token}`, {}, "beta.localhost")).text();
  expect(other).not.toContain("hero-glass");
  expect(await shop(env, "/?pv=nonsense")).not.toContain("draft-note");
});
