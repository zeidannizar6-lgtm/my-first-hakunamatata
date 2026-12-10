// Shop rules the owner sets (New badge, reviews, credits, reserve-to-try, demo card payment).
// One checker for every way they arrive: the owner's forms, store copies and moves.
export const RESERVE_DAY_CHOICES = [2, 3, 7] as const;

export type ShopRules = {
  newDays?: number; reviewsOff?: boolean; reviewsAuto?: boolean;
  /** Credits: every `creditEvery` agorot spent earns 1 credit; `creditRedeemN` credits take `creditRedeemValue` agorot off. */
  creditsOn?: boolean; creditEvery?: number; creditRedeemN?: number; creditRedeemValue?: number;
  /** Reserve to try in the shop: how many days shoppers may pick from, and the most pieces in one reservation. */
  reserveOn?: boolean; reserveDays?: number[]; reserveMaxPieces?: number;
  /** The made-up "demo bank" card payment, for showing clients how online payment will work. */
  cardDemo?: boolean;
  /** Small "just bought" notes from real recent sales (piece, city, rough time). */
  proofPopups?: boolean;
  /** Gift cards: amounts offered in the shop (agorot), an optional custom range, and how many months a card lasts (0 = no end). */
  giftCardsOn?: boolean; giftAmounts?: number[]; giftCustomMin?: number; giftCustomMax?: number; giftMonths?: number;
  /** Gift card "products" shown in the shop list (amount 0 = the shopper picks), and whether the menu/footer link is hidden. */
  giftShelf?: GiftTile[]; giftHideMenu?: boolean;
  /** Seasonal style laid over the look (an id from catalog/seasons), its last day (YYYY-MM-DD), and the owner's own greeting. */
  season?: string; seasonUntil?: string; seasonTextAr?: string; seasonTextEn?: string;
};
export const GIFT_TILE_DESIGNS = ["brand", "foil", "noir", "blush", "pattern", "festive"] as const;
export type GiftTile = { id: string; nameAr: string; nameEn: string; design: (typeof GIFT_TILE_DESIGNS)[number]; amount: number; on: boolean };
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, "").trim().slice(0, max) : "");
function cleanShelf(v: unknown): GiftTile[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const seen = new Set<string>();
  const out: GiftTile[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    const id = typeof o.id === "string" && /^[a-z0-9]{2,12}$/.test(o.id) ? o.id : null;
    const amount = o.amount === 0 ? 0 : int(o.amount, 100, 10_000_000);
    if (!id || seen.has(id) || amount === undefined) continue;
    seen.add(id);
    const design = (GIFT_TILE_DESIGNS as readonly unknown[]).includes(o.design) ? (o.design as GiftTile["design"]) : "brand";
    out.push({ id, nameAr: text(o.nameAr, 40), nameEn: text(o.nameEn, 40), design, amount, on: o.on === true });
    if (out.length >= 12) break;
  }
  return out;
}

const int = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : undefined);
const bool = (v: unknown) => (typeof v === "boolean" ? v : undefined);

/** Keeps only known rules with sane values; anything else is dropped. */
export function cleanRules(r: Record<string, unknown>): ShopRules {
  const out: ShopRules = {
    newDays: int(r.newDays, 0, 120), reviewsOff: bool(r.reviewsOff), reviewsAuto: bool(r.reviewsAuto),
    creditsOn: bool(r.creditsOn), creditEvery: int(r.creditEvery, 100, 10_000_000), creditRedeemN: int(r.creditRedeemN, 1, 10_000), creditRedeemValue: int(r.creditRedeemValue, 100, 10_000_000),
    reserveOn: bool(r.reserveOn), reserveMaxPieces: int(r.reserveMaxPieces, 1, 10), cardDemo: bool(r.cardDemo), proofPopups: bool(r.proofPopups),
    giftCardsOn: bool(r.giftCardsOn), giftCustomMin: int(r.giftCustomMin, 100, 10_000_000), giftCustomMax: int(r.giftCustomMax, 100, 10_000_000), giftMonths: int(r.giftMonths, 0, 120),
    giftAmounts: Array.isArray(r.giftAmounts) ? [...new Set(r.giftAmounts.filter((a) => int(a, 100, 10_000_000) !== undefined) as number[])].sort((a, b) => a - b).slice(0, 8) : undefined,
    giftShelf: cleanShelf(r.giftShelf), giftHideMenu: bool(r.giftHideMenu),
    season: typeof r.season === "string" && /^[a-z]+-[1-5]$/.test(r.season) ? r.season : undefined,
    seasonUntil: typeof r.seasonUntil === "string" && /^\d{4}-\d\d-\d\d$/.test(r.seasonUntil) ? r.seasonUntil : undefined,
    seasonTextAr: typeof r.seasonTextAr === "string" ? text(r.seasonTextAr, 90) || undefined : undefined,
    seasonTextEn: typeof r.seasonTextEn === "string" ? text(r.seasonTextEn, 90) || undefined : undefined,
    reserveDays: Array.isArray(r.reserveDays) ? [...new Set(r.reserveDays.filter((d) => (RESERVE_DAY_CHOICES as readonly unknown[]).includes(d)) as number[])].sort((a, b) => a - b) : undefined,
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined)) as ShopRules;
}
export const RULE_KEYS = ["newDays", "reviewsOff", "reviewsAuto", "creditsOn", "creditEvery", "creditRedeemN", "creditRedeemValue", "reserveOn", "reserveDays", "reserveMaxPieces", "cardDemo", "proofPopups", "giftCardsOn", "giftAmounts", "giftCustomMin", "giftCustomMax", "giftMonths", "giftShelf", "giftHideMenu", "season", "seasonUntil", "seasonTextAr", "seasonTextEn"] as const;
