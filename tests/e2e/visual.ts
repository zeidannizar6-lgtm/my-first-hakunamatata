// Visual + end-to-end check. Not part of `bun test`.
// Usage: start the server with the demo seeded, then:
//   OWNER_PASSWORD=... bun tests/e2e/visual.ts [http://demo.localhost:3000]
import { chromium, type Page } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.argv[2] ?? "http://demo.localhost:3000";
const OUT = process.env.OUT ?? "/tmp/shots";
const PASSWORD = process.env.OWNER_PASSWORD ?? "";
mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  { name: "phone", width: 390, height: 844, cols: 2 },
  { name: "tablet", width: 820, height: 1180, cols: 3 },
  { name: "desktop", width: 1440, height: 900, cols: 4 },
];
const PAGES = ["/", "/store", process.env.PRODUCT_PATH ?? "/store/1", "/sales", "/about", "/contact", "/checkout"];
const problems: string[] = [];

async function check(page: Page, label: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) problems.push(`${label}: horizontal overflow ${overflow}px`);
}

const browser = await chromium.launch({ args: ["--host-resolver-rules=MAP *.localhost 127.0.0.1"] });

for (const vp of VIEWPORTS) {
  for (const lang of ["ar", "en"]) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
    // third-party map tiles aren't reachable from the test machine; the iframe is lazy and optional
    await ctx.route(/google\.com|gstatic|googleapis/, (r) => r.abort());
    const page = await ctx.newPage();
    page.on("console", (m) => { if (m.type() === "error" && !/ERR_FAILED|google/i.test(m.text())) problems.push(`${vp.name}/${lang} console: ${m.text()}`); });
    // Chromium reports a skipped page-transition when the test navigates again before it finishes; real visits don't do that.
    page.on("pageerror", (e) => problems.push(`${vp.name}/${lang} pageerror: ${e.message}`));
    for (const path of PAGES) {
      const url = `${BASE}${path}${path.includes("?") ? "&" : "?"}lang=${lang}`;
      const res = await page.goto(url, { waitUntil: "networkidle" });
      if (!res || res.status() !== 200) problems.push(`${vp.name}/${lang} ${path}: status ${res?.status()}`);
      await page.waitForTimeout(path === "/" ? 1800 : 500);
      // scroll through so scroll-triggered reveals run, then make sure nothing stayed hidden
      const H = await page.evaluate(() => document.body.scrollHeight);
      for (let y = 0; y < H; y += Math.round(vp.height * 0.6)) { await page.evaluate((yy) => scrollTo(0, yy), y); await page.waitForTimeout(150); }
      await page.waitForTimeout(1100);
      await page.evaluate(() => scrollTo(0, 0));
      await page.waitForTimeout(300);
      const stuck = await page.evaluate(() => [...document.querySelectorAll("[data-reveal]")].filter((e) => !e.classList.contains("in") && !e.closest("[data-rail]")).length);
      if (stuck) problems.push(`${vp.name}/${lang} ${path}: ${stuck} sections never appeared`);
      await check(page, `${vp.name}/${lang} ${path}`);
      if (path === "/store") {
        const cols = await page.evaluate(() => getComputedStyle(document.querySelector(".grid")!).gridTemplateColumns.split(" ").length);
        if (cols !== vp.cols) problems.push(`${vp.name} grid has ${cols} columns, expected ${vp.cols}`);
      }
      const name = `${vp.name}-${lang}-${path === "/" ? "home" : path.replace(/\//g, "_").replace(/^_/, "")}`;
      await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: path !== "/checkout" });
    }
    await ctx.close();
  }
}

// Full flow on a phone: add to cart → checkout → confirmation → admin sees it and confirms.
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/google\.com|gstatic|googleapis/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  page.on("pageerror", (e) => problems.push(`flow pageerror: ${e.message}`));
  await page.goto(`${BASE}/store?lang=en`);
  await page.locator(".card:not(.sold-out)").first().click();
  await page.waitForSelector("[data-add-form]");
  // first tap without a size should ask for one (when the piece has sizes)
  const size = page.locator('input[name="size"]:not([disabled])').first();
  if (await size.count()) {
    const checked = await page.locator('input[name="size"]:checked').count();
    if (!checked) {
      await page.locator("[data-add]").click();
      if (!(await page.locator("[data-toast]:not([hidden])").count())) problems.push("flow: no 'choose a size' prompt");
    }
    await size.check({ force: true });
  }
  const color = page.locator('input[type="radio"][name="color"]:not([disabled])').first();
  if (await color.count()) await color.check({ force: true });
  await page.locator("[data-add]").click();
  await page.waitForSelector("#cart.open .cart-line");
  await page.screenshot({ path: `${OUT}/flow-1-cart-drawer.png` });
  await page.locator("#cart a.btn-block").click();
  await page.waitForSelector("[data-summary-lines] .sum-line");
  await page.fill("#f-name", "Test Customer");
  await page.fill("#f-phone", "059 123 4567");
  await page.selectOption("#f-zone", { index: 1 });
  await page.fill("#f-address", "Ein Sara St, building 4");
  await page.screenshot({ path: `${OUT}/flow-2-checkout.png`, fullPage: true });
  await page.locator("[data-checkout-form] button[type=submit]").click();
  await page.waitForSelector("[data-order-placed]");
  await page.screenshot({ path: `${OUT}/flow-3-confirmation.png`, fullPage: true });
  // header and phone bar each have a bag counter: both must clear
  const cleared = await page.locator("[data-cart-count]").evaluateAll((els) => els.length > 0 && els.every((e) => (e as HTMLElement).hidden));
  if (!cleared) problems.push("flow: cart not cleared after order");

  if (PASSWORD) {
    await page.goto(`${BASE}/admin/login?lang=en`);
    await page.fill('input[name="email"]', process.env.OWNER_EMAIL ?? "owner@demo.local");
    await page.fill('input[name="password"]', PASSWORD);
    await page.click("button[type=submit]");
    await page.waitForURL(/\/admin$/);
    const badge = await page.locator(".a-badge").first().textContent();
    if (!badge || Number(badge) < 1) problems.push("flow: admin shows no new order badge");
    await page.screenshot({ path: `${OUT}/flow-4-admin-dashboard.png`, fullPage: true });
    await page.goto(`${BASE}/admin/orders`);
    await page.locator(".a-olist a").first().click();
    await page.locator('button[value="confirmed"]').click();
    await page.waitForSelector(".a-flash");
    if (!(await page.locator(".s-confirmed").count())) problems.push("flow: order not confirmed");
    await page.screenshot({ path: `${OUT}/flow-5-order-confirmed.png`, fullPage: true });
    await page.goto(`${BASE}/admin/products`); await page.locator(".a-plist a").first().click();
    await page.screenshot({ path: `${OUT}/flow-6-product-edit.png`, fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE}/admin?lang=ar`);
    await page.screenshot({ path: `${OUT}/admin-desktop-ar.png`, fullPage: true });
  }
  await ctx.close();
}

await browser.close();
console.log(problems.length ? `PROBLEMS (${problems.length}):\n- ${problems.join("\n- ")}` : "ALL CHECKS PASSED");
process.exit(problems.length ? 1 : 0);
