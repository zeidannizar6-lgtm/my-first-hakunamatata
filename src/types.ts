export type Locale = "ar" | "en";

export type Theme = {
  primary: string;
  accent: string;
  bg: string;
  text: string;
  fontHeading: string;
  fontBody: string;
  fontArHeading: string;
  fontArBody: string;
  radius: "sharp" | "soft" | "round";
  /** Home banner layout: one of HERO_LAYOUTS in render/hero-layouts.ts */
  heroStyle: string;
  logoPath: string | null;
  /** "float": lifts into a rounded floating bar on scroll. "solid": stays a full-width bar. The rest are the
   *  header library: glass (see-through), bold (brand colour), line (thin rule), pill (always floating),
   *  stack (logo above the menu on computers), minimal (menu button only). */
  headerStyle: HeaderStyle;
  logoPlace: "center" | "start";
  footerStyle: FooterStyle;
  /** The shop's name written large across the bottom of the footer. */
  footerName: boolean;
  /** Product photo shape in lists, cropped by the browser (uploads stay 4:5). */
  cardShape: "portrait" | "square" | "tall";
  gridCols: 3 | 4;
  phoneCols: 1 | 2;
  textSize: "s" | "m" | "l";
  motion: "full" | "calm" | "off";
  /** Dark mode: off; follow the shopper's phone/computer; or follow it and show a sun/moon switch. */
  darkMode: "off" | "auto" | "switch";
  /** Home page sections shown under the banner, in order. */
  /** Home page order: built-in sections and the owner's extra sections (`b_<id>`, see homeBlocks). */
  homeSections: HomeKey[];
  /** Extra sections the owner added or duplicated in the page builder. */
  homeBlocks: HomeBlock[];
  /** Buttons: filled, outlined, or a soft tint. */
  buttonStyle: "solid" | "outline" | "soft";
  /** Space between sections. */
  spacing: "compact" | "normal" | "airy";
  /** Product cards: just the photo, a thin frame, or a soft shadow. */
  cardStyle: "plain" | "framed" | "shadow";
  /** On hover (computer): show the piece's second photo, zoom in, or nothing. */
  imageHover: "swap" | "zoom" | "none";
  /** Headings as written, or in capitals (Latin letters only). */
  headingCase: "normal" | "upper";
  /** Background and spacing per home section. Missing = the look's default. */
  sectionStyles: Partial<Record<HomeKey, SectionStyle>>;
  faviconPath: string | null;
  sharePath: string | null;
  customFonts: CustomFont[];
  /** Icons in the shop: fine lines, the usual lines, bold lines, or the filled "Classic" (Material) set. */
  iconStyle: "thin" | "line" | "bold" | "classic";
  /** Ready-made 3D effects the owner switched on (none by default). */
  fx3d: Fx3d[];
  /** Social links: each app's own colours, or plain icons in the shop's colours. */
  socialStyle: "brand" | "mono";
  /** 2 = the home section list already knows the round-3 sections. */
  sectionsV?: number;
};

export const FX3D = ["tilt", "flip", "ring", "depth", "float"] as const;
export type Fx3d = (typeof FX3D)[number];
export const HEADER_STYLES = ["float", "solid", "glass", "bold", "line", "pill", "stack", "minimal"] as const;
export type HeaderStyle = (typeof HEADER_STYLES)[number];
/** dark/accent/boxed/center use a dark (or accent) background; light/minimal/line use the page colour. */
export const FOOTER_STYLES = ["dark", "light", "accent", "boxed", "center", "minimal", "line"] as const;
export type FooterStyle = (typeof FOOTER_STYLES)[number];
export const LIGHT_FOOTERS: readonly FooterStyle[] = ["light", "minimal", "line"];

