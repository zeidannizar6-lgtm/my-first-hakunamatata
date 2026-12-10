# Clothing Storefront Platform — Design

Date: 2026-12-07 · Status: draft, awaiting approval

## 1. Intent and why

The owner of this project wants to sell ready-made websites to clothing stores. He builds one excellent base storefront once, then produces a branded copy for each store (logo, colors, photos and products taken from the store's Instagram, with the store's permission) and sells it together with hosting and a domain. Ten stores have already agreed.

Success means a store owner looks at the site and wants to pay for it: it looks like *their* brand, works well on a phone, takes real orders, and the owner can update it himself without calling anyone.

### People

- **Shoppers**: mostly arriving from Instagram on phones; also tablets and desktops. Mostly Arabic-speaking.
- **Store owners**: non-technical. They manage products, prices, stock, sales and orders, either in a control panel or by telling their AI app (Claude, ChatGPT…) what to do.
- **Platform operator** (the project owner): creates new stores, sets their domain and theme, and supports them.

## 2. Goals, non-goals, anti-goals

**Goals**
- Shoppers can browse every piece with price, sizes and colors; message the store on WhatsApp/Instagram about a specific piece; and order with home delivery.
- Each store owner has a login and control panel for products, orders, sales, page content and settings.
- Each store owner can optionally connect an AI app that can do the same jobs through a secure, store-scoped key.
- One codebase and one server run all stores; a new store can be added in minutes.
- Responsive on phone, tablet and desktop; Arabic (right-to-left) and English.

**Non-goals (v1)**
- Online card payment. The checkout is built so that a payment provider can be plugged in later; v1 ships cash on delivery. (Stripe is not available in Palestine; each store would need its own local gateway account.)
- Automatic WhatsApp messages to the owner. That requires a paid WhatsApp Business API account; v1 shows new orders in the panel with a badge and gives a one-tap "send this order on WhatsApp" button (see §6).
- Customer accounts, reviews, wishlists, multi-vendor marketplace, mobile apps.
- Automatic Instagram scraping. Store content is loaded by the operator from material the store provides or from their public profile.

**Anti-goals (failure even if it "works")**
- All ten sites look like the same template with a different logo.
- Arabic layout is broken or reads like machine translation.
- Slow on a mid-range phone on mobile data.
- An owner can see or change another store's data.
- An owner needs the operator for everyday changes.

## 3. Constraints

- Package installs are disabled in the build environment. The platform is built on what is available: **Bun** (web server, SQLite database, password hashing, bundler, test runner), TypeScript, and **sharp** (image resizing), with no other dependencies.
- Hosting: a single small Linux server (VPS) serving every store's domain with automatic HTTPS.
- Currency: Israeli shekel (₪). Delivery fees vary by city.

## 4. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | One shared platform on Bun + SQLite, server-rendered pages, hand-written animations | Can be fully built and tested now; one server, one bill, fix once for all stores. Animations are written by hand in the React Bits style rather than taken from the library. |
| B | Same shared platform on Next.js + Supabase + Vercel | Industry standard with the full React Bits library, but blocked until package installs are enabled (new chat), and it depends on two outside services whose costs grow per store. |
| C | Shopify / WooCommerce theme per store | Proven checkout, but monthly fees per store, generic look, limited payments in Palestine, and less of the operator's own product. |

The owner said "go for it"; A is the builder's call because it can be delivered and verified now.

## 5. What the shopper sees

### Pages

| Page | Content |
|---|---|
| **Home** | Hero image + headline + "Shop now"; new arrivals; sale teaser; categories; Instagram-style photo strip; store location/hours strip |
| **About us** | Store story, photos, values (editable in the panel) |
| **Store** | All products in a grid; filter by category, size, color and price; sort by newest/price |
| **Product** (inside Store) | Photo gallery, price (with old price if on sale), size and color picker, stock state, "Add to cart", "Ask on WhatsApp" (message pre-filled with product name and link), related pieces |
| **Sales** | Only discounted products, filled automatically from the panel |
| **Contact us** | WhatsApp, phone, Instagram, address with map link, opening hours, message form (messages appear in the panel) |
| Cart | Line items, sizes, quantities, subtotal |
| Checkout | Name, phone, city (sets delivery fee), address, notes, payment method (cash on delivery in v1) |
| Order confirmation | Order number, summary, "Send order on WhatsApp" button |

