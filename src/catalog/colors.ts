import type { Locale } from "../types";

// Common clothing colours in both languages. Owners can also type "عربي | English" for anything else.
const PAIRS: [string, string][] = [
  ["أسود", "Black"], ["أبيض", "White"], ["أوف وايت", "Off-white"], ["رمادي", "Grey"], ["رمادي فاتح", "Light grey"], ["رمادي غامق", "Dark grey"],
  ["فحمي", "Charcoal"], ["كحلي", "Navy"], ["أزرق", "Blue"], ["أزرق فاتح", "Light blue"], ["سماوي", "Sky blue"], ["تركواز", "Turquoise"],
  ["أحمر", "Red"], ["عنابي", "Burgundy"], ["خمري", "Wine"], ["وردي", "Pink"], ["زهري", "Rose"], ["فوشيا", "Fuchsia"],
  ["أخضر", "Green"], ["أخضر غامق", "Dark green"], ["زيتي", "Olive"], ["أخضر زيتي", "Olive green"], ["كاكي", "Khaki"], ["نعناعي", "Mint"],
  ["بني", "Brown"], ["بني غامق", "Dark brown"], ["بني فاتح", "Light brown"], ["جملي", "Camel"], ["بيج", "Beige"], ["كريمي", "Cream"], ["سكري", "Ivory"], ["عاجي", "Ivory white"], ["رصاصي", "Slate grey"], ["نيلي", "Indigo"], ["مرجاني", "Coral"], ["لحمي", "Nude"], ["طوبي", "Brick"],
  ["عسلي", "Tan"], ["موكا", "Mocha"], ["أصفر", "Yellow"], ["خردلي", "Mustard"], ["برتقالي", "Orange"], ["بنفسجي", "Purple"],
  ["ليلكي", "Lilac"], ["ذهبي", "Gold"], ["فضي", "Silver"], ["متعدد الألوان", "Multicolour"],
];
const AR_TO_EN = new Map(PAIRS.map(([a, e]) => [a, e]));
const EN_TO_AR = new Map(PAIRS.map(([a, e]) => [e.toLowerCase(), a]));
const ARABIC = /[؀-ۿ]/;

export function colorLabel(raw: string, l: Locale): string {
  const v = (raw ?? "").trim();
  if (!v) return "";
  if (v.includes("|")) {
    const [x, y] = v.split("|").map((s) => s.trim());
    const ar = ARABIC.test(x) ? x : y, en = ARABIC.test(x) ? y : x;
    return (l === "ar" ? ar || en : en || ar) ?? v;
  }
  if (l === "en") return AR_TO_EN.get(v) ?? v;
  return EN_TO_AR.get(v.toLowerCase()) ?? v;
}
