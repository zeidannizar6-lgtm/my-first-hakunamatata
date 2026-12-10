import { raw, type SafeHtml } from "./html";
import { brandIcon } from "./brand-icons";
import { MATERIAL_PATHS } from "./icon-paths";

// Each icon carries its line drawing and, where there is one, the "Classic" (Material) shape; the shop's
// Design → Icons choice decides which shows and how thick the lines are (see .icons-* in app.css).
let current = "";
const svg = (body: string, size = 22) => {
  const md = MATERIAL_PATHS[current];
  return raw(`<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${md ? `<g class="i-ln">${body}</g><path class="i-md" d="${md}" fill="currentColor" stroke="none"/>` : body}</svg>`);
};

const lineIcons: Record<string, (size?: number) => SafeHtml> = {
  bag: (s) => svg(`<path d="M5 8h14l-1.2 12.1a1 1 0 0 1-1 .9H7.2a1 1 0 0 1-1-.9L5 8Z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>`, s),
  refresh: (s) => svg(`<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/>`, s),
  menu: (s) => svg(`<path d="M4 7h16M4 12h16M4 17h10"/>`, s),
  close: (s) => svg(`<path d="M6 6l12 12M18 6 6 18"/>`, s),
  chat: (s) => svg(`<path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12Z"/><path d="M9 11h.01M12 11h.01M15 11h.01"/>`, s),
  camera: (s) => svg(`<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17 7h.01"/>`, s),
  pin: (s) => svg(`<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>`, s),
  clock: (s) => svg(`<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>`, s),
  phone: (s) => svg(`<path d="M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/>`, s),
  mobile: (s) => svg(`<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>`, s),
  plus: (s) => svg(`<path d="M12 5v14M5 12h14"/>`, s),
  minus: (s) => svg(`<path d="M5 12h14"/>`, s),
  filter: (s) => svg(`<path d="M4 6h16M7 12h10M10 18h4"/>`, s),
  globe: (s) => svg(`<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.7 5.4 3.7 8.5s-1.2 5.9-3.7 8.5c-2.5-2.6-3.7-5.4-3.7-8.5S9.5 6.1 12 3.5Z"/>`, s),
  check: (s) => svg(`<path d="M5 12.5 10 17l9-10"/>`, s),
  stack: (s) => svg(`<path d="M12 4 3.5 8.5 12 13l8.5-4.5z"/><path d="m3.5 12.5 8.5 4.5 8.5-4.5M3.5 16.5 12 21l8.5-4.5"/>`, s),
  truck: (s) => svg(`<path d="M3 6.5h11v9H3zM14 9.5h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/>`, s),
  search: (s) => svg(`<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>`, s),
  arrow: (s) => svg(`<path d="M5 12h14M13 6l6 6-6 6"/>`, s),
  chart: (s) => svg(`<path d="M5 20v-8M12 20V5M19 20v-5"/>`, s),
  chevron: (s) => svg(`<path d="m7 10 5 5 5-5"/>`, s),
  up: (s) => svg(`<path d="M12 19V5M6 11l6-6 6 6"/>`, s),
  pause: (s) => svg(`<path d="M9 6v12M15 6v12"/>`, s),
  play: (s) => svg(`<path d="M8 5.5v13l10-6.5-10-6.5Z"/>`, s),
  home: (s) => svg(`<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>`, s),
  box: (s) => svg(`<path d="M4 7.5 12 4l8 3.5v9L12 20l-8-3.5z"/><path d="M4 7.5 12 11l8-3.5M12 11v9"/>`, s),
  tag: (s) => svg(`<path d="M3.5 12.5V4h8.5l8.5 8.5-8 8z"/><circle cx="8" cy="8.5" r="1.4"/>`, s),
  doc: (s) => svg(`<path d="M6 3.5h8l4 4V20.5H6z"/><path d="M14 3.5v4h4M9 12h6M9 16h6"/>`, s),
  palette: (s) => svg(`<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.3-1-1.6-1-2.6 0-.9.7-1.6 1.7-1.6H17a3.5 3.5 0 0 0 3.5-3.5c0-4.3-3.8-7.6-8.5-7.6Z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7.5" r="1"/><circle cx="14.5" cy="7.5" r="1"/>`, s),
  users: (s) => svg(`<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>`, s),
  gear: (s) => svg(`<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>`, s),
  spark: (s) => svg(`<path d="M12 3.5 13.8 10 20.5 12 13.8 14 12 20.5 10.2 14 3.5 12 10.2 10z"/>`, s),
  mail: (s) => svg(`<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="m4 7 8 6 8-6"/>`, s),
  eye: (s) => svg(`<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>`, s),
  logout: (s) => svg(`<path d="M14 4.5H5.5v15H14M10 12h10.5M17 8.5l3.5 3.5-3.5 3.5"/>`, s),
  upload: (s) => svg(`<path d="M12 16V4.5M7.5 9 12 4.5 16.5 9M4.5 15.5v4h15v-4"/>`, s),
  edit: (s) => svg(`<path d="M4.5 19.5h4l10-10-4-4-10 10z"/><path d="m13 7 4 4"/>`, s),
  star: (s) => svg(`<path d="m12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>`, s),
  grid: (s) => svg(`<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>`, s),
  sun: (s) => svg(`<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>`, s),
  moon: (s) => svg(`<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/>`, s),
  gift: (s) => svg(`<rect x="3.5" y="8" width="17" height="4" rx="1"/><path d="M5 12v7.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V12M12 8v12.5M12 8c-1.5-3.5-6-4-6-1.2C6 8 8.5 8 12 8Zm0 0c1.5-3.5 6-4 6-1.2C18 8 15.5 8 12 8Z"/>`, s),
  /** the real WhatsApp and Instagram marks, for links to the shop's own accounts */
  whatsapp: (s) => brandIcon("whatsapp", s ?? 22),
  instagram: (s) => brandIcon("instagram", s ?? 22),
  facebook: (s) => brandIcon("facebook", s ?? 22),
  tiktok: (s) => brandIcon("tiktok", s ?? 22),
  snapchat: (s) => brandIcon("snapchat", s ?? 22),
  trash: (s) => svg(`<path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13"/>`, s),
};

/** Every icon by name; sets which icon is drawing so svg() can add its Classic shape. */
export const icons: Record<string, (size?: number) => SafeHtml> = Object.fromEntries(
  Object.entries(lineIcons).map(([k, f]) => [k, (size?: number) => { current = k; try { return f(size); } finally { current = ""; } }]),
);
