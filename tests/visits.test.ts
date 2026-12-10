// Visitor counts: daily totals per shop, no cookies, nothing stored about a person.
import { test, expect } from "bun:test";
import { makeTestDb, makeStore, request } from "./helpers";
import { createApp } from "../src/server";
import { createProduct } from "../src/catalog/products";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { classifyVisit, flushVisits, visitTotals, visitBreakdown } from "../src/reports/visits";
import { localToday } from "../src/reports/range";

const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const IG_APP = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 357.0.0.25.101";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const ANDROID_PHONE = "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const ANDROID_TAB = "Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const req = (url: string, h: Record<string, string> = {}) => new Request(url, { headers: { "user-agent": CHROME, ...h } });

test("robots, link previews and prefetches are not visitors", () => {
  for (const ua of ["Googlebot/2.1 (+http://www.google.com/bot.html)", "facebookexternalhit/1.1", "WhatsApp/2.24.1 A", "TelegramBot (like TwitterBot)", "curl/8.4.0", "Mozilla/5.0 (compatible; bingbot/2.0)", "python-requests/2.31", ""]) {
    expect(classifyVisit(req("https://shop.ps/", { "user-agent": ua }))).toBeNull();
  }
  expect(classifyVisit(req("https://shop.ps/", { "sec-purpose": "prefetch" }))).toBeNull();
  expect(classifyVisit(req("https://shop.ps/", { purpose: "prefetch" }))).toBeNull();
});

test("where visitors came from", () => {
  const src = (h: Record<string, string>, url = "https://shop.ps/") => classifyVisit(req(url, h))?.source;
  expect(src({ referer: "https://l.instagram.com/?u=x" })).toBe("instagram");
  expect(src({ "user-agent": IG_APP })).toBe("instagram");
  expect(src({ referer: "https://www.google.com/" })).toBe("google");
  expect(src({ referer: "https://m.facebook.com/" })).toBe("facebook");
  expect(src({ referer: "https://www.tiktok.com/" })).toBe("tiktok");
  expect(src({}, "https://shop.ps/?from=whatsapp")).toBe("whatsapp");
  expect(src({}, "https://shop.ps/?utm_source=ig")).toBe("instagram");
  expect(src({ referer: "https://some-blog.example/post" })).toBe("other");
  expect(src({})).toBe("direct");
});

test("a page reached from inside the shop is a page view, not a new visit", () => {
  expect(classifyVisit(req("https://shop.ps/store", { referer: "https://shop.ps/" }))?.entry).toBe(false);
  expect(classifyVisit(req("https://shop.ps/store", { referer: "https://www.google.com/" }))?.entry).toBe(true);
  expect(classifyVisit(req("https://shop.ps/store"))?.entry).toBe(true);
});

test("phone, tablet or computer", () => {
  const dev = (ua: string) => classifyVisit(req("https://shop.ps/", { "user-agent": ua }))?.device;
  expect([dev(IPHONE), dev(IG_APP), dev(ANDROID_PHONE), dev(IPAD), dev(ANDROID_TAB), dev(CHROME)]).toEqual(["phone", "phone", "phone", "tablet", "tablet", "computer"]);
});

// ---------- counting through the real site ----------
async function setup() {
  const db = makeTestDb();
  const s = makeStore(db, { slug: "alpha", name: "Alpha" });
  const p = createProduct(db, s.id, { categoryId: null, nameAr: "ج", nameEn: "Jacket", descAr: "", descEn: "", price: 1000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "", stock: 1 }] });
  const uid = await createUser(db, { storeId: s.id, email: "o@alpha.ps", password: "correct-horse", role: "owner" });
  const sid = createSession(db, uid).id;
  return { db, s, p, app: createApp(db), owner: sessionCookie(sid).split(";")[0] };
}
const visit = (env: Awaited<ReturnType<typeof setup>>, path: string, h: Record<string, string> = {}) =>
  request(env.app, path, { headers: { "user-agent": IPHONE, ...h } }, "alpha.localhost");
const today = localToday();
const day = { from: today, to: today };

test("shop pages are counted per day: visits, page views, sources, devices and product views", async () => {
  const env = await setup();
  await visit(env, "/?lang=en", { referer: "https://l.instagram.com/" });
  await visit(env, "/store", { referer: "http://alpha.localhost/" });
  await visit(env, `/store/${env.p}`, { referer: "http://alpha.localhost/store" });
  await visit(env, "/checkout", { referer: "http://alpha.localhost/cart" });
  await visit(env, "/", { "user-agent": CHROME });
  flushVisits(env.db);
  expect(visitTotals(env.db, env.s.id, day)).toEqual({ visits: 2, views: 5, productViews: 1, checkoutViews: 1 });
  const b = visitBreakdown(env.db, env.s.id, day);
  expect(b.sources).toEqual([{ key: "direct", n: 1 }, { key: "instagram", n: 1 }]);
  expect(b.devices).toEqual([{ key: "computer", n: 1 }, { key: "phone", n: 1 }]);
  expect(b.products).toEqual([{ key: String(env.p), n: 1 }]);
  expect(b.byDay).toEqual([{ day: today, visits: 2 }]);
});

test("the owner browsing their own shop, robots, missing pages and the control panel aren't counted", async () => {
  const env = await setup();
  await visit(env, "/", { cookie: env.owner });
  await visit(env, "/", { "user-agent": "Googlebot/2.1" });
  await visit(env, "/no-such-page");
  await visit(env, "/store/99999");
  await visit(env, "/admin/login");
  await visit(env, "/robots.txt");
  await visit(env, "/sitemap.xml");
  flushVisits(env.db);
  expect(visitTotals(env.db, env.s.id, day)).toEqual({ visits: 0, views: 0, productViews: 0, checkoutViews: 0 });
});

test("counts from two visits to the same page are added together", async () => {
  const env = await setup();
  await visit(env, "/"); flushVisits(env.db);
  await visit(env, "/"); flushVisits(env.db);
  expect(visitTotals(env.db, env.s.id, day).visits).toBe(2);
});

test("if counting fails, the page still loads", async () => {
  const env = await setup();
  env.db.exec("DROP TABLE visit_stats");
  const res = await visit(env, "/");
  expect(res.status).toBe(200);
  expect(() => flushVisits(env.db)).not.toThrow();
});
