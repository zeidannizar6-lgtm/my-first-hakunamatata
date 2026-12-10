import type { HomeSection, HomeKey, HomeBlock } from "../types";
import { HERO_IDS } from "./hero-layouts";
import { DEFAULT_THEME, HOME_SECTIONS, HEADER_STYLES, FOOTER_STYLES, FX3D, BLOCK_KINDS, NEW_SECTIONS_V2, type CustomFont, type Theme } from "../types";

export { HOME_SECTIONS };

/** Self-hosted Latin fonts (public/fonts). Arabic text falls back to the device's Arabic system font. */
export const FONTS: Record<string, { label: string; stack: string; face?: string }> = {
  anton: { label: "Anton (tall condensed)", stack: `"Anton", "Arial Narrow", sans-serif`, face: `@font-face{font-family:"Anton";src:url(/assets/fonts/anton.woff) format("woff");font-display:swap}` },
  "archivo-black": { label: "Archivo Black (heavy)", stack: `"Archivo Black", "Arial Black", sans-serif`, face: `@font-face{font-family:"Archivo Black";src:url(/assets/fonts/archivo-black.woff) format("woff");font-display:swap}` },
  cardo: { label: "Cardo (classic serif)", stack: `"Cardo", Georgia, serif`, face: `@font-face{font-family:"Cardo";src:url(/assets/fonts/cardo.woff) format("woff");font-display:swap}@font-face{font-family:"Cardo";font-weight:700;src:url(/assets/fonts/cardo-bold.woff) format("woff");font-display:swap}` },
  gelasio: { label: "Gelasio (warm serif)", stack: `"Gelasio", Georgia, serif`, face: `@font-face{font-family:"Gelasio";font-weight:400 700;src:url(/assets/fonts/gelasio.woff) format("woff");font-display:swap}` },
  dmsans: { label: "DM Sans (clean)", stack: `"DM Sans", system-ui, sans-serif`, face: `@font-face{font-family:"DM Sans";font-weight:100 1000;src:url(/assets/fonts/dmsans.woff) format("woff");font-display:swap}` },
  playfair: { label: "Playfair Display (fashion serif)", stack: `"Playfair Display", Georgia, serif`, face: `@font-face{font-family:"Playfair Display";font-weight:400 900;src:url(/assets/fonts/playfair.woff) format("woff");font-display:swap}` },
  bodoni: { label: "Bodoni Moda (luxury)", stack: `"Bodoni Moda", Didot, Georgia, serif`, face: `@font-face{font-family:"Bodoni Moda";font-weight:400 900;src:url(/assets/fonts/bodoni.woff) format("woff");font-display:swap}` },
  cormorant: { label: "Cormorant Garamond (refined)", stack: `"Cormorant Garamond", Garamond, Georgia, serif`, face: `@font-face{font-family:"Cormorant Garamond";font-weight:300 700;src:url(/assets/fonts/cormorant.woff) format("woff");font-display:swap}` },
  marcellus: { label: "Marcellus (carved classic)", stack: `"Marcellus", Georgia, serif`, face: `@font-face{font-family:"Marcellus";src:url(/assets/fonts/marcellus.woff) format("woff");font-display:swap}` },
  bebas: { label: "Bebas Neue (bold capitals)", stack: `"Bebas Neue", "Arial Narrow", sans-serif`, face: `@font-face{font-family:"Bebas Neue";src:url(/assets/fonts/bebas.woff) format("woff");font-display:swap}` },
  syne: { label: "Syne (modern, wide)", stack: `"Syne", system-ui, sans-serif`, face: `@font-face{font-family:"Syne";font-weight:400 800;src:url(/assets/fonts/syne.woff) format("woff");font-display:swap}` },
  jost: { label: "Jost (geometric)", stack: `"Jost", system-ui, sans-serif`, face: `@font-face{font-family:"Jost";font-weight:100 900;src:url(/assets/fonts/jost.woff) format("woff");font-display:swap}` },
  manrope: { label: "Manrope (soft modern)", stack: `"Manrope", system-ui, sans-serif`, face: `@font-face{font-family:"Manrope";font-weight:200 800;src:url(/assets/fonts/manrope.woff) format("woff");font-display:swap}` },
  system: { label: "System", stack: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` },
};

const ARABIC_FALLBACK = `"SF Arabic", "Geeza Pro", "Noto Sans Arabic", "Segoe UI", Tahoma, sans-serif`;
const face = (family: string, file: string, weight = "400") =>
  `@font-face{font-family:"${family}";font-weight:${weight};src:url(/assets/fonts/${file}.woff) format("woff");font-display:swap}`;

/** Self-hosted Arabic fonts (Google Fonts, OFL), subset to Arabic + Latin basics. */
export const AR_FONTS: Record<string, { label: string; stack: string; face: string }> = {
  elmessiri: { label: "El Messiri (elegant)", stack: `"El Messiri", ${ARABIC_FALLBACK}`, face: face("El Messiri", "elmessiri", "400 700") },
  amiri: { label: "Amiri (classic naskh)", stack: `"Amiri", ${ARABIC_FALLBACK}`, face: face("Amiri", "amiri-400") + face("Amiri", "amiri-700", "700") },
  cairo: { label: "Cairo (modern, bold)", stack: `"Cairo", ${ARABIC_FALLBACK}`, face: face("Cairo", "cairo", "200 1000") },
  plexar: { label: "IBM Plex Sans Arabic (clean)", stack: `"IBM Plex Sans Arabic", ${ARABIC_FALLBACK}`, face: face("IBM Plex Sans Arabic", "plexar-400") + face("IBM Plex Sans Arabic", "plexar-600", "600") },
  tajawal: { label: "Tajawal (friendly)", stack: `"Tajawal", ${ARABIC_FALLBACK}`, face: face("Tajawal", "tajawal-400") + face("Tajawal", "tajawal-700", "700") },
  almarai: { label: "Almarai (clean, Gulf style)", stack: `"Almarai", ${ARABIC_FALLBACK}`, face: face("Almarai", "almarai-400") + face("Almarai", "almarai-700", "700") },
  readexpro: { label: "Readex Pro (modern)", stack: `"Readex Pro", ${ARABIC_FALLBACK}`, face: face("Readex Pro", "readexpro", "160 700") },
  alexandria: { label: "Alexandria (geometric)", stack: `"Alexandria", ${ARABIC_FALLBACK}`, face: face("Alexandria", "alexandria", "100 900") },
  changa: { label: "Changa (sporty)", stack: `"Changa", ${ARABIC_FALLBACK}`, face: face("Changa", "changa", "200 800") },
  notonaskh: { label: "Noto Naskh (easy reading)", stack: `"Noto Naskh Arabic", ${ARABIC_FALLBACK}`, face: face("Noto Naskh Arabic", "notonaskh", "400 700") },
  reemkufi: { label: "Reem Kufi (kufi headings)", stack: `"Reem Kufi", ${ARABIC_FALLBACK}`, face: face("Reem Kufi", "reemkufi", "400 700") },
  arefruqaa: { label: "Aref Ruqaa (calligraphy)", stack: `"Aref Ruqaa", ${ARABIC_FALLBACK}`, face: face("Aref Ruqaa", "arefruqaa-400") + face("Aref Ruqaa", "arefruqaa-700", "700") },
  lalezar: { label: "Lalezar (bold display)", stack: `"Lalezar", ${ARABIC_FALLBACK}`, face: face("Lalezar", "lalezar") },
};

const LATIN_FALLBACK = `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
const FONT_FORMATS = { woff2: "woff2", woff: "woff", truetype: "ttf", opentype: "otf" } as const;

/** Keeps only well-formed uploaded-font records: generated id, a path under the store's fonts folder, a known format. */
function cleanFonts(v: unknown): CustomFont[] {
  if (!Array.isArray(v)) return [];
  const out: CustomFont[] = [];
  for (const f of v.slice(0, 8)) {
    if (!f || typeof f !== "object") continue;
    const { id, name, file, format } = f as Record<string, unknown>;
    if (typeof id !== "string" || !/^[a-z0-9]{8,32}$/.test(id)) continue;
    if (typeof format !== "string" || !(format in FONT_FORMATS)) continue;
    const ext = FONT_FORMATS[format as keyof typeof FONT_FORMATS];
    if (typeof file !== "string" || !new RegExp(`^\\d+/fonts/${id}\\.${ext}$`).test(file)) continue;
    if (out.some((x) => x.id === id)) continue;
    out.push({ id, name: typeof name === "string" ? name.trim().slice(0, 40) : "", file, format: format as CustomFont["format"] });
  }
  return out;
}

/** Stack and @font-face for a font choice: a built-in key, or "u:<id>" for an uploaded font. */
export function fontChoice(key: string, t: Theme, arabic: boolean): { stack: string; face: string } {
  if (key.startsWith("u:")) {
    const f = t.customFonts.find((x) => x.id === key.slice(2));
    if (f) return {
      stack: `"cf-${f.id}", ${arabic ? ARABIC_FALLBACK : LATIN_FALLBACK}`,
      face: `@font-face{font-family:"cf-${f.id}";src:url(/uploads/${f.file}) format("${f.format}");font-display:swap}`,
    };
  }
  const builtIn = arabic ? AR_FONTS[key] ?? AR_FONTS[DEFAULT_THEME.fontArBody] : FONTS[key] ?? FONTS[DEFAULT_THEME.fontBody];
  return { stack: builtIn.stack, face: builtIn.face ?? "" };
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const RADII = { sharp: "8px", soft: "16px", round: "26px" } as const;

export function sanitizeTheme(t: Partial<Theme>): Theme {
  const d = DEFAULT_THEME;
  const customFonts = cleanFonts(t.customFonts);
  const uploaded = (v: unknown) => typeof v === "string" && v.startsWith("u:") && customFonts.some((f) => `u:${f.id}` === v);
  const color = (v: unknown, fb: string) => (typeof v === "string" && HEX.test(v) ? v.toLowerCase() : fb);
  const font = (v: unknown, fb: string) => (typeof v === "string" && (v in FONTS || uploaded(v)) ? v : fb);
  const arFont = (v: unknown, fb: string) => (typeof v === "string" && (v in AR_FONTS || uploaded(v)) ? v : fb);
  const oneOf = <T,>(v: unknown, options: readonly T[], fb: T): T => (options.includes(v as T) ? (v as T) : fb);
  const path = (v: unknown) => (typeof v === "string" && /^[\w/-]+$/.test(v) ? v : null);
  const blocks = cleanBlocks(t.homeBlocks);
  const known = (x: unknown) => (HOME_SECTIONS as readonly string[]).includes(x as string) || (typeof x === "string" && x.startsWith("b_") && blocks.some((b) => `b_${b.id}` === x));
  const sections = Array.isArray(t.homeSections)
    ? [...new Set((t.homeSections as unknown[]).filter(known))] as string[]
    : [...d.homeSections] as string[];
  if (Array.isArray(t.homeSections) && t.sectionsV !== 2) {
    // a theme saved before the round-3 sections: slot each new one in next to its neighbour, once
    for (const k of NEW_SECTIONS_V2) {
      if (sections.includes(k)) continue;
      const order = HOME_SECTIONS as readonly string[];
      const before = order.slice(0, order.indexOf(k)).reverse().find((x) => sections.includes(x as any));
      sections.splice(before ? sections.indexOf(before as any) + 1 : 0, 0, k);
    }
  }
  return {
    primary: color(t.primary, d.primary),
    accent: color(t.accent, d.accent),
    bg: color(t.bg, d.bg),
    text: color(t.text, d.text),
    fontHeading: font(t.fontHeading, d.fontHeading),
    fontBody: font(t.fontBody, d.fontBody),
    fontArHeading: arFont(t.fontArHeading, d.fontArHeading),
    fontArBody: arFont(t.fontArBody, d.fontArBody),
    radius: t.radius && t.radius in RADII ? t.radius : d.radius,
    heroStyle: oneOf(t.heroStyle, HERO_IDS, d.heroStyle),
    logoPath: path(t.logoPath),
    headerStyle: oneOf(t.headerStyle, HEADER_STYLES, d.headerStyle),
    logoPlace: oneOf(t.logoPlace, ["center", "start"] as const, d.logoPlace),
    footerStyle: oneOf(t.footerStyle, FOOTER_STYLES, d.footerStyle),
    footerName: typeof t.footerName === "boolean" ? t.footerName : d.footerName,
    cardShape: oneOf(t.cardShape, ["portrait", "square", "tall"] as const, d.cardShape),
    gridCols: oneOf(t.gridCols, [3, 4] as const, d.gridCols),
    phoneCols: oneOf(t.phoneCols, [1, 2] as const, d.phoneCols),
    textSize: oneOf(t.textSize, ["s", "m", "l"] as const, d.textSize),
    motion: oneOf(t.motion, ["full", "calm", "off"] as const, d.motion),
    darkMode: oneOf(t.darkMode, ["off", "auto", "switch"] as const, d.darkMode),
    homeSections: sections as Theme["homeSections"],
    homeBlocks: blocks,
    buttonStyle: oneOf(t.buttonStyle, ["solid", "outline", "soft"] as const, d.buttonStyle),
    spacing: oneOf(t.spacing, ["compact", "normal", "airy"] as const, d.spacing),
    cardStyle: oneOf(t.cardStyle, ["plain", "framed", "shadow"] as const, d.cardStyle),
    imageHover: oneOf(t.imageHover, ["swap", "zoom", "none"] as const, d.imageHover),
    headingCase: oneOf(t.headingCase, ["normal", "upper"] as const, d.headingCase),
    socialStyle: oneOf(t.socialStyle, ["brand", "mono"] as const, d.socialStyle),
    iconStyle: oneOf(t.iconStyle, ["thin", "line", "bold", "classic"] as const, d.iconStyle),
    fx3d: Array.isArray(t.fx3d) ? FX3D.filter((x) => (t.fx3d as unknown[]).includes(x)) : d.fx3d,
    sectionStyles: cleanSectionStyles(t.sectionStyles),
    faviconPath: path(t.faviconPath),
    sharePath: path(t.sharePath),
    customFonts,
    sectionsV: 2,
  };
}

function cleanBlocks(v: unknown): HomeBlock[] {
  if (!Array.isArray(v)) return [];
  const out: HomeBlock[] = [];
  const txt = (x: unknown, max: number) => (typeof x === "string" ? x.replace(/\r/g, "").slice(0, max) : "");
  for (const b of v) {
    if (!b || typeof b !== "object" || !/^[a-z0-9]{3,12}$/.test(b.id) || !(BLOCK_KINDS as readonly string[]).includes(b.kind) || out.some((x) => x.id === b.id)) continue;
    out.push({ id: b.id, kind: b.kind, textAr: txt(b.textAr, 1200), textEn: txt(b.textEn, 1200), col: typeof b.col === "string" && /^[a-z0-9-]{0,80}$/.test(b.col) ? b.col : "" });
    if (out.length >= 12) break;
  }
  return out;
}

function cleanSectionStyles(v: unknown): Theme["sectionStyles"] {
  const out: Theme["sectionStyles"] = {};
  if (!v || typeof v !== "object") return out;
  for (const [k, raw] of Object.entries(v as Record<string, any>)) {
    if (!((HOME_SECTIONS as readonly string[]).includes(k) || /^b_[a-z0-9]{3,12}$/.test(k)) || !raw || typeof raw !== "object") continue;
    const bg = ["none", "color", "image", "video"].includes(raw.bg) ? raw.bg : "none";
    const media = typeof raw.media === "string" && /^\d+\/(media\/)?[\w-]+(\.(mp4|webm))?$/.test(raw.media) ? raw.media : null;
    out[k as HomeKey] = {
      bg: (bg === "image" || bg === "video") && !media ? "none" : bg,
      color: typeof raw.color === "string" && HEX.test(raw.color) ? raw.color.toLowerCase() : "#ffffff",
      media,
      pad: ["s", "m", "l"].includes(raw.pad) ? raw.pad : "m",
      align: raw.align === "center" ? "center" : "start",
    };
  }
  return out;
}

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrastRatio = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const mix = (a: string, b: string, w: number) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - w) + parseInt(b.slice(i, i + 2), 16) * w).toString(16).padStart(2, "0")).join("");

