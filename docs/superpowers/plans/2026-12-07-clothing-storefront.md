# Clothing Storefront Platform Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One Bun server that runs many branded clothing-store websites (shop, cart, cash-on-delivery checkout), each with an owner control panel and an AI (MCP) connection, plus an operator panel for creating stores.

**Architecture:** A single `Bun.serve` process resolves the store from the request's Host header, renders HTML on the server with an escaping `html` template tag, and stores everything in one SQLite file. Every query that touches store data takes a `storeId`. Small vanilla-JS files handle the cart, filters, gallery and animations.

**Tech Stack:** Bun 1.4 (server, `bun:sqlite`, `Bun.password`, `bun test`), TypeScript, sharp (global install, image resizing). No other dependencies; package installs are unavailable.

**Spec:** `docs/specs/2026-12-07-clothing-storefront-design.md`

## Global Constraints

- No npm dependencies other than the globally installed `sharp`. Import it as `import sharp from "sharp"` with `NODE_PATH=$(npm root -g)` set in `package.json` scripts.
- Currency is shekel: display `₪` + integer or 2-decimal amount; store money as integer **agorot** (1 ₪ = 100).
- Arabic (`ar`, `dir="rtl"`) is the default locale; English (`en`) is the switch. Locale comes from the `?lang=` query, then the `lang` cookie, then the store default.
- Responsive grid: 2 columns <640px, 3 columns 640–1023px, 4 columns ≥1024px.
- Payment method v1: `cod` only, behind the `PaymentMethod` interface.
- Every store-scoped SQL query includes `store_id = ?`.
- Respect `prefers-reduced-motion`: animations off.
- Order status values: `new`, `confirmed`, `out_for_delivery`, `delivered`, `cancelled`.

## Review Focus

1. **Cross-store access by ID guessing:** an owner of store A who requests `/admin/products/<id of store B>/edit`, or calls an MCP tool with store B's product ID, gets 404, never B's data. Tested in Tasks 7 and 8.
2. **Tampered or stale cart at checkout:** prices in the submitted cart are ignored and recomputed on the server. A variant that sold out after it was added to the cart rejects the order with a clear message, and stock never goes negative. Tested in Task 6.
3. **Arabic and long text:** Arabic product names, mixed Arabic/English and 120-character names render escaped, right-to-left and without layout overflow. Tested in Tasks 4 and 11.
4. **Bad uploads:** a non-image file, a file over 10 MB, or an unreadable image is rejected with a message, and nothing is half-saved. Tested in Task 3.
5. **Local phone formats:** `059 123 4567`, `0591234567`, `+970591234567`, `00970…` and `+972…` all normalize to digits-only international form for `wa.me` links. Tested in Task 6.

---

## File Structure

```
package.json                 scripts: dev, start, test, seed
src/server.ts                Bun.serve, router, static assets, error pages
src/db/schema.sql            all tables
src/db/index.ts              openDb, migrate
src/stores/resolve.ts        host → store
src/auth/password.ts         hash/verify
src/auth/session.ts          sessions + cookies
src/auth/csrf.ts             per-session CSRF tokens
src/auth/ratelimit.ts        login throttling
src/catalog/products.ts      product/variant/category CRUD + queries
src/catalog/pricing.ts       sale price logic, money formatting
src/catalog/images.ts        upload validation + resizing
src/orders/zones.ts          delivery zones
src/orders/checkout.ts       place order (server-side totals, stock)
src/orders/payment.ts        PaymentMethod interface + cod
src/orders/whatsapp.ts       phone normalizing + wa.me links
src/render/html.ts           html tag, raw(), escape
src/render/theme.ts          theme → CSS variables
src/render/layout.ts         public + admin page shells
src/i18n/{index,ar,en}.ts    t(locale, key, vars)
src/pages/public/*.ts        home, about, store, product, sales, contact, cart, checkout, confirmation
src/pages/admin/*.ts         login, dashboard, products, orders, sales, pages, messages, settings, ai
src/pages/operator/*.ts      login, stores list, store form
src/mcp/keys.ts              AI key create/verify/revoke
src/mcp/tools.ts             tool definitions + handlers
src/mcp/endpoint.ts          JSON-RPC over HTTP (MCP streamable HTTP, JSON responses)
public/app.css               design system, theme variables, RTL
public/app.js                cart, drawer, filters, gallery, reveal animations
public/admin.css, admin.js   panel UI
src/seed/demo.ts             demo store with products and images
deploy/Caddyfile, deploy/storefront.service, deploy/backup.sh
docs/DEPLOY.md, docs/ADD-A-STORE.md, docs/AI-CONNECTION.md
tests/*.test.ts
```

