# Work plan (agreed 8 December 2026)

The owner's 13-point request is built in five rounds. Each round ends with tests, a browser check on phone and desktop
(Arabic and English), screenshots, the laptop folder updated, and the guide doc updated.

## The owner's answers (keep these)
- Store folders go in `passwords\` inside the project folder (`C:\Users\Gold Tech\OneDrive\Desktop\website for sell\passwords`).
  It syncs to OneDrive; the owner accepted that.
- Card payments: show a working example on a clearly made-up "demo bank" for now; a real provider (Lahza, PalPay, the
  client's bank) is connected per client later. Never imitate a real bank's page.
- The top header keeps hiding on scroll down and showing on scroll up (owner likes it). Point 12 of the request is a
  list of suggestions for all designs, not hard requirements: use what fits.
- Do every point of the request (points 1-11 and the three panels); point 12 is suggestions.

## Rounds
1. **Done.** Operator as a business: plans and billing (month/year/2 years/trial/no end, paid-until, renew, payments,
   auto-close, owner notice), stock history with who/when/why, logins managed by the operator, page limit per store,
   phone/tablet/computer preview (operator opens the store's own panel preview), store folders (store-info, passwords,
   .store file), one-click AI setup, staff permissions (orders, in-store sales) and the in-store sale screen.
2. **Done.** Design freedom: 46 ready-made looks in 10 styles (operator new-store form and owner Design page, with
   style filters); new design settings (buttons, spacing, card style, photo hover, heading capitals); per home section
   background (colour, photo or video), spacing and alignment; banner videos (home, Store, Sales, Contact); owner pages
   at /p/<address> built from 11 block types, limited by the operator's page limit, in menu/footer, copied with stores.
   Accent colours are nudged automatically when needed so sale tags and prices stay readable.
3. **Done.** Shop sections: "New arrivals" (rail + a "New" badge for pieces added in the last N days, owner sets N);
   best sellers (pieces sold in 90 days, cancelled orders left out: home grid, badge, Store sort); collections
   (Catalog → Collections: name, line, cover, pieces; home tiles; /collections/<address>); a coming collection
   (launch date in Palestine time, countdown on home and its page, shoppers leave their phone, owner sees them with
   WhatsApp links, its pieces stay hidden and appear by themselves at launch); customer reviews (stars + words +
   optional private phone that marks "Verified buyer"; Catalog → Reviews to show/hide/feature/delete, auto-approve
   switch; average on the piece and in Google data; "What customers say" on home); sale end countdown on pieces.
   Older saved designs get the four new home sections once; the owner can turn each off in Design. Copies carry
   collections; moves also carry reviews and sign-ups.
4. **Done.** Money and trust, set in **Website → Payments & credits**:
   - Return policy page (Pages → Return policy; starts from a template, not legal advice), linked from the footer,
     every piece, checkout and the order page.
   - Demo-bank card payment (off by default): a made-up test bank with Approve/Decline, no card fields, no money.
     Orders show "Paid (demo)"; the owner is alerted only after approval; decline or 30 minutes unfinished cancels
     the order and returns the stock. A waiting card order can only be cancelled by hand.
   - Reserve to try in the shop (off by default): no address or delivery fee, the owner's day choices (2/3/7),
     a piece cap, one open reservation per phone, held until 23:59 on the last day. In the order the owner or staff
     ticks what was bought; the rest goes back on sale; expired holds release by themselves. No credits are spent
     on a reservation; a discount code shrinks to what was bought.
   - Credits (off by default): spend X ₪ = 1 credit, N credits = Y ₪ off. Earned on delivery (goods only) and on
     in-store sales with a phone; reversed if the order is cancelled; spent at checkout in whole steps, given back
     on cancel. Credits page: balances, history with order links, hand corrections with a reason.
   - One rule for what counts as a sale (unpaid card orders and open reservations don't).
5. **Done.** Polish from point 12 (suggestions):
   - Already there from earlier rounds: page transitions, the phone bottom bar, the fly-to-bag cart animation with
     the count bump, toast messages, low-stock notes, the hiding header; sale countdowns came in round 3.
   - Added: dark mode (Design → Dark mode: off / follow the shopper's phone / with a switch in the menu and footer;
     dark colours worked out per look, logo turned light; looks that are already dark stay as they are),
     skeleton placeholders in the cart and order summary, and "just bought" notes (Collections → Badges and notes,
     off by default; real sales only, piece + city + rough time, never names or phones, 3 per visit).
   - Fixed: a failed cart load used to empty the shopper's cart; reports no longer count unfinished card payments
     and unvisited reservations as cancellations.

## Things to remember
- The AI connection only works once a shop is online on its domain (not on localhost).
- Expired plans close the shop to shoppers; the owner panel, AI and in-store sales keep working.
- Staff can't cancel orders, and their in-store discount is capped at 10%.
- A coming collection opens on the first shop visit after its time (no background job needed). Message the people
  waiting from Catalog → Collections; nothing is sent automatically.
- Credits are tied to the phone number typed at checkout (no login). Check the number when you confirm an order
  that uses credits. A balance can go below zero if a delivered order is cancelled after its credits were spent.
- Copying a store as a template now also copies its card-demo, reserve and credit settings (not balances).
- Discount code uses aren't given back when an order is cancelled (same as before).
- Reviews have no photos yet, and a reviewer isn't asked to prove the phone is theirs (it only adds "Verified buyer"
  when that number really bought the piece).