/** The accent as a surface (sale tags, the Sales banner): nudged darker or lighter only as much as needed for small text on it. */
export function accentSurface(accent: string): string {
  for (let w = 0; w <= 1; w += 0.04) {
    for (const toward of ["#000000", "#ffffff"]) {
      const c = w ? mix(accent, toward, w) : accent;
      if (contrastRatio(c, onColor(c)) >= 4.5) return c;
    }
  }
  return accent;
}
/** The accent as text on the page colour (sale prices, section names): nudged toward the text colour until readable. */
export function inkOn(accent: string, bg: string): string {
  const dark = luminance(bg) > 0.4 ? "#000000" : "#ffffff";
  for (let w = 0; w <= 1; w += 0.04) { const c = w ? mix(accent, dark, w) : accent; if (contrastRatio(c, bg) >= 4.5) return c; }
  return dark;
}

/** Cards, price tags and panels: white on light looks, a slightly lifted tone on dark looks (so light text stays readable). */
export function surfaceFor(bg: string): string {
  return luminance(bg) > 0.4 ? "#ffffff" : mix(bg, "#ffffff", 0.08);
}

/** Softer text (notes, counts, breadcrumbs): as light as it can be while staying readable on the page colour. */
export function mutedOn(text: string, bg: string): string {
  for (let w = 0.4; w >= 0; w -= 0.04) { const c = mix(text, bg, w); if (contrastRatio(c, bg) >= 4.6) return c; }
  return text;
}

