// Seasonal styles: decorations laid over the shop's own look (never replacing its colours or fonts).
// Five ready-made versions for each season, from a light touch to the full festive dress.
export const SEASON_KINDS = ["christmas", "easter", "ramadan", "halloween", "blackfriday"] as const;
export type SeasonKind = (typeof SEASON_KINDS)[number];
/** strip: a decorated band under the header · fx: things falling or twinkling · ribbon: a greeting bar ·
 *  corners: ornaments in the page corners (computers) · badges: a small note on product photos.
 *  night: a night scene over the hills of Bethlehem with the star, a countdown to both Christmases and a passing sleigh ·
 *  tags: a paper gift tag hanging from the product photos. */
export type SeasonDeco = "strip" | "fx" | "ribbon" | "corners" | "badges" | "night" | "tags";
export type Season = { id: string; kind: SeasonKind; n: number; en: string; ar: string; deco: SeasonDeco[] };

export const SEASON_KIND_NAMES: Record<SeasonKind, { en: string; ar: string }> = {
  christmas: { en: "Christmas", ar: "عيد الميلاد" },
  easter: { en: "Easter", ar: "عيد الفصح" },
  ramadan: { en: "Ramadan & Eid", ar: "رمضان والعيد" },
  halloween: { en: "Halloween", ar: "الهالوين" },
  blackfriday: { en: "Black Friday", ar: "الجمعة البيضاء" },
};

/** Default greeting on the ribbon, and the note on product photos (the owner can write their own ribbon text). */
export const SEASON_WORDS: Record<SeasonKind, { ribbonEn: string; ribbonAr: string; badgeEn: string; badgeAr: string }> = {
  christmas: { ribbonEn: "Merry Christmas — gifts wrapped with love", ribbonAr: "ميلاد مجيد — هدايا مغلّفة بحب", badgeEn: "Christmas pick", badgeAr: "اختيار العيد" },
  easter: { ribbonEn: "Happy Easter — spring colours are in", ribbonAr: "فصح مجيد — وصلت ألوان الربيع", badgeEn: "Easter pick", badgeAr: "اختيار الفصح" },
  ramadan: { ribbonEn: "Ramadan Kareem — dress up for Eid", ribbonAr: "رمضان كريم — جهّز لبسة العيد", badgeEn: "For Eid", badgeAr: "لبسة العيد" },
  halloween: { ribbonEn: "Happy Halloween — spooky good prices", ribbonAr: "هالوين سعيد — أسعار مخيفة من حلاوتها", badgeEn: "Spooky deal", badgeAr: "عرض مخيف" },
  blackfriday: { ribbonEn: "Black Friday — our biggest sale of the year", ribbonAr: "الجمعة البيضاء — أكبر تخفيضات السنة", badgeEn: "Black Friday", badgeAr: "الجمعة البيضاء" },
};

const V: { deco: SeasonDeco[]; names: Record<SeasonKind, [string, string]> }[] = [
  { deco: ["strip"], names: { christmas: ["Garland", "زينة الأضواء"], easter: ["Spring eggs", "بيض الربيع"], ramadan: ["Lantern string", "حبل الفوانيس"], halloween: ["Spider web", "شبكة العنكبوت"], blackfriday: ["Sale tape", "شريط التخفيضات"] } },
  { deco: ["fx"], names: { christmas: ["Snowfall", "تساقط الثلج"], easter: ["Falling petals", "بتلات متساقطة"], ramadan: ["Starry night", "ليلة النجوم"], halloween: ["Flying bats", "خفافيش طائرة"], blackfriday: ["Falling tags", "بطاقات خصم متساقطة"] } },
  { deco: ["ribbon", "corners"], names: { christmas: ["Holly ribbon", "شريط الهولي"], easter: ["Egg hunt", "البحث عن البيض"], ramadan: ["Crescent", "الهلال"], halloween: ["Pumpkin patch", "حقل اليقطين"], blackfriday: ["Big sale banner", "لافتة التخفيضات"] } },
  { deco: ["strip", "badges"], names: { christmas: ["Festive cards", "بطاقات العيد"], easter: ["Easter cards", "بطاقات الفصح"], ramadan: ["Eid cards", "بطاقات العيد"], halloween: ["Spooky cards", "بطاقات مخيفة"], blackfriday: ["Sale stickers", "ملصقات الخصم"] } },
  { deco: ["strip", "fx", "ribbon", "corners", "badges"], names: { christmas: ["Full Christmas", "ميلاد كامل"], easter: ["Full Easter", "فصح كامل"], ramadan: ["Full Ramadan", "رمضان كامل"], halloween: ["Full Halloween", "هالوين كامل"], blackfriday: ["Full Black Friday", "جمعة بيضاء كاملة"] } },
];

export const SEASONS: Season[] = [
  ...SEASON_KINDS.flatMap((kind) => V.map((v, i) => ({ id: `${kind}-${i + 1}`, kind, n: i + 1, en: v.names[kind][0], ar: v.names[kind][1], deco: v.deco }))),
  // the grand Christmas: the night over Bethlehem, warm lights, real snow and gift tags
  { id: "christmas-6", kind: "christmas", n: 6, en: "Bethlehem night", ar: "ليلة بيت لحم", deco: ["strip", "fx", "night", "tags"] },
];

/** Days from one shop day (YYYY-MM-DD) to another. */
const dayNum = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86_400_000;

/** The countdown on the Bethlehem night: Christmas on 25 December, then the Orthodox Christmas on 7 January. */
export function christmasCountdown(today: string): { key: "xmas" | "orthodox"; days: number; target: string }[] {
  const y = +today.slice(0, 4);
  const xmas = today <= `${y}-12-25` ? `${y}-12-25` : `${y + 1}-12-25`;
  const orth = today <= `${y}-01-07` ? `${y}-01-07` : `${y + 1}-01-07`;
  return ([["xmas", xmas], ["orthodox", orth]] as const)
    .map(([key, target]) => ({ key, target, days: dayNum(target) - dayNum(today) }))
    .filter((c) => c.days <= 45)
    .sort((a, b) => a.days - b.days);
}
export const seasonById = (id: string | undefined | null): Season | undefined => SEASONS.find((s) => s.id === id);

/** The season showing now: set, and not past its last day (shop's own calendar day, YYYY-MM-DD). */
export function activeSeason(id: string | undefined, until: string | undefined, today: string): Season | undefined {
  const s = seasonById(id);
  if (!s) return undefined;
  if (until && /^\d{4}-\d\d-\d\d$/.test(until) && today > until) return undefined;
  return s;
}