Shared test helper `tests/helpers.ts`: `makeTestDb(): Database` (in-memory, migrated) and `makeStore(db, overrides?): Store`, `request(app, path, init?, host?)`, which calls `app.fetch` directly.

---

### Task 1: Server skeleton, database and store resolution

**Files:** Create `package.json`, `src/server.ts`, `src/db/schema.sql`, `src/db/index.ts`, `src/stores/resolve.ts`, `tests/helpers.ts`, `tests/stores.test.ts`

**Interfaces — Produces:**
- `openDb(path: string): Database` (runs `schema.sql` if tables missing; `PRAGMA foreign_keys=ON; journal_mode=WAL`)
- `type Store = { id: number; slug: string; name: string; defaultLocale: "ar"|"en"; theme: Theme; settings: StoreSettings }`
- `resolveStore(db, host: string): Store | null`. Strips the port and `www.`, matches `store_domains.domain`, then falls back to `<slug>.localhost`.
- `createApp(db: Database): { fetch(req: Request): Promise<Response> }`, exported from `src/server.ts`. The default export starts `Bun.serve` on `PORT` (default 3000).

Schema tables: `stores(id, slug unique, name, default_locale, theme_json, settings_json, created_at)`, `store_domains(domain pk, store_id)`, `users(id, store_id null=operator, email unique, password_hash, role 'owner'|'operator')`, `sessions(id pk, user_id, csrf, expires_at)`, `categories(id, store_id, name_ar, name_en, slug, sort)`, `products(id, store_id, category_id, name_ar, name_en, desc_ar, desc_en, price, old_price null, sale_ends_at null, visible, created_at)`, `variants(id, product_id, size, color, stock)`, `images(id, product_id, path_base, sort)`, `delivery_zones(id, store_id, city_ar, city_en, fee)`, `orders(id, store_id, number, customer_name, phone, zone_id, address, notes, payment, status, subtotal, delivery_fee, total, created_at)`, `order_items(id, order_id, product_id, variant_id, name, size, color, unit_price, qty)`, `messages(id, store_id, name, phone, body, read, created_at)`, `ai_keys(id, store_id, prefix, key_hash, created_at, revoked_at)`, `page_content(store_id, key, value_ar, value_en, pk(store_id,key))`.

- [ ] **Step 1: Write failing tests** in `tests/stores.test.ts`: `resolves store by exact domain`, `ignores port and www`, `falls back to slug.localhost`, `unknown host returns 404 page` (expects `(await request(app,"/",{},"nope.com")).status === 404`).
- [ ] **Step 2:** Run `bun test tests/stores.test.ts`. Expected: FAIL (modules missing).
- [ ] **Step 3:** Implement the schema, `openDb`, `resolveStore` and `createApp`. `createApp` returns a minimal router that serves `/assets/*` from `public/` and 404s otherwise.
- [ ] **Step 4:** Run `bun test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: server skeleton, schema, store resolution`.

### Task 2: Authentication, sessions, CSRF, rate limiting

**Files:** Create `src/auth/{password,session,csrf,ratelimit}.ts`, `tests/auth.test.ts`

**Interfaces — Produces:**
- `hashPassword(p: string): Promise<string>` and `verifyPassword(p, hash): Promise<boolean>`, using `Bun.password` (argon2id)
- `createSession(db, userId): { id: string; csrf: string }` (32 random bytes, base64url, 14-day expiry); `getSession(db, req): { user: User; csrf: string } | null`; `destroySession(db, id)`
- `sessionCookie(id): string`, set as `HttpOnly; Secure; SameSite=Lax; Path=/`. Drop `Secure` when `NODE_ENV=development`.
- `checkCsrf(session, form: FormData): boolean`, which compares the `_csrf` field
- `loginAllowed(key: string): boolean` and `recordLoginFailure(key)`: 5 failures per 15 minutes per `ip+email`
- `requireOwner(db, req, store): User | Response` (redirect to `/admin/login`; reject users whose `store_id !== store.id`) and `requireOperator(db, req): User | Response`

