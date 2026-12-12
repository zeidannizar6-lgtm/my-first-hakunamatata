# Adding a new store (from its Instagram)

Plan on about an hour per store once you have the material.

## 1. Collect from the store (with their permission)

From the store's Instagram and a short chat with the owner:

- **Logo.** Ask for the original file. If they don't have one, a clean screenshot of the profile picture works for now.
- **Colors.** Pick 2–3 colors that appear again and again in their posts (walls, bags, packaging, logo).
- **Product photos.** 2–4 photos per piece. Ask the owner for originals: Instagram downloads are compressed.
- **For each piece:** name, price, sizes, colors and how many are in stock.
- **Shop details:** WhatsApp number, address, Google Maps link, opening hours.
- **Their story:** 3–5 sentences for the About us page.
- **A banner photo:** their best wide or tall photo for the home page.
- **Domain:** the address they want (e.g. `laylaboutique.ps` or `laylaboutique.com`).

## 2. Create the store (operator panel)

1. Go to `https://admin.yourdomain.com` → **New store**.
2. **Start from:** a blank store, one of the 162 ready-made looks (filter them by style: classic, modern, streetwear, boutique, kids, modest, luxury, minimal, bold colour, natural, evening, sport, vintage, summer, denim, pastel, dark, oriental, bridal, menswear), or **Copy a store** to reuse another store's look, pages, products, delivery areas or discount codes. A copy never brings orders, customers, messages, staff logins, phone numbers or alert keys. (You can also start a copy from a store's **Domains and copies** page.)
3. Fill in:
   - **Store name** and a **short id** (e.g. `layla`). The id can't be changed later.
   - **Domains**, one per line (without `www`; it's handled automatically).
   - **Look** (blank stores only): main color, accent color (used for sale tags), background, text color, fonts, corners and banner style. Try a few combinations and check the preview at `http://layla.localhost:3000` locally or on the live domain.
   - **Logo**
   - **Owner email and password.** This is what the store owner logs in with.
4. Pick the **plan** (monthly, yearly, two years, a 14-day trial, or no end date). The shop closes by itself the day after the plan ends; renew it on the store's **Plan, domains, logins** page.
5. Click **Create store**. Default delivery prices for the main cities are added automatically.

## 3. Fill in the content (store panel)

Click **Open panel** next to the store. You're now inside its control panel.

1. **Settings:** WhatsApp, address, map link, hours and delivery prices.
2. **Categories:** e.g. Abayas, Dresses, Men, Accessories.
3. **Products:** add each piece with its photos, sizes and stock.
4. **Pages:** banner headline and photo (or a banner video), intro, About us text and photo.
5. **Design:** switch to any ready-made look, then fine-tune colours, fonts, buttons, spacing, card style, the header and footer (8 and 7 styles), social icons and 3D effects. **Seasonal styles** add holiday decorations over the look without changing it. Under **Home page sections**, each section can get its own colour, photo or video background.
6. **Your pages:** add extra pages (story, size guide, campaign…) from blocks. The number allowed is set on the store's **Plan, domains, logins** page.

Background videos: MP4 from any phone, up to 40 MB; 5–10 MB is kinder to customers on mobile data. iPhone "High Efficiency" videos are refused with instructions, because many Android phones can't play them.

Tip: if the AI connection is on, you can add many products quickly by giving Claude or ChatGPT the list. See `AI-CONNECTION.md`.

## 4. Point the domain

Add the domain on the store's **Domains and copies** page, then add the A record it shows at the domain company (the **Hosting** page lists every record). Press **Check DNS** to see when it points to the server. Within a few minutes of DNS working, the site loads with HTTPS.

Tip: **Pause the shop** on the same page to stop everything, for example when a client stops paying: shoppers see a "back soon" page, and the owner and staff can't log in, use the control panel or the AI connection. Only you can still open its panel. Nothing is deleted. (To hide a shop that isn't sold yet, use its private preview login instead.)

## 5. Hand it over

Send the owner:
- the site address
- the panel address: `https://their-domain/admin`
- their email and password, and ask them to change the password in **Settings**
- a 5-minute walkthrough: adding a product, confirming an order, putting pieces on sale