/** Relative luminance → pick readable text on a colored surface. */
export function onColor(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return L > 0.4 ? "#141414" : "#ffffff";
}

/** Font files worth preloading for this page: the heading and body faces for the current language. */
export function fontPreloads(input: Theme, locale: "ar" | "en" = "en"): string[] {
  const t = sanitizeTheme(input);
  const ar = locale === "ar";
  const faces = [fontChoice(ar ? t.fontArHeading : t.fontHeading, t, ar).face, fontChoice(ar ? t.fontArBody : t.fontBody, t, ar).face];
  const urls = faces.flatMap((f) => [...f.matchAll(/url\((\/assets\/fonts\/[\w-]+\.woff)\)/g)].slice(0, 1).map((m) => m[1]));
  return [...new Set(urls)];
}

const TEXT_SIZES = { s: "93.75%", m: "100%", l: "106.25%" } as const;

/**
 * The look's evening version: a near-black page tinted with the look's own main colour, light text, and the
 * accent nudged until it reads. Null when dark mode is off or the look is already dark.
 */
export function darkPalette(t: Theme): Record<string, string> | null {
  if (t.darkMode === "off" || luminance(t.bg) <= 0.4) return null;
  const bg = mix("#0e0d10", t.primary, 0.1);
  const text = mix("#f4f2f6", t.primary, 0.05);
  const accent = accentSurface(t.accent);
  // buttons in the main colour: if it would melt into the dark page, lift it until it stands out
  let btn = t.primary;
  for (let w = 0; (contrastRatio(btn, bg) < 3 || contrastRatio(onColor(btn), btn) < 4.5 || (contrastRatio(btn, bg) < 4.5 && w > 0)) && w <= 1; w += 0.04) btn = mix(t.primary, "#ffffff", w);
  return {
    "c-btn": btn, "c-on-btn": onColor(btn),
    "c-bg": bg, "c-text": text, "c-surface-t": surfaceFor(bg), "c-muted-t": mutedOn(text, bg),
    "c-accent": accent, "c-on-accent": onColor(accent), "c-accent-ink": inkOn(t.accent, bg),
  };
}

