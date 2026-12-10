// Original flat illustrations of garments for the demo store (no stock photos, no brands).
// Each returns an 800×1000 SVG.

export type Garment = "dress" | "coat" | "shirt" | "abaya" | "trousers" | "sweater" | "scarf" | "bag" | "tshirt" | "jacket";

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v + 255 * amt)));
  const r = c(n >> 16), g = c((n >> 8) & 255), b = c(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

const SHAPES: Record<Garment, (c: string, d: string, l: string) => string> = {
  dress: (c, d, l) => `
    <path d="M330 170 Q400 205 470 170 L505 205 Q490 300 470 360 L600 860 Q400 905 200 860 L330 360 Q310 300 295 205 Z" fill="${c}"/>
    <path d="M330 360 Q400 385 470 360" stroke="${d}" stroke-width="6" fill="none"/>
    <path d="M360 400 L300 850 M440 400 L500 850 M400 395 L400 880" stroke="${d}" stroke-width="3" opacity=".35" fill="none"/>
    <path d="M350 172 Q400 230 450 172" stroke="${l}" stroke-width="5" fill="none" opacity=".7"/>`,
  coat: (c, d, l) => `
    <path d="M300 160 L365 150 L400 230 L435 150 L500 160 L610 240 L640 620 L585 630 L560 360 L560 900 L240 900 L240 360 L215 630 L160 620 L190 240 Z" fill="${c}"/>
    <path d="M365 150 L330 330 L400 420 L470 330 L435 150" fill="${d}" opacity=".55"/>
    <path d="M400 420 L400 900" stroke="${d}" stroke-width="5"/>
    <circle cx="420" cy="500" r="11" fill="${d}"/><circle cx="420" cy="590" r="11" fill="${d}"/><circle cx="420" cy="680" r="11" fill="${d}"/>
    <path d="M270 620 L350 620 M450 620 L530 620" stroke="${d}" stroke-width="5"/>`,
  shirt: (c, d, l) => `
    <path d="M320 170 L370 160 L400 200 L430 160 L480 170 L600 240 L630 520 L570 530 L550 340 L550 820 L250 820 L250 340 L230 530 L170 520 L200 240 Z" fill="${c}"/>
    <path d="M370 160 L345 235 L400 215 L455 235 L430 160 L400 200 Z" fill="${l}"/>
    <path d="M400 210 L400 820" stroke="${d}" stroke-width="4"/>
    ${[290, 380, 470, 560, 650, 740].map((y) => `<circle cx="412" cy="${y}" r="7" fill="${d}"/>`).join("")}
    <rect x="300" y="330" width="70" height="80" rx="6" fill="none" stroke="${d}" stroke-width="4" opacity=".6"/>`,
  abaya: (c, d, l) => `
    <path d="M340 150 Q400 175 460 150 L520 190 L700 470 L640 520 L560 400 L640 920 L160 920 L240 400 L160 520 L100 470 L280 190 Z" fill="${c}"/>
    <path d="M400 175 L400 920" stroke="${d}" stroke-width="4" opacity=".6"/>
    <path d="M360 160 Q400 260 440 160" stroke="${l}" stroke-width="10" fill="none" opacity=".8"/>
    <path d="M560 400 L640 520 M240 400 L160 520" stroke="${l}" stroke-width="10" opacity=".8"/>
    <path d="M300 420 L230 900 M500 420 L570 900" stroke="${d}" stroke-width="3" opacity=".3"/>`,
  trousers: (c, d, l) => `
    <path d="M280 160 L520 160 L560 900 L430 900 L400 380 L370 900 L240 900 Z" fill="${c}"/>
    <rect x="280" y="160" width="240" height="40" fill="${d}" opacity=".6"/>
    <path d="M400 200 L400 380" stroke="${d}" stroke-width="4"/>
    <path d="M330 210 L300 880 M470 210 L500 880" stroke="${l}" stroke-width="3" opacity=".5"/>`,
  sweater: (c, d, l) => `
    <path d="M310 180 Q400 230 490 180 L610 250 L650 640 L585 655 L555 380 L560 800 L240 800 L245 380 L215 655 L150 640 L190 250 Z" fill="${c}"/>
    <path d="M340 190 Q400 250 460 190" stroke="${d}" stroke-width="16" fill="none"/>
    <rect x="240" y="760" width="320" height="40" fill="${d}" opacity=".5"/>
    <path d="M150 620 L215 635 M650 620 L585 635" stroke="${d}" stroke-width="18"/>
    ${[300, 340, 380, 420, 460, 500].map((x) => `<path d="M${x} 300 L${x} 760" stroke="${l}" stroke-width="3" opacity=".35"/>`).join("")}`,
  scarf: (c, d, l) => `
    <path d="M400 150 L400 205" stroke="#8a8580" stroke-width="6"/>
    <path d="M400 150 q-14 -40 14 -46" stroke="#8a8580" stroke-width="6" fill="none"/>
    <path d="M210 260 L400 205 L590 260" stroke="#8a8580" stroke-width="10" fill="none" stroke-linecap="round"/>
    <path d="M250 250 Q400 215 550 250 L560 300 Q540 560 575 840 L455 860 Q430 560 445 330 Q400 350 355 330 Q370 560 345 860 L225 840 Q260 560 240 300 Z" fill="${c}"/>
    <path d="M300 300 Q290 560 300 840 M500 300 Q510 560 500 840" stroke="${d}" stroke-width="3" opacity=".35" fill="none"/>
    <path d="M250 250 Q400 215 550 250 L555 280 Q400 250 245 280 Z" fill="${l}" opacity=".7"/>
    ${[0, 1, 2, 3, 4, 5, 6].map((i) => `<path d="M${232 + i * 16} 842 l-3 48 M${462 + i * 16} 860 l3 48" stroke="${d}" stroke-width="4" stroke-linecap="round"/>`).join("")}`,
  bag: (c, d, l) => `
    <path d="M320 380 Q320 220 400 220 Q480 220 480 380" stroke="${d}" stroke-width="22" fill="none"/>
    <path d="M220 370 L580 370 L620 820 Q400 860 180 820 Z" fill="${c}"/>
    <path d="M220 370 L580 370 L585 430 L215 430 Z" fill="${d}" opacity=".35"/>
    <rect x="370" y="440" width="60" height="40" rx="6" fill="${l}"/>`,
  tshirt: (c, d, l) => `
    <path d="M330 180 Q400 220 470 180 L610 240 L650 400 L570 420 L560 360 L560 800 L240 800 L240 360 L230 420 L150 400 L190 240 Z" fill="${c}"/>
    <path d="M345 185 Q400 240 455 185" stroke="${d}" stroke-width="10" fill="none"/>`,
  jacket: (c, d, l) => `
    <path d="M310 170 L370 160 L400 220 L430 160 L490 170 L600 240 L635 600 L575 610 L555 360 L560 760 L240 760 L245 360 L225 610 L165 600 L200 240 Z" fill="${c}"/>
    <path d="M370 160 L340 260 L400 300 L460 260 L430 160" fill="${l}" opacity=".9"/>
    <path d="M400 300 L400 760" stroke="${d}" stroke-width="6"/>
    <rect x="240" y="720" width="320" height="40" fill="${d}" opacity=".5"/>
    <path d="M270 450 L340 450 M460 450 L530 450" stroke="${d}" stroke-width="5"/>`,
};

export function garmentSvg(kind: Garment, color: string, backdrop: string, variant = 0): string {
  const dark = shade(color, -0.18);
  const light = shade(color, 0.22);
  const tilt = [-3, 2, 0, -1.5, 3][variant % 5];
  const shift = variant % 2 === 0 ? 0 : 18;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" width="800" height="1000">
  <defs>
    <radialGradient id="bg" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="${shade(backdrop, 0.08)}"/><stop offset="1" stop-color="${shade(backdrop, -0.06)}"/></radialGradient>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="${variant + 3}"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .22 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="18"/></filter>
  </defs>
  <rect width="800" height="1000" fill="url(#bg)"/>
  <ellipse cx="400" cy="935" rx="260" ry="26" fill="#000" opacity=".12" filter="url(#shadow)"/>
  <g transform="translate(${shift} 0) rotate(${tilt} 400 520)">
    <g>${SHAPES[kind](color, dark, light)}</g>
    <g filter="url(#grain)">${SHAPES[kind](color, dark, light)}</g>
  </g>
</svg>`;
}