- [ ] **Step 1: Failing tests:** `hash verifies and wrong password fails`, `session round-trips via cookie`, `expired session is null`, `owner of other store is rejected by requireOwner`, `6th failed login within 15 min is blocked`, `POST without valid _csrf returns 403`.
- [ ] **Step 2:** Run `bun test tests/auth.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the functions above.
- [ ] **Step 4:** Run `bun test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: auth, sessions, csrf, rate limit`.

### Task 3: Catalog, pricing and images

**Files:** Create `src/catalog/{products,pricing,images}.ts`, `tests/catalog.test.ts`, `tests/fixtures/{photo.jpg,not-image.txt}`

**Interfaces — Produces:**
- `type ProductInput = { categoryId: number|null; nameAr: string; nameEn: string; descAr: string; descEn: string; price: number; oldPrice: number|null; saleEndsAt: string|null; visible: boolean; variants: {size: string; color: string; stock: number}[] }`
- `createProduct(db, storeId, input): number`, `updateProduct(db, storeId, id, input): boolean` (false if not in the store), `deleteProduct(db, storeId, id): boolean`, `getProduct(db, storeId, id): Product | null`
- `listProducts(db, storeId, f: { category?: string; size?: string; color?: string; min?: number; max?: number; onSale?: boolean; sort?: "new"|"price_asc"|"price_desc"; visibleOnly?: boolean; limit?: number }): Product[]`
- `setStock(db, storeId, variantId, stock): boolean`
- `applySale(db, storeId, { productIds?: number[]; categoryId?: number; percent: number; endsAt: string|null }): number`. Sets `old_price = price` (if null) and `price = round(old*(100-percent)/100)`, and returns the count. `clearSale(db, storeId, productIds)` restores `price = old_price`.
- `isOnSale(p: Product, now: Date): boolean`: `old_price > price` and (no end or end > now). An expired sale is shown at `old_price`. Use `effectivePrice(p, now): number`.
- `formatMoney(agorot: number, locale): string`, e.g. `"₪120"` or `"₪99.50"`, with Western digits in both locales.
- `saveUpload(storeId, file: File): Promise<{ pathBase: string }>`. Rejects when `file.size > 10*1024*1024`, when the sniffed type isn't jpeg/png/webp/heic/avif, or when sharp can't read the file; on rejection it throws `UploadError(messageKey)` and leaves no files. Writes `uploads/<storeId>/<uuid>-{400,800,1600}.webp`.
- `addImage(db, storeId, productId, pathBase): boolean` and `reorderImages(db, storeId, productId, ids: number[])`

- [ ] **Step 1: Failing tests:** `product from store A not visible to store B (get/update/delete return null/false)`, `filters by size, color, price range and onSale`, `applySale 20% on 15000 gives price 12000 old 15000`, `expired sale shows old price`, `formatMoney(9950) === "₪99.50"`, `upload rejects txt, rejects 11MB, accepts jpg and writes 3 sizes`.
- [ ] **Step 2:** Run `bun test tests/catalog.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `bun test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: catalog, pricing, image uploads`.

### Task 4: Rendering, theme, i18n and design system

**Files:** Create `src/render/{html,theme,layout}.ts`, `src/i18n/{index,ar,en}.ts`, `public/app.css`, `public/app.js`, `tests/render.test.ts`

