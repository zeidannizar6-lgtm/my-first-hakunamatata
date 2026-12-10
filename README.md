# Clothing Storefront Platform

One system that runs many branded online stores for clothing shops. Each store gets its own domain, look, products, owner control panel and optional AI connection.

**What shoppers get:** Home, About us, Store (with filters), Sales and Contact us pages; product pages with sizes and colors; a cart; checkout with cash on delivery; a "send order on WhatsApp" button; Arabic (right-to-left) and English; layouts for phone, tablet and desktop.

**What store owners get:** a control panel at `/admin` for products, photos, stock, categories, orders, sales, page text, messages, delivery prices and settings, plus an AI connection (`/mcp`) so they can manage the store from Claude or ChatGPT.

**What you (the operator) get:** a private panel to create stores, set their domain and theme, and open any store's panel for support.

## Run it on your computer

**Windows, the easy way:** double-click `START-HERE.bat`. The first time, it installs what it needs (a few minutes), creates the demo store, then opens the site in your browser. Keep the black window open while you use the site; close it to stop.

**Any system, by hand.** Requires [Bun](https://bun.sh) 1.1 or newer.

```bash
bun install              # installs sharp (image resizing)
bun run seed             # creates the demo store "Maison Layla" and prints the owner password
bun run dev              # starts on port 3000
```

Then open:
- Demo store: http://demo.localhost:3000
- Demo owner panel: http://demo.localhost:3000/admin
- Operator panel: http://admin.localhost:3000 (first run `bun run operator you@example.com "a-long-password"`)

`*.localhost` addresses work in Chrome, Edge and Firefox without any setup.

## Tests

```bash
bun test tests
```

## Docs

- `docs/DEPLOY.md`: put it online on a VPS, step by step
- `docs/CLOUDFLARE.md`: put it online with GitHub + Cloudflare Tunnel + your own domains
- `docs/GO-LIVE.md`: the short version for a server that gets its own padlocks
- `docs/ADD-A-STORE.md`: turn a store's Instagram into its website
- `docs/AI-CONNECTION.md`: connect Claude or ChatGPT to a store
- `docs/specs/…-design.md`: the approved design
- `docs/superpowers/plans/…`: the build plan

## Project layout

```
src/server.ts          entry point, routes
src/pages/public/      storefront pages
src/pages/admin/       owner control panel
src/pages/operator/    operator panel
src/mcp/               AI connection
src/catalog/           products, prices, photos, page text
src/orders/            checkout, delivery zones, WhatsApp links, payment methods
src/render/            HTML helpers, themes, layout, icons
src/i18n/              Arabic and English text
public/                CSS, JavaScript, fonts
deploy/                Caddy, systemd and backup files
```

Card payments: `src/orders/payment.ts` defines the `PaymentMethod` interface. Add a gateway there and it shows up at checkout.
