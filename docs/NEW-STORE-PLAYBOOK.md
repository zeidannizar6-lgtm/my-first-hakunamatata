# New store playbook

How we turn a shop's photos into a store that looks real on day one, the way Al Hafiri was built. Use it every time you hand me (or do yourself) a new shop.

`ADD-A-STORE.md` explains the panel clicks. This file is the recipe: what to collect, how to arrange it, and the checks before you show it to the owner.

---

## 1. What you send me

Put everything in one folder (or one chat message) per shop:

| What | How many | Notes |
|---|---|---|
| Product photos | 15–30 | Originals from the owner's phone are best. Instagram/Facebook downloads work but are smaller. |
| Logo | 1 | PNG with a clear background if they have one; a screenshot of the profile picture is OK for the demo. |
| Shop photos | 2–5 | The shop front, inside, the owner at work. These become the "visit us" and "about" photos. |
| Facts | — | Name, city, address with a landmark, WhatsApp, Instagram/Facebook, opening hours, what they're known for (tailoring, brides, kids, big sizes…). |
| Prices | if known | If not, I put believable prices and mark them as placeholders. |

Only real facts go in as facts. Anything I make up (prices, stock, reviews, dates) is listed in the store's `PLACEHOLDERS.md` so you can replace it before the shop goes live.

## 2. How I build it

**1. Sort the photos.** Group them by piece (one piece = all the photos of one jacket or one dress, in all its colours). Each piece becomes one product. Pick the sharpest photo as the first one, a model photo as the second (it shows on hover), and flat or detail shots after.

**2. Make 3–6 categories** from what the shop really sells (e.g. Jackets, Knitwear, Sweatshirts). Never an empty category.

**3. Pick the look family** from the shop's own world, not from fashion in general:

| Shop | Look family | Fonts | Palette from |
|---|---|---|---|
| Men's classic / tailoring | Menswear or Luxury | Serif headline + clean sans | The wall, the hangers, the bags (Al Hafiri: black, cream, wine) |
| Abayas / modest | Modest or Oriental | Amiri / a soft serif | The fabrics: black, sand, gold thread |
| Kids | Kids or Pastel | Round sans | The brightest toy or label colour, used once |
| Streetwear / sneakers | Streetwear or Bold colour | Heavy sans | The brand stickers and boxes |
| Brides / evening | Bridal or Evening | Elegant serif | Ivory, champagne, one deep accent |

Rule of thumb: one main colour (dark, for text and buttons), one accent (sale tags and small highlights only), one background close to the shop's walls.

**4. Arrange the home page** in this order, then remove what the shop can't fill:

1. Banner: their best tall photo, headline in 2 short lines.
2. Promises (delivery, cash on delivery, WhatsApp, the thing they're known for).
3. Welcome text: two sentences in the owner's voice.
4. Shop by category.
5. Collections: 2 live ones (e.g. "Winter essentials", "The knit edit").
6. New in.
7. Coming collection with countdown (only if there is a real next season, or mark the date as a placeholder).
8. Best sellers on a soft coloured band.
9. Lookbook / campaign photo.
10. Sale.
11. Extra promises block (gift cards, credits, tailoring).
12. Service (tailoring, alterations, styling).
13. Reviews, Instagram, Visit us.

**5. Turn on what sells:** gift cards and credits, the gift-card shelf, 3D effects (tilt, ring, depth, float), the icon style that fits (thin for classic, bold for streetwear), and a seasonal style if a holiday is near (Christmas for Bethlehem/Beit Jala shops, Ramadan, Eid…).

**6. Dummy data, done honestly.** Believable, never fake records: prices in the shop's range, sizes they stock, 2–4 colours per piece. No invented customer names or fake reviews presented as real; the reviews section stays empty until real customers leave them.

**7. Write `stores/<slug>/store.json`** from `docs/store-template/store.json`, put photos in `stores/<slug>/photos/` and the logo next to the json, then start the program: the store is imported automatically. When I improve a store later, I raise `designVersion` so the new look also reaches a store that's already in use (it never touches its orders, customers or staff).

## 3. Quality checklist (before you show the owner)

- [ ] Phone first: open it on a phone in Arabic and English. Nothing cut off, the bottom bar doesn't cover buttons.
- [ ] Every product has at least 2 photos, a price, sizes and a description in both languages.
- [ ] No empty category, collection or section.
- [ ] Logo is sharp on the header and in the footer (light logo on dark footer).
- [ ] WhatsApp button opens the right number; map opens the right place.
- [ ] Place one test order (cash on delivery) and confirm it in the panel, then delete it.
- [ ] Dark mode looks right.
- [ ] `PLACEHOLDERS.md` lists every made-up value.
- [ ] Seasonal style has an end date.

## 4. Showing it and handing it over

**The demo:** send the owner the phone link first (most of them will open it on WhatsApp). Then a 2-minute screen recording: add a product, confirm an order, put a piece on sale, change the banner.

**What to say:** it's their shop, their photos and their words; it works on every phone; orders come to WhatsApp and the panel; gift cards and credits bring customers back.

**Handover:** domain pointed, owner login sent privately (never in a group chat), password changed by the owner, placeholders replaced, shop un-paused.

## Files

- `docs/store-template/store.json`: an empty store with every field, fill in the `[brackets]`.
- `docs/store-template/photos/`: put the photos here when you copy the template to `stores/<slug>/`.
- `stores/alhafiri/`: the finished example to copy from.