Sketch (phone):

```
┌────────────────────────┐
│ ☰   LOGO        🛒 2   │
├────────────────────────┤
│  [ hero photo ]        │
│  New winter collection │
│  [ Shop now ]          │
├────────────────────────┤
│ [img] [img]            │
│ ₪120  ₪95 ̶₪̶1̶3̶0̶        │
│ [img] [img]            │
├────────────────────────┤
│ 💬 WhatsApp  📍 Map    │
└────────────────────────┘
```

### Layout and feel
- Product grid: 2 columns on phone, 3 on tablet, 4 on desktop. Navigation becomes a full menu on desktop.
- Arabic is the default language, with an English switch; the layout mirrors for right-to-left.
- Each store has a **theme**: colors, two fonts, logo, corner style, hero style. This is what makes each site look like its brand rather than a template.
- Motion: subtle entrance animations, image hover/zoom, smooth cart drawer, animated sale badges — all respecting "reduce motion" settings.
- Design direction follows the frontend-design and UI/UX Pro Max skills; copy follows the marketing copywriting and CRO skills.
- Performance: images resized into several sizes on upload and served lazily; pages are server-rendered with minimal JavaScript.

## 6. What the store owner gets

### Control panel (`/admin`)
- **Login** with email and password.
- **Dashboard**: today's new orders, orders by status, best sellers this week.
- **Products**: add/edit/delete; photos (drag to reorder); price; old price for sales; category; sizes and colors with stock per variant; "sold out" toggle; visible/hidden.
- **Orders**: list with status (new → confirmed → out for delivery → delivered / cancelled); order details; one tap to call or WhatsApp the customer. New orders show a badge.
- **Sales**: set a discount on chosen products or a whole category, with optional end date.
- **Pages**: edit the hero, Home text, About text and photos.
- **Messages**: from the Contact form.
- **Settings**: store name, WhatsApp number, Instagram, address, opening hours, delivery fee per city, languages.
- **AI connection**: turn on/off, create or revoke the AI key, copy-paste setup instructions.

### AI connection
Each store exposes a standard AI connection endpoint (MCP, the protocol Claude and ChatGPT use to connect to outside tools) at `/mcp`, protected by that store's key. Available actions:
`list_products`, `get_product`, `add_product` (photos by URL), `update_product`, `set_stock`, `set_sale`, `list_orders`, `update_order_status`, `sales_summary`, `update_store_info`.
Every action is restricted to the key's store. Keys can be revoked at any time from the panel.

### Operator panel
A separate login for the platform operator: create a store, set its domain(s), theme and owner login, and open any store's panel for support.

## 7. Orders flow

1. Shopper adds items to the cart (kept in the browser).
2. At checkout the server re-checks prices and stock, adds the delivery fee for the chosen city, and saves the order.
3. Stock is reduced; the order appears in the panel as **new**.
4. The confirmation page shows the order number and a "Send order on WhatsApp" button that opens the store's WhatsApp with the order summary filled in.
5. The owner confirms and updates the status as it moves.

Payment is handled through a single "payment method" interface so a card gateway can be added later without changing the checkout.

## 8. How it's built (builder's calls)

- **One Bun server** serves all stores. The request's domain decides which store is shown; every database query is filtered by store.
- **SQLite** database (one file) with tables for stores, users, products, variants, images, orders, order items, messages, AI keys, and delivery zones.
- **Pages are rendered on the server** as HTML with small amounts of JavaScript for the cart, filters, gallery and animations.
- **Uploads** go to disk; sharp creates resized versions.
- **Security**: hashed passwords, secure cookies for sessions, protection against forged form submissions, login rate limiting, store isolation tested.
- **Tests** with Bun's test runner for store isolation, checkout totals, stock, auth and the AI connection.
- **Deployment**: Ubuntu server, Caddy for automatic HTTPS on every store domain, the app as a system service, nightly database backups. A setup guide is included.
- **Demo store**: a fully filled-in sample store ("demo") so the operator can show the product before a real store's content is loaded.

## 9. Left to the builder

Exact visual design of the default theme, database column details, folder structure, the list of cities and default delivery fees (editable later), and the wording of default page text.

## 10. After approval

1. Write the step-by-step build plan.
2. Build the platform with the demo store.
3. Load the first real store from the content the operator provides, then the other nine.