**Interfaces — Produces:**
- `` html`...` `` returns `SafeHtml`, escaping interpolated strings and passing `SafeHtml` and arrays through; `raw(s): SafeHtml`
- `type Theme = { primary: string; accent: string; bg: string; text: string; fontHeading: string; fontBody: string; radius: "sharp"|"soft"|"round"; heroStyle: "full"|"split"|"editorial"; logoPath: string|null }`. `themeCss(t): string` emits `:root{--c-primary:…}`, and only allows hex colors and fonts from an allowlist of system and self-hosted fonts (no external font CDNs, for speed).
- `t(locale, key, vars?)`: a missing key in `ar` falls back to `en`, then to the key itself.
- `publicLayout({ store, locale, title, description, body, path }): Response`. Sets `<html lang dir>`, meta description, Open Graph tags, header nav (Home, About us, Store, Sales, Contact us), cart button with count, language switch, footer with WhatsApp/Instagram/address. Also renders the mobile menu and cart drawer markup.
- `adminLayout({ store, user, csrf, title, body, active }): Response`
- `app.css`: CSS variables, logical properties (`margin-inline-start` etc.) so RTL works without separate rules, the responsive grid from Global Constraints, product card, buttons, forms, reveal-on-scroll animation classes and a reduced-motion override.
- `app.js`: cart in `localStorage` key `cart:<storeSlug>` holding `{variantId, qty}[]`, drawer, header cart count, reveal via `IntersectionObserver`. All `localStorage` access is wrapped in try/catch.

Design direction: load and follow the `frontend-design` skill and `ui-ux-pro-max` (`/home/claude/ext/nextlevelbuilder_ui-ux-pro-max-skill/.claude/skills/ui-ux-pro-max/SKILL.md`) before writing CSS. The default theme is editorial fashion with large imagery and a restrained palette. It must not look like a generic template.

- [ ] **Step 1: Failing tests:** `html escapes <script> in product name`, `ar layout has dir=rtl and lang=ar`, `en layout has dir=ltr`, `themeCss rejects non-hex color`, `t falls back ar→en→key`.
- [ ] **Step 2:** Run `bun test tests/render.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `bun test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: rendering, theme, i18n, design system`.

### Task 5: Public pages

**Files:** Create `src/pages/public/{home,about,store,product,sales,contact}.ts`, modify `src/server.ts` (routes), create `tests/public.test.ts`

**Interfaces:** Consumes `listProducts`, `getProduct`, `effectivePrice`, `formatMoney`, `publicLayout`, `t`, and `getPageContent(db, storeId, key, locale): string` (add to `src/catalog/products.ts`, falling back to i18n defaults).
Routes: `GET /` home, `/about`, `/store?category&size&color&min&max&sort`, `/store/:id`, `/sales`, `/contact`, `POST /contact` (saves a message; honeypot field `website` must be empty; then redirects to `/contact?sent=1`).
The product page shows a variant picker; sold-out variants are disabled. It has an "Ask on WhatsApp" link from `waLink()` (Task 6) and up to 4 related products from the same category.

- [ ] **Step 1: Failing tests:** each route returns 200 with the store name; `/store?size=M` lists only products with an M variant in stock; `/sales` lists only on-sale products; `/store/<other store product id>` returns 404; hidden products don't appear; `POST /contact` with the honeypot filled saves nothing.
- [ ] **Step 2:** Run `bun test tests/public.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the pages and routes.
- [ ] **Step 4:** Run `bun test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: public storefront pages`.

### Task 6: Cart, checkout, orders and WhatsApp

**Files:** Create `src/orders/{zones,checkout,payment,whatsapp}.ts`, `src/pages/public/{cart,checkout,confirmation}.ts`, `tests/orders.test.ts`

**Interfaces — Produces:**
- `normalizePhone(input: string, defaultCountry = "970"): string | null`. Strips spaces, dashes and parentheses. `00` → `+`, and a leading `0` → `+970`. Valid results are digits only, 11–13 digits. `"059 123 4567"` → `"970591234567"`, `"+972 52-123-4567"` → `"972521234567"`.
- `waLink(phone: string, text: string): string` → `https://wa.me/<digits>?text=<encoded>`
- `orderWhatsAppText(order, items, locale): string`
- `interface PaymentMethod { id: string; label(locale): string; start(order): Promise<{ redirect?: string }> }` and `cod: PaymentMethod` (no redirect)
- `placeOrder(db, storeId, input: { items: {variantId: number; qty: number}[]; name: string; phone: string; zoneId: number; address: string; notes: string; payment: "cod" }): { ok: true; order: Order } | { ok: false; error: "empty"|"invalid_phone"|"invalid_zone"|"out_of_stock"|"invalid_item"; variantId?: number }`. Runs in one transaction: loads variants **joined to products of this store**, uses `effectivePrice`, checks `stock >= qty`, decrements stock and inserts the order and its items. `number` is per store, starting at 1001.
- `GET /cart` renders server-side from `POST /cart/preview` (JSON items → current prices and availability). `GET /checkout` shows the form with zones. `POST /checkout` calls `placeOrder` and redirects to `/order/:number?t=<token>`. The token is an HMAC of the order id, so customers can't browse other orders.