export const HOME_SECTIONS = ["features", "intro", "coming", "categories", "collections", "rail", "best", "lookbook", "sale", "reviews", "service", "insta"] as const;
/** Sections added in round 3; older saved themes get them once (see sanitizeTheme, sectionsV). */
export const NEW_SECTIONS_V2 = ["coming", "collections", "best", "reviews"] as const;
export type HomeSection = (typeof HOME_SECTIONS)[number];
/** Section kinds the owner can add more of: delivery & payment promises, a welcome text, a countdown. */
export const BLOCK_KINDS = ["features", "intro", "coming"] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];
/** textAr/textEn: the promises ("title | short text" per line) or the welcome text. col: a collection's address for a countdown ("" = the next one). */
export type HomeBlock = { id: string; kind: BlockKind; textAr: string; textEn: string; col: string };
export type HomeKey = HomeSection | `b_${string}`;
/** A home section's own background: the page colour, a colour, a photo or a video (media = stored path). */
export type SectionStyle = { bg: "none" | "color" | "image" | "video"; color: string; media: string | null; pad: "s" | "m" | "l"; align: "start" | "center" };
/** A font file the owner uploaded. The page CSS only ever uses `cf-<id>` and the stored file path. */
export type CustomFont = { id: string; name: string; file: string; format: "woff2" | "woff" | "truetype" | "opentype" };

export type StoreSettings = {
  whatsapp: string;
  phone: string;
  instagram: string;
  /** Other social accounts: a username or a link (cleaned when shown). */
  facebook?: string; tiktok?: string; snapchat?: string;
  addressAr: string;
  addressEn: string;
  mapUrl: string;
  hoursAr: string;
  hoursEn: string;
  mapQuery: string;
  aiEnabled: boolean;
  /** Order alerts (all optional) */
  alertTelegramToken?: string;
  alertTelegramChat?: string;
  alertWhatsappPhone?: string;
  alertWhatsappKey?: string;
  alertWebhook?: string;
} & import("./stores/rules").ShopRules;

export type Store = {
  id: number;
  slug: string;
  name: string;
  /** "paused" = everything stops (shop, owner and staff panels, AI connection); only the operator can still open the panel. */
  status?: "live" | "paused";
  /** Billing: plan name and the last paid day (YYYY-MM-DD, null = no end). */
  plan?: string;
  paidUntil?: string | null;
  /** How many pages the owner may have (set by the operator). */
  pageLimit?: number;
  /** Set per request: the shop is closed, and its own team is looking at it. */
  closedPreview?: boolean;
  /** set while the panel previews an unsaved design */
  previewToken?: string;
  defaultLocale: Locale;
  theme: Theme;
  settings: StoreSettings;
};

export type User = {
  id: number;
  storeId: number | null;
  email: string;
  role: "owner" | "operator";
  /** "staff" logins can only manage products; "full" is the store owner. */
  access?: "full" | "staff";
  /** Extra things a staff login may do, set by the owner: "orders", "sell". */
  perms?: string[];
};

export const DEFAULT_THEME: Theme = {
  primary: "#231b2e",
  accent: "#8e3b5c",
  bg: "#f1eef3",
  text: "#231b2e",
  fontHeading: "anton",
  fontBody: "dmsans",
  fontArHeading: "elmessiri",
  fontArBody: "plexar",
  radius: "round",
  heroStyle: "editorial",
  logoPath: null,
  headerStyle: "float",
  logoPlace: "center",
  footerStyle: "dark",
  footerName: true,
  cardShape: "portrait",
  gridCols: 4,
  phoneCols: 2,
  textSize: "m",
  motion: "full",
  darkMode: "off",
  homeSections: [...HOME_SECTIONS],
  homeBlocks: [],
  buttonStyle: "solid",
  spacing: "normal",
  cardStyle: "plain",
  imageHover: "swap",
  headingCase: "normal",
  socialStyle: "brand",
  iconStyle: "line",
  fx3d: [],
  sectionStyles: {},
  faviconPath: null,
  sharePath: null,
  customFonts: [],
};

export const DEFAULT_SETTINGS: StoreSettings = {
  whatsapp: "",
  phone: "",
  instagram: "",
  addressAr: "",
  addressEn: "",
  mapUrl: "",
  hoursAr: "",
  hoursEn: "",
  mapQuery: "",
  aiEnabled: false,
};
