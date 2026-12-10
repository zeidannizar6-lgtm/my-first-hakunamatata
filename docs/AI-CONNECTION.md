# Connecting an AI app to a store

Every store has its own AI connection. Once it's on, the store owner can manage the shop by talking to Claude, ChatGPT or any app that supports MCP connectors.

## Turn it on

1. Log in to the store's control panel: `https://<store-domain>/admin`
2. Open **AI connection** and click **Turn on**.
3. Click **Create a new key**. The page shows a connection address like:

   ```
   https://layla-boutique.com/mcp/sk_layla_Xy...
   ```

   Copy it right away. It's only shown once.

## Add it to the AI app

- **Claude:** Settings → Connectors → Add custom connector → paste the connection address.
- **ChatGPT:** Settings → Connectors (developer mode) → Create → paste the connection address.
- **Apps that support headers** (Claude Code, Cursor, etc.): use `https://<store-domain>/mcp` with the header `Authorization: Bearer <key>`.

## What the owner can ask

| Ask | Tool used |
|---|---|
| "Show me everything in the Women category" | `list_products` |
| "Add a black wool coat, 180 shekels, sizes S to XL, 2 of each" (plus photo links) | `add_product` |
| "Change the price of the beige abaya to 220" | `update_product` |
| "The red dress in M is sold out" | `set_stock` |
| "Put all of Men on 20% off until Friday" | `set_sale` |
| "What new orders came in today?" | `list_orders` |
| "Mark order 1004 as out for delivery" | `update_order_status` |
| "How much did we sell this week?" | `sales_summary` |
| "Change our WhatsApp number to 059…" | `update_store_info` |

Prices are always in shekels. Each key can only see and change its own store.

## Safety

- Anyone with the key can change products and orders. Treat it like a password.
- If a key leaks, click **Revoke** next to it and create a new one. The old one stops working immediately.
- **Turn off** disables every key for the store at once.
- Photo links must be public `http(s)` addresses. The server won't fetch internal network addresses.