- [ ] **Step 1: Failing tests:** `normalizePhone` cases from Review Focus 5 and `"123"` → null; `placeOrder ignores client price` (there is no price field; the total equals the server price × qty + zone fee); `out_of_stock when qty > stock and stock unchanged`; `concurrent orders for last item: only one succeeds`; `variant of other store → invalid_item`; `confirmation without valid token → 404`; `waLink encodes Arabic text`.
- [ ] **Step 2:** Run `bun test tests/orders.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `bun test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: cart, checkout, orders, whatsapp`.

### Task 7: Owner control panel

**Files:** Create `src/pages/admin/{login,dashboard,products,orders,sales,pages,messages,settings}.ts`, `public/admin.css`, `public/admin.js`, `tests/admin.test.ts`

**Routes** (all except login use `requireOwner`; all POSTs use `checkCsrf`):
`GET/POST /admin/login`, `POST /admin/logout`, `GET /admin` (today's new orders, counts by status, top 5 products in the last 7 days), `GET /admin/products`, `GET/POST /admin/products/new`, `GET/POST /admin/products/:id/edit`, `POST /admin/products/:id/delete`, `POST /admin/products/:id/images` (multipart), `POST /admin/products/:id/images/order`, `GET /admin/orders?status=`, `GET /admin/orders/:id`, `POST /admin/orders/:id/status`, `GET/POST /admin/sales`, `GET/POST /admin/pages` (keys `hero_title`, `hero_subtitle`, `hero_image`, `home_intro`, `about_body`, `about_image`), `GET /admin/messages`, `GET/POST /admin/settings` (name, WhatsApp, Instagram, address, map URL, hours, default locale, delivery zones editor).
The nav shows a badge with the count of `new` orders and unread messages. The panel is usable on a phone.

- [ ] **Step 1: Failing tests:** `unauthenticated /admin redirects to login`; `owner A GET /admin/products/<B id>/edit → 404`; `owner A POST status to B order → 404`; `create product via form then appears on /store`; `status change to cancelled restores stock`; `settings zone fee change affects checkout total`.
- [ ] **Step 2:** Run `bun test tests/admin.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Cancelling an order adds item quantities back to their variants once; track this with the status transition, not a flag.
- [ ] **Step 4:** Run `bun test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: owner control panel`.

### Task 8: AI connection (MCP)

**Files:** Create `src/mcp/{keys,tools,endpoint}.ts`, `src/pages/admin/ai.ts`, `docs/AI-CONNECTION.md`, `tests/mcp.test.ts`

**Interfaces — Produces:**
- `createKey(db, storeId): string`. Returns `sk_<slug>_<32 random base64url>` once. Only `prefix` and a SHA-256 hash are stored.
- `verifyKey(db, store, bearer): boolean`. The key must belong to this store and not be revoked. `revokeKey(db, storeId, keyId)`.
- `POST /mcp` with `Authorization: Bearer <key>` handles JSON-RPC 2.0 methods `initialize` (protocolVersion `2025-06-18`, capabilities `{tools:{}}`), `notifications/initialized` (202), `tools/list` and `tools/call`. Return JSON responses (no streaming). An invalid key gets 401.
- Tools (JSON Schema inputs; every handler is passed `store.id`): `list_products{query?,category?,on_sale?}`, `get_product{id}`, `add_product{name_ar,name_en?,price_ils,category?,sizes?,colors?,stock?,image_urls?}` (downloads up to 6 images through `saveUpload`, with a 15s timeout), `update_product{id,…}`, `set_stock{product_id,size?,color?,stock}`, `set_sale{product_ids?|category?,percent,ends_at?}`, `list_orders{status?,since?}`, `update_order_status{number,status}`, `sales_summary{days=7}`, `update_store_info{whatsapp?,hours?,address?,instagram?}`. Prices in tool inputs and outputs are in shekels (decimal); convert to agorot internally.
- The admin AI page shows enable/disable, create key (shown once), the list of keys with revoke, and copy-paste setup steps for Claude and ChatGPT.

