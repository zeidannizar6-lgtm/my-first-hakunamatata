const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

function westernDigits(s: string): string {
  return s.replace(/[٠-٩۰-۹]/g, (d) => String(Math.max(ARABIC_DIGITS.indexOf(d), PERSIAN_DIGITS.indexOf(d))));
}

/** Normalizes local/international phone input to digits-only international form (e.g. 970591234567). */
export function normalizePhone(input: string, defaultCountry = "970"): string | null {
  let s = westernDigits(String(input ?? "")).trim();
  if (!s || /[a-z]/i.test(s)) return null;
  s = s.replace(/[\s\-().]/g, "");
  if (s.startsWith("+")) s = s.slice(1);
  else if (s.startsWith("00")) s = s.slice(2);
  else if (s.startsWith("0")) s = defaultCountry + s.slice(1);
  if (!/^\d{11,13}$/.test(s)) return null;
  return s;
}

export function waLink(phone: string, text: string): string | null {
  const p = normalizePhone(phone);
  if (!p) return null;
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}

export function telLink(phone: string): string | null {
  const p = normalizePhone(phone);
  return p ? `tel:+${p}` : null;
}