function darkCss(t: Theme): string {
  const d = darkPalette(t);
  if (!d) return "";
  const vars = Object.entries(d).map(([k, v]) => `--${k}:${v}`).join(";");
  // the page script sets data-scheme before it paints; without scripts the device setting still applies
  return `html[data-scheme=dark]{color-scheme:dark;${vars}}@media (prefers-color-scheme: dark){html.no-js{color-scheme:dark;${vars}}}`;
}

export function themeCss(input: Theme, locale: "ar" | "en" = "en"): string {
  const t = sanitizeTheme(input);
  const head = fontChoice(t.fontHeading, t, false), body = fontChoice(t.fontBody, t, false);
  const arHead = fontChoice(t.fontArHeading, t, true), arBody = fontChoice(t.fontArBody, t, true);
  // Arabic pages still show Latin words (brand names, sizes) in the Latin heading font.
  const faces = new Set((locale === "ar" ? [arHead.face, arBody.face, head.face] : [head.face, body.face]).filter(Boolean));
  return (
    [...faces].join("") +
    `:root{--c-primary:${t.primary};--c-on-primary:${onColor(t.primary)};--c-accent:${accentSurface(t.accent)};--c-on-accent:${onColor(accentSurface(t.accent))};--c-accent-ink:${inkOn(t.accent, t.bg)};--c-muted-t:${mutedOn(t.text, t.bg)};--c-surface-t:${surfaceFor(t.bg)};` +
    `--c-bg:${t.bg};--c-text:${t.text};--radius:${RADII[t.radius]};` +
    `--f-head:${head.stack};--f-body:${body.stack};--f-ar:${arBody.stack};--f-ar-head:${arHead.stack}}` +
    (t.textSize === "m" ? "" : `html{font-size:${TEXT_SIZES[t.textSize]}}`) +
    darkCss(t)
  );
}