- [ ] **Step 1: Failing tests:** `no/invalid/revoked key → 401`; `store A key used on store B host → 401`; `tools/list returns 10 tools`; `add_product price_ils 149.9 stores 14990`; `update_product on other store id → isError result "not found"`; `update_order_status validates status enum`.
- [ ] **Step 2:** Run `bun test tests/mcp.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `bun test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: AI connection via MCP`.

### Task 9: Operator panel

**Files:** Create `src/pages/operator/{login,stores,store-form}.ts`, `tests/operator.test.ts`

Served on the host in env `OPERATOR_HOST` (default `admin.localhost`). Routes: `GET/POST /login`, `GET /` (stores list with domain and orders count), `GET/POST /stores/new`, `GET/POST /stores/:id` (name, slug, domains (one per line), default locale, theme fields with color pickers, logo upload, owner email + set password), `POST /stores/:id/impersonate` (opens that store's panel with a session flagged `impersonated`). Bootstrap the first operator with `bun run src/seed/operator.ts <email> <password>`.

- [ ] **Step 1: Failing tests:** `operator routes 404 on store hosts`; `create store with domain then resolveStore finds it`; `duplicate domain rejected with message`; `owner cannot log into operator panel`.
- [ ] **Step 2:** Run `bun test tests/operator.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `bun test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: operator panel`.

### Task 10: Demo store and deployment

**Files:** Create `src/seed/demo.ts`, `src/seed/operator.ts`, `deploy/Caddyfile`, `deploy/storefront.service`, `deploy/backup.sh`, `docs/DEPLOY.md`, `docs/ADD-A-STORE.md`, `README.md`

- Demo store: slug `demo`, name "Maison Layla" (fictional), 4 categories (New in, Women, Men, Accessories), 16 products with Arabic and English names, 5 on sale, delivery zones (Hebron ₪20, Bethlehem ₪20, Ramallah ₪25, Nablus ₪25, Jenin ₪30, Jerusalem ₪30, Inside 48 ₪70 as defaults the owner edits), and owner login `owner@demo.local`, password printed at seed time. Product images are generated locally with sharp (abstract fabric/texture gradients, no stock photos and no real brands).
- Caddyfile uses `on_demand_tls` with an `ask` endpoint `GET /_domain-check?domain=` that returns 200 only for domains in `store_domains`. The systemd unit runs `bun run src/server.ts`. `backup.sh` uses `sqlite3 .backup` nightly, keeping 14 days.
- `DEPLOY.md`: step-by-step for a fresh Ubuntu VPS, written for a non-expert. `ADD-A-STORE.md` covers creating a store from Instagram material: what to collect, operator panel steps and pointing the domain DNS.

- [ ] **Step 1: Failing test** `tests/seed.test.ts`: after seeding into a test db, `demo.localhost` home returns 200, lists ≥8 products and `/sales` has 5; the `_domain-check` known domain returns 200 and unknown returns 404.
- [ ] **Step 2:** Run `bun test tests/seed.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `bun test`. Expected: all PASS.
- [ ] **Step 5:** Commit `feat: demo store and deployment`.

### Task 11: Visual and end-to-end verification

**Files:** Create `tests/e2e/visual.ts` (Playwright, global install; not part of `bun test`)

- [ ] **Step 1:** Start the server with the seeded demo db. Use Playwright to screenshot Home, Store, Product, Sales, Contact, Cart, Checkout and the Admin dashboard at 390×844, 820×1180 and 1440×900, in both `ar` and `en`.
- [ ] **Step 2:** The script asserts there is no horizontal overflow (`document.documentElement.scrollWidth <= innerWidth`) and no console errors, and that grid column counts are 2/3/4 across the three widths.
- [ ] **Step 3:** Script a full flow: add a product with a size to the cart, check out with cash on delivery, see the confirmation, then log into admin, see the order with a `new` badge and mark it confirmed.
- [ ] **Step 4:** Review the screenshots by eye against the design direction and fix issues. Re-run until clean.
- [ ] **Step 5:** Commit `test: visual and end-to-end checks`.
