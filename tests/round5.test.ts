import { test, expect, beforeEach } from "bun:test";
import { resetLoginLimits } from "../src/auth/ratelimit";
import { sanitizeTheme, themeCss, contrastRatio } from "../src/render/theme";
import { LOOKS } from "../src/catalog/looks";
import { DEFAULT_THEME } from "../src/types";
import { setup, shop, post, owner } from "./round4-helpers";

beforeEach(() => resetLoginLimits());

test("dark mode is off by default and adds nothing to the page", async () => {
  expect(sanitizeTheme({}).darkMode).toBe("off");
  expect(sanitizeTheme({ darkMode: "nope" } as any).darkMode).toBe("off");
  expect(themeCss(DEFAULT_THEME)).not.toContain("data-scheme");
  const env = await setup();
  const home = await shop(env, "/");
  expect(home).not.toContain("data-scheme-toggle");
  expect(home).not.toContain("prefers-color-scheme");
});

test("dark colours are worked out for every light look and stay readable; looks that are already dark are left alone", () => {
  const vars = (css: string) => Object.fromEntries([...css.matchAll(/--(c-[\w-]+):(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
  for (const look of LOOKS) {
    const t = sanitizeTheme({ ...DEFAULT_THEME, ...look.theme, darkMode: "auto" } as any);
    const css = themeCss(t);
    const dark = css.split("html[data-scheme=dark]")[1];
    const lightBg = contrastRatio(t.bg, "#000000") > contrastRatio(t.bg, "#ffffff");
    if (!lightBg) { expect(dark).toBeUndefined(); continue; }
    expect(dark).toBeDefined();
    const v = vars(dark!.slice(0, dark!.indexOf("}")));
    expect(contrastRatio(v["c-bg"], "#000000")).toBeLessThan(2); // really dark
    expect(contrastRatio(v["c-text"], v["c-bg"])).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(v["c-muted-t"], v["c-bg"])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(v["c-accent-ink"], v["c-bg"])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(v["c-on-accent"], v["c-accent"])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(v["c-on-btn"], v["c-btn"])).toBeGreaterThanOrEqual(4.5); // solid buttons
    expect(contrastRatio(v["c-btn"], v["c-bg"])).toBeGreaterThanOrEqual(4.5); // outlined and soft buttons use it as text
  }
});

test("'follow the phone' sets the scheme before the page paints; 'with a switch' also shows a sun/moon switch outside the header bar", async () => {
  const env = await setup();
  env.db.query("UPDATE stores SET theme_json = json_set(theme_json, '$.darkMode', 'auto')").run();
  const auto = await shop(env, "/");
  expect(auto).toContain("prefers-color-scheme");
  expect(auto).toMatch(/<head>[\s\S]*data-scheme[\s\S]*<\/head>/);
  expect(auto).toContain('media="(prefers-color-scheme: dark)"');
  expect(auto).not.toContain("data-scheme-toggle");
  env.db.query("UPDATE stores SET theme_json = json_set(theme_json, '$.darkMode', 'switch')").run();
  const sw = await shop(env, "/");
  expect(sw).toContain("data-scheme-toggle");
  const bar = sw.slice(sw.indexOf('<div class="bar">'), sw.indexOf("</header>"));
  expect(bar).not.toContain("data-scheme-toggle");
  // a look that is already dark has no light/dark version, so no switch that does nothing
  env.db.query("UPDATE stores SET theme_json = json_set(theme_json, '$.bg', '#121212', '$.text', '#f2f2f2')").run();
  expect(await shop(env, "/")).not.toContain("data-scheme-toggle");
});

test("the owner picks dark mode in Design and it is kept when the design is saved again", async () => {
  const env = await setup();
  await post(env, "/admin/design", { darkMode: "switch" });
  expect(sanitizeTheme(JSON.parse((env.db.query("SELECT theme_json t FROM stores").get() as any).t)).darkMode).toBe("switch");
  expect(await (await owner(env, "/admin/design?lang=en")).text()).toContain('name="darkMode" value="switch" checked');
});

test("the checkout summary shows placeholder rows (hidden from screen readers) until the bag loads", async () => {
  const env = await setup();
  const page = await shop(env, "/checkout");
  const summary = page.slice(page.indexOf("data-summary-lines"), page.indexOf("data-subtotal"));
  expect(summary).toContain('class="sk-lines" aria-hidden="true"');
});

// ---------- "just bought" popups ----------
async function sold(env: any, over: Record<string, unknown> = {}) {
  const { createProduct, getProduct } = await import("../src/catalog/products");
  const { placeOrder } = await import("../src/orders/checkout");
  const pid = createProduct(env.db, env.store.id, { categoryId: null, nameAr: "معطف صوف", nameEn: "Wool coat", descAr: "", descEn: "", price: 10000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "", stock: 9 }], ...over });
  const r = placeOrder(env.db, env.store.id, { items: [{ variantId: getProduct(env.db, env.store.id, pid)!.variants[0].id, qty: 1 }], name: "Lina Haddad", phone: "0591112222", zoneId: env.zone, address: "Main st 5", notes: "", payment: "cod" });
  if (!r.ok) throw new Error(r.error);
  return { pid, order: r.order };
}
const recent = async (env: any, lang = "en") => (await (await (await import("./helpers")).request(env.app, `/recent.json?lang=${lang}`, {}, "alpha.localhost")).json()) as any;

test("popups are off unless the owner turns them on", async () => {
  const env = await setup();
  await sold(env);
  expect((await recent(env)).items).toEqual([]);
  expect(await shop(env, "/")).not.toContain("data-proof");
});

test("popups show only real, current sales: piece, city in the page's language and a rough time, nothing that points to a person", async () => {
  const env = await setup({ proofPopups: true });
  const { order, pid } = await sold(env);
  const j = await recent(env);
  expect(j.items).toEqual([{ name: "Wool coat", url: `/store/${pid}`, image: null, city: "Hebron", when: "Today" }]);
  const txt = JSON.stringify(await recent(env, "ar"));
  expect(txt).toContain("الخليل"); expect(txt).toContain("معطف صوف");
  for (const secret of ["Lina", "0591112222", "591112222", "Main st", String(order.number), order.createdAt]) expect(JSON.stringify(j)).not.toContain(secret);
  expect(await shop(env, "/")).toContain("data-proof");
  expect(await shop(env, "/checkout")).not.toContain("data-proof");
});

test("popups leave out demo orders, cancelled and unpaid ones, old ones, and pieces that are hidden now", async () => {
  const env = await setup({ proofPopups: true });
  const demo = await sold(env); env.db.query("UPDATE orders SET address = 'Demo address' WHERE id = ?").run(demo.order.id);
  const cancelled = await sold(env); env.db.query("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(cancelled.order.id);
  const unpaid = await sold(env); env.db.query("UPDATE orders SET pay_state = 'pending' WHERE id = ?").run(unpaid.order.id);
  const old = await sold(env); env.db.query("UPDATE orders SET created_at = datetime('now', '-9 days') WHERE id = ?").run(old.order.id);
  const hidden = await sold(env); env.db.query("UPDATE products SET visible = 0 WHERE id = ?").run(hidden.pid);
  expect((await recent(env)).items).toEqual([]);
  const yesterday = await sold(env); env.db.query("UPDATE orders SET created_at = datetime('now', '-30 hours') WHERE id = ?").run(yesterday.order.id);
  expect((await recent(env)).items.map((x: any) => x.when)).toEqual(["Yesterday"]);
});

test("the owner switches popups on next to the New badge setting, and the switch travels with copies", async () => {
  const { cleanRules } = await import("../src/stores/rules");
  expect(cleanRules({ proofPopups: true }).proofPopups).toBe(true);
  const env = await setup();
  expect(await (await owner(env, "/admin/collections?lang=en")).text()).toContain('name="proofPopups"');
  await post(env, "/admin/shop-sections", { newDays: "14", extrasForm: "1", proofPopups: "1" });
  expect(JSON.parse((env.db.query("SELECT settings_json s FROM stores").get() as any).s).proofPopups).toBe(true);
  await post(env, "/admin/shop-sections", { newDays: "14", extrasForm: "1" });
  expect(JSON.parse((env.db.query("SELECT settings_json s FROM stores").get() as any).s).proofPopups).toBe(false);
});

test("reports count real cancellations only, not unfinished card payments or reservations nobody came for", async () => {
  const { salesTotals } = await import("../src/reports/sales");
  const env = await setup();
  const a = await sold(env); env.db.query("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(a.order.id);
  const b = await sold(env); env.db.query("UPDATE orders SET status = 'cancelled', pay_state = 'failed' WHERE id = ?").run(b.order.id);
  const c = await sold(env); env.db.query("UPDATE orders SET status = 'cancelled', kind = 'reserve' WHERE id = ?").run(c.order.id);
  expect(salesTotals(env.db, env.store.id, { from: "2000-01-01", to: "2100-01-01" } as any).cancelled).toBe(1);
});
