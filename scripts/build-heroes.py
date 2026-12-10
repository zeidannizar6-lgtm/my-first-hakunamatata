#!/usr/bin/env python3
"""Home-page banner layouts: one place for every layout's name, thumbnail, extra parts and CSS.

Writes public/heroes/<id>.css (loaded only when that layout is chosen) and src/render/hero-layouts.ts.
In the CSS below, "&" stands for the layout's body class (.hero-<id>).
Run: python3 scripts/build-heroes.py
"""
import json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# ---------- shared pieces ----------
INSET = "margin: .6rem clamp(.6rem, 2vw, 1.25rem) 0;"
WRAP = "max-width: var(--maxw); margin-inline: auto; padding-inline: var(--gutter);"
# text sitting on a photo or a dark surface
ON_PHOTO = """
& .hero-copy, & .hero-name, & .hero-title, & .hero-copy .lede { color: #fff; }
& .hero-logo img { filter: brightness(0) invert(1); }
body& .hero .hero-actions .btn { background: #fff; color: #111; border-color: #fff; }
body& .hero .hero-actions .btn.btn-ghost { background: transparent; color: #fff; border-color: rgb(255 255 255 / .7); }
body& .hero .hero-actions .btn-ghost.btn-sweep::before { background: #fff; }
body& .hero .hero-actions .btn-ghost.btn-sweep:hover { color: #111; }
"""
def on_primary(scope):
    return f"""
& {scope} {{ background: var(--c-primary); color: var(--c-on-primary); }}
& {scope} :is(.hero-name, .hero-title, .lede) {{ color: var(--c-on-primary); }}
body.primary-dark& {scope} .hero-logo img {{ filter: brightness(0) invert(1); }}
body.primary-dark& .hero {scope} .hero-actions .btn {{ background: #fff; color: #111; border-color: #fff; }}
body.primary-dark& .hero {scope} .hero-actions .btn.btn-ghost {{ background: transparent; color: #fff; border-color: rgb(255 255 255 / .6); }}
body.primary-light& .hero {scope} .hero-actions .btn {{ background: var(--c-text); color: var(--c-bg); border-color: var(--c-text); }}
body.primary-light& .hero {scope} .hero-actions .btn.btn-ghost {{ background: transparent; color: var(--c-text); border-color: currentColor; }}
"""
# turn off the reveal wipe where the photo has its own shape or shadow (the wipe leaves a clip-path behind)
NO_WIPE = "html.js body& .hero-media { animation: hl-fade 1.2s var(--ease-out) both; clip-path: none; }"
SCRIM_BOTTOM = "& .hero-media::after { content: \"\"; position: absolute; inset: 0; background: linear-gradient(to top, rgb(0 0 0 / .72), rgb(0 0 0 / .08) 60%, transparent); pointer-events: none; }"
CENTER_COPY = "& .hero-copy { text-align: center; } & .hero-copy .lede { margin-inline: auto; } & .hero-actions { justify-content: center; } & .hero-logo img { margin-inline: auto; }"
NAME_SM = "& .hero-name { font-size: clamp(2.6rem, 9vw, 6rem); } :lang(ar)& .hero-name { font-size: clamp(2.4rem, 8vw, 5rem); }"
DESK = "@media (min-width: 900px)"

L = []
def layout(id, en, ar, thumb, css, uses=()):
    L.append(dict(id=id, en=en, ar=ar, thumb=thumb, css=css, uses=list(uses)))

# The three original layouts live in app.css.
layout("editorial", "Editorial", "تحريري", '<rect x="6" y="5" width="26" height="30" rx="4"/><rect class="ln" x="24" y="24" width="30" height="5" rx="2"/>', None)
layout("full", "Full photo", "صورة كاملة", '<rect x="4" y="4" width="52" height="32" rx="5"/><rect class="ln" x="10" y="25" width="24" height="5" rx="2"/>', None)
layout("split", "Side by side", "جنباً إلى جنب", '<rect x="32" y="6" width="24" height="28" rx="4"/><rect class="ln" x="6" y="14" width="20" height="5" rx="2"/><rect class="ln" x="6" y="22" width="14" height="4" rx="2"/>', None)

# ---------- photo-led ----------
layout("cinema", "Cinema", "سينما", '<rect x="3" y="6" width="54" height="20" rx="3"/><rect class="ln" x="18" y="29" width="24" height="4" rx="2"/><rect class="ln" x="23" y="35" width="14" height="2" rx="1"/>', f"""
& .hero-grid {{ display: grid; gap: 1.6rem; padding-bottom: 2.5rem; }}
& .hero-media {{ {INSET} aspect-ratio: 4/5; border-radius: var(--r-xl); }}
& .hero-copy {{ padding-inline: var(--gutter); }}
{CENTER_COPY}
& .hero-name {{ letter-spacing: .02em; }}
{DESK} {{
  & .hero-media {{ aspect-ratio: 21/9; max-height: 72svh; margin-inline: clamp(.6rem, 2vw, 1.25rem); }}
  & .hero-media img {{ object-position: 50% 15%; }}
  & .hero-copy {{ max-width: 980px; margin-inline: auto; }}
  & .hero-name {{ font-size: clamp(4rem, 9vw, 9rem); margin-bottom: .2em; }}
}}
""")

layout("stage", "Centre stage", "منتصف المسرح", '<rect x="3" y="3" width="54" height="34" rx="4"/><rect class="ln" x="17" y="15" width="26" height="5" rx="2"/><rect class="ln" x="22" y="23" width="16" height="3" rx="1.5"/>', f"""
& .hero-grid {{ position: relative; {INSET} min-height: min(88svh, 820px); display: grid; place-items: center; border-radius: var(--r-xl); overflow: hidden; }}
& .hero-media {{ position: absolute; inset: 0; }}
& .hero-media::after {{ content: ""; position: absolute; inset: 0; background: radial-gradient(ellipse at center, rgb(0 0 0 / .55), rgb(0 0 0 / .2) 70%); }}
& .hero-copy {{ position: relative; padding: 3rem var(--gutter); max-width: 900px; }}
{CENTER_COPY}
{ON_PHOTO}
""")

layout("skyline", "Skyline", "الأفق", '<rect x="3" y="3" width="54" height="34" rx="4"/><rect class="ln" x="8" y="8" width="24" height="5" rx="2"/><rect class="ln" x="8" y="16" width="14" height="3" rx="1.5"/>', f"""
& .hero-grid {{ position: relative; {INSET} min-height: min(90svh, 860px); display: grid; align-items: start; border-radius: var(--r-xl); overflow: hidden; }}
& .hero-media {{ position: absolute; inset: 0; }}
& .hero-media::after {{ content: ""; position: absolute; inset: 0; background: linear-gradient(to bottom, rgb(0 0 0 / .7), rgb(0 0 0 / .05) 55%, transparent); }}
& .hero-copy {{ position: relative; padding: clamp(1.6rem, 5vw, 4rem) var(--gutter); max-width: 760px; }}
& .hero-name {{ font-size: clamp(3rem, 11vw, 8rem); }}
{ON_PHOTO}
""")

layout("frame", "Picture frame", "إطار الصورة", '<rect x="8" y="3" width="44" height="26" rx="2"/><rect class="ac" x="14" y="24" width="32" height="13" rx="2"/><rect class="ln" x="18" y="28" width="20" height="3" rx="1.5"/>', f"""
& .hero {{ padding: .6rem clamp(.6rem, 2vw, 1.25rem) 0; }}
& .hero-grid {{ display: grid; padding: clamp(.7rem, 2.2vw, 1.6rem); background: var(--c-soft); border-radius: var(--r-xl); }}
& .hero-media {{ aspect-ratio: 4/5; border-radius: calc(var(--r-xl) * .7); }}
& .hero-copy {{ position: relative; background: var(--c-bg); margin: -4.5rem 1rem 0; padding: 1.6rem 1.4rem; border-radius: var(--r-xl); box-shadow: 0 30px 60px -30px rgb(0 0 0 / .35); }}
{NAME_SM}
{DESK} {{
  & .hero-grid {{ max-width: var(--maxw); margin-inline: auto; grid-template-columns: 1fr; }}
  & .hero-media {{ aspect-ratio: 16/8; max-height: 78svh; }}
  & .hero-copy {{ width: min(560px, 50%); margin: -9rem 0 0 auto; margin-inline: auto 3rem; padding: 2.4rem; }}
}}
""")

layout("glass", "Frosted glass", "زجاج مصنفر", '<rect x="3" y="3" width="54" height="34" rx="4"/><rect class="ac" x="30" y="18" width="23" height="15" rx="3"/><rect class="ln" x="33" y="22" width="14" height="3" rx="1.5"/>', f"""
& .hero-grid {{ position: relative; {INSET} min-height: min(88svh, 820px); display: grid; align-items: end; border-radius: var(--r-xl); overflow: hidden; }}
& .hero-media {{ position: absolute; inset: 0; }}
& .hero-copy {{ position: relative; margin: 1rem; padding: 1.6rem; border-radius: var(--r-xl); background: rgb(255 255 255 / .16); backdrop-filter: blur(18px) saturate(1.3); -webkit-backdrop-filter: blur(18px) saturate(1.3); border: 1px solid rgb(255 255 255 / .28); box-shadow: 0 20px 50px -20px rgb(0 0 0 / .45); }}
{NAME_SM}
{ON_PHOTO}
& .hero-copy {{ text-shadow: 0 1px 12px rgb(0 0 0 / .25); }}
{DESK} {{
  & .hero-grid {{ justify-items: end; }}
  & .hero-copy {{ width: min(520px, 46%); margin: 2.5rem; padding: 2.4rem; }}
}}
""")

layout("ribbon", "Ribbon", "شريط", '<rect x="3" y="3" width="54" height="24" rx="4"/><rect class="ac" x="3" y="28" width="54" height="9" rx="2"/><rect class="ln" x="7" y="31" width="20" height="3" rx="1.5"/>', f"""
& .hero-grid {{ {INSET} border-radius: var(--r-xl); overflow: hidden; }}
& .hero-media {{ aspect-ratio: 1/1; }}
& .hero-copy {{ padding: 1.6rem var(--gutter) 1.8rem; }}
& .hero-name {{ font-size: clamp(2.4rem, 9vw, 4.6rem); margin-bottom: .15em; }}
& .hero-title {{ font-size: clamp(1.2rem, 3.5vw, 1.7rem); }}
& .hero-copy .lede {{ margin-bottom: 1.2rem; }}
{on_primary(".hero-copy")}
{DESK} {{
  & .hero-media {{ aspect-ratio: 21/9; max-height: 70svh; }}
  & .hero-copy {{ display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 2.5rem; padding: 1.8rem 2.6rem; }}
  & .hero-copy .lede {{ margin: 0; }}
  & .hero-title {{ margin: 0; display: none; }}
  & .hero-name {{ margin: 0; font-size: clamp(2.4rem, 4vw, 3.6rem); }}
  & .hero-logo img {{ width: 220px; }}
}}
""")

layout("duotone", "Duotone", "لونان", '<rect class="ac" x="3" y="3" width="54" height="34" rx="4"/><rect class="ln" x="8" y="26" width="26" height="5" rx="2"/>', f"""
& .hero-grid {{ position: relative; {INSET} min-height: min(86svh, 800px); display: grid; align-items: end; border-radius: var(--r-xl); overflow: hidden; background: var(--c-primary); }}
& .hero-media {{ position: absolute; inset: 0; background: var(--c-primary); }}
& .hero-media img, & .hero-media video {{ filter: grayscale(1) contrast(1.15); mix-blend-mode: luminosity; opacity: .92; }}
& .hero-media::after {{ content: ""; position: absolute; inset: 0; background: linear-gradient(135deg, var(--c-accent), transparent 70%); mix-blend-mode: soft-light; opacity: .9; }}
& .hero-copy {{ position: relative; padding: 2rem var(--gutter) 2.6rem; }}
{CENTER_COPY}
{ON_PHOTO}
{DESK} {{ & .hero-copy {{ padding-bottom: 4rem; }} }}
""")

layout("noir", "Noir", "أبيض وأسود", '<rect x="3" y="3" width="54" height="34" rx="4" style="fill:#555"/><rect class="ln" x="6" y="17" width="48" height="7" rx="2" style="fill:none;stroke:#fff;stroke-width:1"/>', f"""
& .hero-grid {{ position: relative; {INSET} min-height: min(90svh, 860px); display: grid; align-items: center; border-radius: var(--r-xl); overflow: hidden; background: #111; }}
& .hero-media {{ position: absolute; inset: 0; }}
& .hero-media img, & .hero-media video {{ filter: grayscale(1) contrast(1.2) brightness(.82); transition: filter 1.2s var(--ease-out); }}
& .hero-grid:hover .hero-media img {{ filter: grayscale(0) brightness(.85); }}
& .hero-copy {{ position: relative; padding: 2rem var(--gutter); width: 100%; }}
& .hero-name {{ font-size: clamp(4rem, 19vw, 15rem); color: transparent !important; -webkit-text-stroke: 1.5px #fff; line-height: .85; text-align: center; }}
:lang(ar)& .hero-name {{ -webkit-text-stroke: 0; color: rgb(255 255 255 / .92) !important; }}
& .hero-title, & .hero-copy .lede {{ text-align: center; margin-inline: auto; }}
& .hero-actions {{ justify-content: center; }}
{ON_PHOTO}
""")

layout("outline", "Outline type", "حروف مفرغة", '<rect x="3" y="11" width="54" height="26" rx="4"/><rect x="3" y="3" width="54" height="10" rx="2" style="fill:none;stroke:#333;stroke-width:1"/>', f"""
& .hero-grid {{ display: grid; {INSET} }}
& .hero-copy {{ display: contents; }}
& .hero-name {{ order: -1; font-size: clamp(3.6rem, 17vw, 14rem); line-height: .85; margin: .2em 0 -.32em; color: transparent; -webkit-text-stroke: 1.6px var(--c-text); text-align: center; position: relative; z-index: 2; pointer-events: none; }}
:lang(ar)& .hero-name {{ -webkit-text-stroke: 0; color: var(--c-text); opacity: .9; margin-bottom: -.2em; }}
& .hero-logo {{ margin-bottom: .4em; }}
& .hero-logo img {{ margin-inline: auto; }}
& .hero-media {{ aspect-ratio: 4/5; border-radius: var(--r-xl); }}
& .hero-title {{ margin-top: 1.6rem; padding-inline: var(--gutter); text-align: center; }}
& .hero-copy .lede {{ padding-inline: var(--gutter); text-align: center; margin-inline: auto; }}
& .hero-actions {{ justify-content: center; padding-bottom: 2.4rem; }}
{DESK} {{ & .hero-media {{ aspect-ratio: 16/7; max-height: 72svh; }} }}
""")

layout("behind", "Name behind", "الاسم خلف الصورة", '<rect class="ln" x="3" y="14" width="54" height="10" rx="2" style="opacity:.25"/><rect x="21" y="4" width="18" height="32" rx="3"/>', f"""
& .hero-grid {{ position: relative; display: grid; justify-items: center; padding: 1.4rem var(--gutter) 2.4rem; overflow: hidden; }}
& .hero-copy {{ display: contents; }}
& .hero-name {{ position: absolute; top: 18%; inset-inline: 0; text-align: center; font-size: clamp(5rem, 26vw, 22rem); line-height: .8; color: var(--c-soft); margin: 0; z-index: 0; white-space: nowrap; }}
:lang(ar)& .hero-name {{ font-size: clamp(4rem, 20vw, 16rem); }}
& .hero-logo {{ opacity: .14; }}
& .hero-logo img {{ width: min(1100px, 96vw); margin-inline: auto; }}
& .hero-media {{ position: relative; z-index: 1; width: min(72vw, 440px); aspect-ratio: 3/4; border-radius: 999px 999px var(--r-xl) var(--r-xl); box-shadow: 0 40px 80px -40px rgb(0 0 0 / .5); }}
{NO_WIPE}
& .hero-title {{ position: relative; z-index: 1; margin-top: 1.8rem; text-align: center; }}
& .hero-copy .lede {{ position: relative; z-index: 1; text-align: center; }}
& .hero-actions {{ position: relative; z-index: 1; justify-content: center; }}
""")

layout("poster", "Poster", "ملصق", '<rect class="ac" x="3" y="3" width="54" height="34" rx="3"/><rect x="21" y="6" width="18" height="22" rx="1" style="fill:#fff"/><rect class="ln" x="17" y="30" width="26" height="4" rx="1"/>', f"""
& .hero {{ padding: .6rem clamp(.6rem, 2vw, 1.25rem) 0; }}
& .hero-grid {{ display: grid; justify-items: center; gap: 1.4rem; padding: 1.4rem 1.2rem 2.4rem; border-radius: var(--r-xl); background: var(--c-accent); color: var(--c-on-accent); }}
& .hero-media {{ width: min(78vw, 460px); aspect-ratio: 3/4; border: 10px solid #fff; box-shadow: 0 30px 60px -28px rgb(0 0 0 / .5); }}
{NO_WIPE}
& .hero-copy {{ text-align: center; }}
& .hero-copy :is(.hero-name, .hero-title, .lede) {{ color: var(--c-on-accent); }}
& .hero-copy .lede {{ margin-inline: auto; }}
& .hero-name {{ font-size: clamp(3rem, 12vw, 7rem); text-transform: uppercase; letter-spacing: .04em; }}
:lang(ar)& .hero-name {{ text-transform: none; letter-spacing: 0; }}
& .hero-actions {{ justify-content: center; }}
& .hero-logo img {{ margin-inline: auto; }}
body.accent-dark& .hero-logo img {{ filter: brightness(0) invert(1); }}
body.accent-dark& .hero .hero-actions .btn {{ background: #fff; color: #111; border-color: #fff; }}
body.accent-dark& .hero .hero-actions .btn.btn-ghost {{ background: transparent; color: #fff; border-color: rgb(255 255 255 / .7); }}
{DESK} {{
  & .hero-grid {{ max-width: var(--maxw); margin-inline: auto; grid-template-columns: auto minmax(0, 560px); justify-content: center; align-items: center; gap: 4.5rem; padding: 3rem; }}
  & .hero-media {{ width: min(32vw, 440px); rotate: -2deg; }}
  & .hero-copy {{ text-align: start; }}
  & .hero-copy .lede {{ margin-inline: 0; }}
  & .hero-actions {{ justify-content: flex-start; }}
  & .hero-logo img {{ margin-inline: 0; }}
}}
""")

layout("cover", "Magazine cover", "غلاف مجلة", '<rect x="3" y="3" width="54" height="34" rx="3"/><rect class="ln" x="8" y="6" width="44" height="7" rx="1" style="fill:#fff"/><rect class="ln" x="8" y="30" width="16" height="3" rx="1.5" style="fill:#fff"/>', f"""
& .hero-grid {{ position: relative; {INSET} min-height: min(92svh, 900px); display: grid; border-radius: var(--r-xl); overflow: hidden; }}
& .hero-media {{ position: absolute; inset: 0; }}
& .hero-media::after {{ content: ""; position: absolute; inset: 0; background: linear-gradient(to bottom, rgb(0 0 0 / .45), transparent 30%, transparent 55%, rgb(0 0 0 / .7)); }}
& .hero-copy {{ position: relative; display: flex; flex-direction: column; padding: 1.2rem var(--gutter) 2rem; }}
& .hero-name {{ font-size: clamp(4rem, 21vw, 16rem); line-height: .82; text-align: center; letter-spacing: -.03em; margin: 0 0 auto; }}
& .hero-logo img {{ margin-inline: auto; width: min(80vw, 760px); }}
& .hero-title {{ margin-top: auto; max-width: 18ch; }}
& .hero-copy .lede {{ max-width: 34ch; }}
{ON_PHOTO}
""")

layout("vertical", "Vertical name", "اسم عمودي", '<rect x="12" y="3" width="45" height="34" rx="3"/><rect class="ln" x="4" y="5" width="5" height="30" rx="2"/>', f"""
& .hero-grid {{ position: relative; {INSET} min-height: min(88svh, 840px); display: grid; align-items: end; border-radius: var(--r-xl); overflow: hidden; }}
& .hero-media {{ position: absolute; inset: 0; }}
{SCRIM_BOTTOM}
& .hero-copy {{ position: relative; padding: 2rem var(--gutter) 2.4rem; padding-inline-start: calc(var(--gutter) + clamp(3.4rem, 10vw, 8rem)); }}
& .hero-name {{ position: absolute; inset-inline-start: var(--gutter); top: 2rem; margin: 0; writing-mode: vertical-rl; rotate: 180deg; font-size: clamp(3rem, 9vw, 7.5rem); line-height: .9; }}
[dir=rtl] & .hero-name {{ rotate: 0deg; }}
& .hero-logo {{ writing-mode: horizontal-tb; rotate: 0deg !important; position: static; margin-bottom: .4em; }}
& .hero-logo img {{ width: min(260px, 60vw); }}
{ON_PHOTO}
""")

# ---------- shaped photo ----------
layout("arch", "Arch", "قوس", '<path d="M14 37V16a10 10 0 0 1 20 0v21z"/><rect class="ln" x="38" y="15" width="18" height="4" rx="2"/><rect class="ln" x="38" y="22" width="12" height="3" rx="1.5"/>', f"""
& .hero-grid {{ display: grid; justify-items: center; gap: 1.6rem; padding: 1.4rem var(--gutter) 2.6rem; }}
& .hero-media {{ width: min(80vw, 460px); aspect-ratio: 3/4.2; border-radius: 999px 999px var(--r-xl) var(--r-xl); }}
{NO_WIPE}
& .hero-copy {{ text-align: center; }}
& .hero-copy .lede {{ margin-inline: auto; }}
& .hero-actions {{ justify-content: center; }}
& .hero-logo img {{ margin-inline: auto; }}
{NAME_SM}
{DESK} {{
  & .hero-grid {{ {WRAP} grid-template-columns: auto 1fr; align-items: center; gap: 5rem; justify-items: start; padding-top: 2rem; }}
  & .hero-media {{ width: min(34vw, 480px); }}
  & .hero-copy {{ text-align: start; }}
  & .hero-copy .lede {{ margin-inline: 0; }}
  & .hero-actions {{ justify-content: flex-start; }}
  & .hero-logo img {{ margin-inline: 0; }}
}}
""")

layout("circle", "Circle", "دائرة", '<circle cx="20" cy="20" r="14"/><rect class="ln" x="38" y="15" width="18" height="4" rx="2"/><rect class="ln" x="38" y="22" width="12" height="3" rx="1.5"/>', f"""
& .hero-grid {{ position: relative; display: grid; justify-items: center; gap: 1.6rem; padding: 1.6rem var(--gutter) 2.6rem; }}
& .hero-media {{ width: min(82vw, 520px); aspect-ratio: 1; border-radius: 50%; }}
{NO_WIPE}
& .hero-ring {{ display: grid; position: absolute; top: calc(1.6rem + min(82vw, 520px) - 96px); inset-inline-end: calc(50% - min(82vw, 520px) / 2 - 6px); background: var(--c-accent); color: var(--c-on-accent); box-shadow: 0 16px 30px -12px rgb(0 0 0 / .45); }}
& .hero-copy {{ text-align: center; }}
& .hero-copy .lede {{ margin-inline: auto; }}
& .hero-actions {{ justify-content: center; }}
& .hero-logo img {{ margin-inline: auto; }}
{NAME_SM}
{DESK} {{
  & .hero-grid {{ {WRAP} grid-template-columns: 1fr auto; align-items: center; gap: 4rem; justify-items: start; padding-top: 2rem; }}
  & .hero-media {{ grid-column: 2; grid-row: 1; width: min(40vw, 580px); }}
  & .hero-copy {{ grid-column: 1; grid-row: 1; text-align: start; }}
  & .hero-copy .lede {{ margin-inline: 0; }}
  & .hero-actions {{ justify-content: flex-start; }}
  & .hero-logo img {{ margin-inline: 0; }}
  & .hero-ring {{ top: auto; bottom: 3rem; inset-inline-end: calc(var(--gutter) + min(40vw, 580px) - 110px); }}
}}
""", uses=["ring"])

layout("oval", "Oval", "بيضاوي", '<ellipse cx="30" cy="20" rx="12" ry="17"/><rect class="ln" x="8" y="18" width="44" height="5" rx="2"/>', f"""
& .hero-grid {{ position: relative; display: grid; justify-items: center; padding: 1.4rem var(--gutter) 2.6rem; }}
& .hero-media {{ width: min(70vw, 420px); aspect-ratio: 3/4.3; border-radius: 50%; }}
{NO_WIPE}
& .hero-copy {{ display: contents; }}
& .hero-name {{ grid-row: 1; align-self: center; position: relative; z-index: 2; margin: 0; text-align: center; mix-blend-mode: difference; color: #fff; font-size: clamp(3.6rem, 16vw, 11rem); pointer-events: none; }}
& .hero-media {{ grid-row: 1; grid-column: 1; }}
& .hero-name {{ grid-column: 1; }}
& .hero-logo {{ mix-blend-mode: normal; }}
& .hero-logo img {{ filter: brightness(0) invert(1) drop-shadow(0 4px 20px rgb(0 0 0 / .4)); width: min(520px, 80vw); }}
& .hero-title {{ margin-top: 1.6rem; text-align: center; }}
& .hero-copy .lede {{ text-align: center; margin-inline: auto; }}
& .hero-actions {{ justify-content: center; }}
""")

layout("tilt", "Tilted card", "بطاقة مائلة", '<rect class="ac" x="10" y="8" width="22" height="28" rx="3"/><rect x="8" y="5" width="22" height="28" rx="3" transform="rotate(-6 19 19)"/><rect class="ln" x="38" y="16" width="18" height="4" rx="2"/>', f"""
& .hero-grid {{ position: relative; display: grid; justify-items: center; gap: 2rem; padding: 2.2rem var(--gutter) 2.6rem; }}
& .hero-grid::before {{ content: ""; position: absolute; top: 2.6rem; width: min(70vw, 420px); aspect-ratio: 4/5; background: var(--c-accent); border-radius: var(--r-xl); rotate: 4deg; }}
& .hero-media {{ position: relative; width: min(70vw, 420px); aspect-ratio: 4/5; border-radius: var(--r-xl); rotate: -3deg; box-shadow: 0 40px 70px -35px rgb(0 0 0 / .55); }}
{NO_WIPE}
& .hero-copy {{ text-align: center; }}
& .hero-copy .lede {{ margin-inline: auto; }}
& .hero-actions {{ justify-content: center; }}
& .hero-logo img {{ margin-inline: auto; }}
{NAME_SM}
{DESK} {{
  & .hero-grid {{ {WRAP} grid-template-columns: 1fr 1fr; align-items: center; justify-items: center; gap: 4rem; padding-top: 3rem; padding-bottom: 3rem; }}
  & .hero-grid::before {{ top: auto; width: min(30vw, 440px); inset-inline-start: calc(25% - min(15vw, 220px)); }}
  & .hero-media {{ width: min(30vw, 440px); }}
  & .hero-copy {{ text-align: start; justify-self: start; }}
  & .hero-copy .lede {{ margin-inline: 0; }}
  & .hero-actions {{ justify-content: flex-start; }}
  & .hero-logo img {{ margin-inline: 0; }}
}}
""")

layout("polaroid", "Polaroids", "صور فورية", '<rect x="7" y="6" width="20" height="24" rx="1" style="fill:#fff;stroke:#bbb" transform="rotate(-8 17 18)"/><rect x="16" y="8" width="20" height="24" rx="1" style="fill:#fff;stroke:#999" transform="rotate(5 26 20)"/><rect x="18" y="10" width="16" height="16"/><rect class="ln" x="42" y="16" width="14" height="4" rx="2"/>', f"""
& .hero-grid {{ position: relative; display: grid; justify-items: center; gap: 2rem; padding: 2rem var(--gutter) 2.6rem; overflow: hidden; }}
& .hero-tiles {{ display: block; position: absolute; top: 2.4rem; width: min(64vw, 380px); background: #fff; padding: 12px 12px 56px; box-shadow: 0 20px 40px -24px rgb(0 0 0 / .45); rotate: -8deg; translate: -14% 0; }}
& .hero-tiles img {{ border-radius: 0; aspect-ratio: 1; display: none; }}
& .hero-tiles img:first-child {{ display: block; }}
& .hero-media {{ position: relative; width: min(64vw, 380px); aspect-ratio: 1/1.18; background: #fff; padding: 12px 12px 64px; box-shadow: 0 30px 60px -28px rgb(0 0 0 / .5); rotate: 4deg; translate: 8% 0; }}
& .hero-media .slide {{ inset: 12px 12px 64px !important; width: calc(100% - 24px) !important; height: calc(100% - 76px) !important; }}
& .hero-media .slide.is-on {{ position: absolute; }}
& .hero-media .slide-bars {{ display: none; }}
{NO_WIPE}
& .hero-copy {{ text-align: center; }}
& .hero-copy .lede {{ margin-inline: auto; }}
& .hero-actions {{ justify-content: center; }}
& .hero-logo img {{ margin-inline: auto; }}
{NAME_SM}
{DESK} {{
  & .hero-grid {{ {WRAP} grid-template-columns: 1fr 1fr; align-items: center; padding-top: 3rem; padding-bottom: 3.4rem; }}
  & .hero-tiles {{ top: 3.4rem; inset-inline-start: auto; inset-inline-end: calc(var(--gutter) + 22%); translate: 0 0; width: min(24vw, 340px); }}
  & .hero-media {{ grid-column: 2; grid-row: 1; width: min(26vw, 380px); translate: 0 0; justify-self: end; margin-inline-end: 4%; }}
  & .hero-copy {{ grid-column: 1; grid-row: 1; text-align: start; justify-self: start; }}
  & .hero-copy .lede {{ margin-inline: 0; }}
  & .hero-actions {{ justify-content: flex-start; }}
  & .hero-logo img {{ margin-inline: 0; }}
}}
""", uses=["tiles"])

layout("fan", "Fanned cards", "بطاقات مروحية", '<rect x="12" y="8" width="14" height="22" rx="2" transform="rotate(-14 19 19)"/><rect x="34" y="8" width="14" height="22" rx="2" transform="rotate(14 41 19)"/><rect class="ac" x="23" y="5" width="14" height="24" rx="2"/><rect class="ln" x="20" y="33" width="20" height="3" rx="1.5"/>', f"""
& .hero-grid {{ display: grid; justify-items: center; padding: 2.4rem var(--gutter) 2.6rem; overflow: hidden; }}
& .hero-media, & .hero-tiles {{ grid-row: 1; grid-column: 1; }}
& .hero-tiles {{ display: grid; grid-template-columns: 1fr 1fr; width: min(92vw, 720px); justify-items: center; align-self: center; }}
& .hero-tiles img {{ width: min(38vw, 260px); aspect-ratio: 3/4; box-shadow: 0 24px 50px -26px rgb(0 0 0 / .5); }}
& .hero-tiles img:nth-child(1) {{ rotate: -12deg; translate: 18% 6%; }}
& .hero-tiles img:nth-child(2) {{ rotate: 12deg; translate: -18% 6%; }}
& .hero-tiles img:nth-child(n+3) {{ display: none; }}
& .hero-media {{ position: relative; z-index: 2; width: min(46vw, 330px); aspect-ratio: 3/4; border-radius: var(--r-xl); box-shadow: 0 40px 70px -30px rgb(0 0 0 / .6); }}
{NO_WIPE}
& .hero-copy {{ text-align: center; margin-top: 2.2rem; }}
& .hero-copy .lede {{ margin-inline: auto; }}
& .hero-actions {{ justify-content: center; }}
& .hero-logo img {{ margin-inline: auto; }}
{NAME_SM}
""", uses=["tiles"])

# ---------- several photos ----------
layout("collage", "Collage", "كولاج", '<rect x="3" y="3" width="30" height="34" rx="3"/><rect x="35" y="3" width="22" height="16" rx="3"/><rect class="ac" x="35" y="21" width="22" height="16" rx="3"/>', f"""
& .hero-grid {{ display: grid; grid-template-columns: 1fr 1fr; gap: .6rem; {INSET} }}
& .hero-media {{ grid-column: 1 / -1; aspect-ratio: 4/3.6; border-radius: var(--r-xl); }}
& .hero-tiles {{ display: contents; }}
& .hero-tiles img {{ aspect-ratio: 1; }}
& .hero-tiles img:nth-child(n+3) {{ display: none; }}
& .hero-copy {{ grid-column: 1 / -1; padding: 1.4rem .4rem 2.4rem; }}
{NAME_SM}
{DESK} {{
  & .hero-grid {{ {WRAP} margin-top: 1.25rem; grid-template-columns: 1.3fr .8fr .8fr; grid-template-rows: auto auto; gap: .9rem; }}
  & .hero-media {{ grid-column: 1; grid-row: 1 / 3; aspect-ratio: auto; height: min(84svh, 780px); }}
  & .hero-tiles img {{ aspect-ratio: auto; height: 100%; min-height: 0; }}
  & .hero-tiles img:nth-child(1) {{ grid-column: 2; grid-row: 1; }}
  & .hero-tiles img:nth-child(2) {{ grid-column: 3; grid-row: 1; }}
  & .hero-copy {{ grid-column: 2 / 4; grid-row: 2; align-self: end; padding: 1.6rem .2rem 1rem; }}
}}
""", uses=["tiles"])

layout("mosaic", "Mosaic", "فسيفساء", '<rect x="3" y="3" width="26" height="16" rx="2"/><rect x="31" y="3" width="26" height="16" rx="2"/><rect x="3" y="21" width="26" height="16" rx="2"/><rect x="31" y="21" width="26" height="16" rx="2"/><rect class="ac" x="20" y="14" width="20" height="12" rx="2"/>', f"""
& .hero-grid {{ position: relative; display: grid; grid-template-columns: 1fr 1fr; gap: .5rem; {INSET} }}
& .hero-media {{ aspect-ratio: 3/4; border-radius: var(--r-xl); }}
& .hero-media .slide-bars {{ display: none; }}
& .hero-tiles {{ display: contents; }}
& .hero-tiles img {{ aspect-ratio: 3/4; }}
& .hero-tiles img:nth-child(n+4) {{ display: none; }}
& .hero-copy {{ position: absolute; inset: 50% 1.2rem auto; translate: 0 -50%; background: var(--c-bg); padding: 1.4rem; border-radius: var(--r-xl); text-align: center; box-shadow: 0 30px 70px -30px rgb(0 0 0 / .5); }}
& .hero-copy .lede {{ margin-inline: auto; margin-bottom: 1.1rem; font-size: .98rem; }}
& .hero-actions {{ justify-content: center; }}
& .hero-logo img {{ margin-inline: auto; width: min(240px, 60vw); }}
& .hero-name {{ font-size: clamp(2.2rem, 8vw, 4.6rem); }}
& .hero-title {{ font-size: clamp(1.2rem, 3vw, 1.8rem); }}
{DESK} {{
  & .hero-grid {{ grid-template-columns: repeat(4, 1fr); {WRAP} margin-top: 1.25rem; gap: .8rem; }}
  & .hero-media, & .hero-tiles img {{ aspect-ratio: 3/4.4; }}
  & .hero-copy {{ inset: 50% auto auto 50%; translate: -50% -50%; width: min(520px, 44%); padding: 2.4rem; }}
  [dir=rtl] & .hero-copy {{ translate: -50% -50%; }}
}}
""", uses=["tiles"])

layout("triptych", "Triptych", "ثلاثية", '<rect x="3" y="3" width="17" height="26" rx="2"/><rect class="ac" x="22" y="3" width="16" height="26" rx="2"/><rect x="40" y="3" width="17" height="26" rx="2"/><rect class="ln" x="20" y="32" width="20" height="3" rx="1.5"/>', f"""
& .hero-grid {{ display: grid; grid-template-columns: repeat(3, 1fr); gap: .45rem; {INSET} }}
& .hero-tiles {{ display: contents; }}
& .hero-tiles img {{ aspect-ratio: 1/2; }}
& .hero-tiles img:nth-child(1) {{ order: -1; }}
& .hero-tiles img:nth-child(n+3) {{ display: none; }}
& .hero-media {{ aspect-ratio: 1/2; border-radius: var(--r-xl); }}
& .hero-media .slide-bars {{ display: none; }}
& .hero-copy {{ grid-column: 1 / -1; padding: 1.6rem var(--gutter) 2.4rem; }}
{CENTER_COPY}
{NAME_SM}
{DESK} {{
  & .hero-grid {{ {WRAP} margin-top: 1.25rem; gap: .9rem; }}
  & .hero-media, & .hero-tiles img {{ aspect-ratio: auto; height: min(74svh, 700px); }}
}}
""", uses=["tiles"])

layout("diptych", "Diptych", "ثنائية", '<rect x="3" y="3" width="26" height="34" rx="3"/><rect x="31" y="3" width="26" height="34" rx="3"/><rect class="ln" x="18" y="17" width="24" height="5" rx="2" style="fill:#fff"/>', f"""
& .hero-grid {{ position: relative; display: grid; grid-template-columns: 1fr 1fr; gap: .45rem; {INSET} }}
& .hero-media {{ aspect-ratio: 3/4.6; border-radius: var(--r-xl); }}
& .hero-media .slide-bars {{ display: none; }}
& .hero-tiles {{ display: contents; }}
& .hero-tiles img {{ aspect-ratio: 3/4.6; }}
& .hero-tiles img:nth-child(n+2) {{ display: none; }}
& .hero-copy {{ grid-column: 1 / -1; padding: 1.4rem var(--gutter) 2.4rem; }}
& .hero-media, & .hero-tiles img {{ aspect-ratio: 3/5; }}
{CENTER_COPY}
& .hero-name {{ font-size: clamp(2.6rem, 11vw, 9rem); }}
{DESK} {{
  & .hero-media, & .hero-tiles img {{ aspect-ratio: auto; height: min(86svh, 820px); }}
  & .hero-grid::after {{ content: ""; position: absolute; inset: 0; border-radius: var(--r-xl); background: linear-gradient(to top, rgb(0 0 0 / .6), transparent 55%); pointer-events: none; }}
  & .hero-copy {{ position: absolute; inset: auto 0 0; z-index: 2; padding: 1.6rem var(--gutter) 3rem; }}
  {ON_PHOTO.replace(chr(10), " ")}
}}
""", uses=["tiles"])

layout("strip", "Photo strip", "شريط صور", '<rect class="ln" x="16" y="4" width="28" height="5" rx="2"/><rect x="3" y="14" width="12" height="20" rx="2"/><rect x="17" y="14" width="12" height="20" rx="2"/><rect class="ac" x="31" y="14" width="12" height="20" rx="2"/><rect x="45" y="14" width="12" height="20" rx="2"/>', f"""
& .hero-grid {{ display: flex; flex-direction: column; padding-top: 1.6rem; }}
& .hero-copy {{ order: -1; padding: 0 var(--gutter) 1.6rem; }}
{CENTER_COPY}
{NAME_SM}
& .hero-media {{ display: none; }}
& .hero-tiles {{ display: grid; grid-auto-flow: column; grid-auto-columns: 62%; gap: .6rem; overflow-x: auto; scroll-snap-type: x mandatory; padding: 0 var(--gutter) .4rem; scrollbar-width: none; }}
& .hero-tiles::-webkit-scrollbar {{ display: none; }}
& .hero-tiles img {{ aspect-ratio: 3/4; scroll-snap-align: center; }}
& .hero-tiles img.lead {{ display: block; }}
{DESK} {{
  & .hero-tiles {{ grid-auto-flow: row; grid-template-columns: repeat(4, 1fr); overflow: visible; {WRAP} gap: .9rem; }}
  & .hero-tiles img {{ aspect-ratio: 3/4.2; }}
  & .hero-tiles img:nth-child(even) {{ translate: 0 2.4rem; }}
  & .hero-grid {{ padding-bottom: 3rem; }}
}}
""", uses=["tiles", "lead"])

layout("rail", "Gallery rail", "معرض متحرك", '<rect class="ac" x="3" y="4" width="16" height="32" rx="3"/><rect x="21" y="4" width="16" height="32" rx="3"/><rect x="39" y="4" width="16" height="32" rx="3"/>', f"""
& .hero-grid {{ display: grid; grid-auto-flow: column; grid-auto-columns: 78%; gap: .6rem; overflow-x: auto; scroll-snap-type: x mandatory; padding: .6rem clamp(.6rem, 2vw, 1.25rem) .4rem; scrollbar-width: none; }}
& .hero-grid::-webkit-scrollbar {{ display: none; }}
& .hero-copy {{ order: -1; scroll-snap-align: start; border-radius: var(--r-xl); padding: 1.8rem 1.4rem; display: flex; flex-direction: column; justify-content: flex-end; aspect-ratio: 3/4; }}
{on_primary(".hero-copy")}
& .hero-name {{ font-size: clamp(2.4rem, 10vw, 5rem); }}
& .hero-media {{ aspect-ratio: 3/4; border-radius: var(--r-xl); scroll-snap-align: start; }}
& .hero-tiles {{ display: contents; }}
& .hero-tiles img {{ aspect-ratio: 3/4; scroll-snap-align: start; }}
{DESK} {{
  & .hero-grid {{ grid-auto-columns: calc((100% - 2.4rem) / 3.4); gap: .8rem; }}
  & .hero-copy, & .hero-media, & .hero-tiles img {{ aspect-ratio: 3/4.2; }}
}}
""", uses=["tiles"])

layout("lookbook", "Lookbook page", "صفحة لوك بوك", '<rect x="3" y="3" width="36" height="34" rx="3"/><rect x="41" y="3" width="16" height="16" rx="3"/><rect x="41" y="21" width="16" height="16" rx="3"/><rect class="ln" x="7" y="28" width="18" height="4" rx="2" style="fill:#fff"/>', f"""
& .hero-grid {{ display: grid; grid-template-columns: 1fr 1fr; gap: .5rem; {INSET} position: relative; }}
& .hero-media {{ grid-column: 1 / -1; grid-row: 1; aspect-ratio: 4/5; border-radius: var(--r-xl); }}
{SCRIM_BOTTOM}
& .hero-tiles {{ display: contents; }}
& .hero-tiles img {{ aspect-ratio: 4/3; }}
& .hero-tiles img:nth-child(n+3) {{ display: none; }}
& .hero-copy {{ grid-column: 1 / -1; grid-row: 1; align-self: end; position: relative; z-index: 2; padding: 1.6rem 1.3rem; }}
{ON_PHOTO}
{NAME_SM}
{DESK} {{
  & .hero-grid {{ {WRAP} margin-top: 1.25rem; grid-template-columns: 2.2fr 1fr; grid-template-rows: 1fr 1fr; gap: .9rem; }}
  & .hero-media {{ grid-column: 1; grid-row: 1 / 3; aspect-ratio: auto; height: min(84svh, 800px); }}
  & .hero-tiles img {{ aspect-ratio: auto; height: 100%; }}
  & .hero-copy {{ grid-column: 1; grid-row: 2; padding: 2.6rem; }}
}}
""", uses=["tiles"])

layout("trio", "Three cards", "ثلاث بطاقات", '<rect class="ln" x="16" y="3" width="28" height="4" rx="2"/><rect x="6" y="14" width="14" height="20" rx="2"/><rect class="ac" x="22" y="10" width="16" height="27" rx="2"/><rect x="40" y="14" width="14" height="20" rx="2"/>', f"""
& .hero-grid {{ display: grid; grid-template-columns: 1fr 1.25fr 1fr; align-items: center; gap: .5rem; padding: 1.6rem clamp(.6rem, 2vw, 1.25rem) 2.4rem; }}
& .hero-copy {{ grid-column: 1 / -1; order: -1; padding: 0 var(--gutter) 1.6rem; }}
{CENTER_COPY}
{NAME_SM}
& .hero-tiles {{ display: contents; }}
& .hero-tiles img {{ aspect-ratio: 3/4.4; }}
& .hero-tiles img:nth-child(1) {{ order: 0; }}
& .hero-media {{ order: 1; aspect-ratio: 3/4.8; border-radius: var(--r-xl); box-shadow: 0 30px 60px -30px rgb(0 0 0 / .45); }}
& .hero-media .slide-bars {{ display: none; }}
& .hero-tiles img:nth-child(2) {{ order: 2; }}
& .hero-tiles img:nth-child(n+3) {{ display: none; }}
{DESK} {{ & .hero-grid {{ {WRAP} grid-template-columns: 1fr 1.3fr 1fr; gap: 1.4rem; }} & .hero-tiles img {{ aspect-ratio: 3/4; }} }}
""", uses=["tiles"])

layout("thirds", "Thirds", "أثلاث", '<rect x="3" y="5" width="16" height="30" rx="2"/><rect class="ln" x="23" y="15" width="14" height="4" rx="2"/><rect class="ln" x="23" y="22" width="10" height="3" rx="1.5"/><rect x="41" y="5" width="16" height="30" rx="2"/>', f"""
& .hero-grid {{ display: grid; grid-template-columns: 1fr 1fr; gap: .5rem; {INSET} }}
& .hero-tiles {{ display: contents; }}
& .hero-tiles img {{ aspect-ratio: 3/4; }}
& .hero-tiles img:nth-child(n+2) {{ display: none; }}
& .hero-media {{ aspect-ratio: 3/4; border-radius: var(--r-xl); }}
& .hero-media .slide-bars {{ display: none; }}
& .hero-copy {{ grid-column: 1 / -1; padding: 1.6rem .6rem 2.4rem; }}
{CENTER_COPY}
{NAME_SM}
{DESK} {{
  & .hero-grid {{ {WRAP} margin-top: 1.25rem; grid-template-columns: 1fr 1.1fr 1fr; align-items: center; gap: 2.5rem; }}
  & .hero-tiles img {{ grid-column: 1; grid-row: 1; aspect-ratio: 3/4.4; translate: 0 -1.5rem; }}
  & .hero-media {{ grid-column: 3; grid-row: 1; aspect-ratio: 3/4.4; translate: 0 1.5rem; }}
  & .hero-copy {{ grid-column: 2; grid-row: 1; padding: 0; }}
}}
""", uses=["tiles"])

layout("layers", "Layers", "طبقات", '<rect x="16" y="3" width="38" height="28" rx="3"/><rect class="ac" x="5" y="20" width="18" height="17" rx="3"/><rect class="ln" x="27" y="34" width="20" height="3" rx="1.5"/>', f"""
& .hero-grid {{ position: relative; display: grid; padding: .6rem clamp(.6rem, 2vw, 1.25rem) 2.4rem; }}
& .hero-media {{ aspect-ratio: 4/4.4; border-radius: var(--r-xl); margin-inline-start: 14%; }}
& .hero-tiles {{ display: block; position: absolute; top: 46%; inset-inline-start: clamp(.6rem, 2vw, 1.25rem); width: 42%; z-index: 2; }}
& .hero-tiles img {{ aspect-ratio: 3/4; border: 6px solid var(--c-bg); box-shadow: 0 30px 60px -24px rgb(0 0 0 / .5); animation: hl-float 8s ease-in-out infinite; }}
& .hero-tiles img:nth-child(n+2) {{ display: none; }}
& .hero-copy {{ padding: 1.6rem .4rem 0 calc(42% + 1rem); padding-inline: 0; margin-inline-start: 46%; }}
& .hero-name {{ font-size: clamp(2.2rem, 9vw, 5.2rem); }}
& .hero-title {{ font-size: clamp(1.15rem, 3.4vw, 2rem); }}
{DESK} {{
  & .hero-grid {{ {WRAP} grid-template-columns: 1fr 1.25fr; gap: 4rem; align-items: center; padding-top: 1.25rem; }}
  & .hero-media {{ grid-column: 2; grid-row: 1; aspect-ratio: 4/4.6; margin: 0; max-height: 84svh; }}
  & .hero-tiles {{ top: auto; bottom: 1.6rem; inset-inline-start: calc(var(--gutter) + 33%); width: min(17vw, 260px); }}
  & .hero-copy {{ grid-column: 1; grid-row: 1; padding: 0 0 8rem; margin: 0; }}
}}
""", uses=["tiles"])

layout("boutique", "Twin arches", "قوسان", '<path d="M5 37V17a8 8 0 0 1 16 0v20z"/><path d="M39 37V17a8 8 0 0 1 16 0v20z"/><rect class="ln" x="23" y="18" width="14" height="4" rx="2"/>', f"""
& .hero-grid {{ display: grid; grid-template-columns: 1fr 1fr; gap: .7rem; padding: 1.4rem var(--gutter) 2.4rem; }}
& .hero-media, & .hero-tiles img {{ aspect-ratio: 3/4.6; border-radius: 999px 999px var(--r-lg) var(--r-lg); }}
& .hero-media .slide-bars {{ display: none; }}
{NO_WIPE}
& .hero-tiles {{ display: contents; }}
& .hero-tiles img:nth-child(n+2) {{ display: none; }}
& .hero-copy {{ grid-column: 1 / -1; padding-top: 1.4rem; }}
{CENTER_COPY}
{NAME_SM}
{DESK} {{
  & .hero-grid {{ {WRAP} grid-template-columns: 1fr 1.2fr 1fr; align-items: center; gap: 3rem; padding-top: 2rem; }}
  & .hero-media {{ grid-column: 1; grid-row: 1; }}
  & .hero-tiles img {{ grid-column: 3; grid-row: 1; }}
  & .hero-copy {{ grid-column: 2; grid-row: 1; padding: 0; }}
}}
""", uses=["tiles"])

layout("haze", "Soft focus", "ضباب ناعم", '<rect x="3" y="3" width="54" height="34" rx="4" style="opacity:.5"/><rect class="ac" x="22" y="7" width="16" height="22" rx="3"/><rect class="ln" x="20" y="32" width="20" height="3" rx="1.5"/>', f"""
& .hero-grid {{ position: relative; display: grid; justify-items: center; gap: 1.6rem; {INSET} padding: 2rem var(--gutter) 2.4rem; border-radius: var(--r-xl); overflow: hidden; isolation: isolate; }}
& .hero-tiles {{ display: block; position: absolute; inset: 0; z-index: -1; }}
& .hero-tiles img {{ border-radius: 0; height: 100%; filter: blur(28px) saturate(1.3) brightness(.7); scale: 1.2; }}
& .hero-tiles img:nth-child(n+2) {{ display: none; }}
& .hero-media {{ width: min(70vw, 420px); aspect-ratio: 4/5; border-radius: var(--r-xl); box-shadow: 0 40px 80px -30px rgb(0 0 0 / .6); }}
{NO_WIPE}
& .hero-copy {{ text-align: center; }}
& .hero-copy .lede {{ margin-inline: auto; }}
& .hero-actions {{ justify-content: center; }}
& .hero-logo img {{ margin-inline: auto; }}
{NAME_SM}
{ON_PHOTO}
{DESK} {{
  & .hero-grid {{ grid-template-columns: 1fr 1fr; align-items: center; justify-items: center; padding: 3rem 4rem; max-width: var(--maxw); margin-inline: auto; }}
  & .hero-media {{ width: min(30vw, 440px); }}
  & .hero-copy {{ text-align: start; justify-self: start; }}
  & .hero-copy .lede {{ margin-inline: 0; }}
  & .hero-actions {{ justify-content: flex-start; }}
  & .hero-logo img {{ margin-inline: 0; }}
}}
""", uses=["tiles"])

# ---------- colour & shape ----------
layout("block", "Colour block", "كتلة لون", '<rect class="ac" x="3" y="3" width="27" height="34" rx="3"/><rect x="30" y="3" width="27" height="34" rx="3"/><rect class="ln" x="7" y="16" width="18" height="5" rx="2" style="fill:#fff"/>', f"""
& .hero-grid {{ display: grid; {INSET} border-radius: var(--r-xl); overflow: hidden; }}
& .hero-copy {{ order: -1; padding: 2rem 1.4rem 4.5rem; }}
{on_primary(".hero-copy")}
& .hero-name {{ font-size: clamp(3rem, 14vw, 9rem); }}
& .hero-media {{ aspect-ratio: 4/4.2; margin: -2.6rem 1rem 1rem; border-radius: var(--r-xl); }}
& .hero-grid {{ background: var(--c-primary); }}
{DESK} {{
  & .hero-grid {{ grid-template-columns: 1fr 1fr; min-height: min(84svh, 800px); }}
  & .hero-copy {{ display: flex; flex-direction: column; justify-content: center; padding: clamp(2.5rem, 5vw, 5rem); }}
  & .hero-media {{ margin: 0; aspect-ratio: auto; border-radius: 0; }}
}}
""")

layout("slant", "Diagonal", "قطري", '<path d="M3 3h54v22L3 37z"/><rect class="ln" x="28" y="30" width="24" height="4" rx="2"/>', f"""
& .hero-grid {{ display: grid; {INSET} }}
& .hero-media {{ aspect-ratio: 4/4.4; clip-path: polygon(0 0, 100% 0, 100% 84%, 0 100%); border-radius: var(--r-xl) var(--r-xl) 0 0; }}
html.js body& .hero-media {{ animation: hl-fade 1.2s var(--ease-out) both; }}
& .hero-copy {{ padding: 1rem var(--gutter) 2.4rem; }}
{NAME_SM}
{DESK} {{
  & .hero-grid {{ grid-template-columns: 1.2fr 1fr; min-height: min(84svh, 800px); margin-inline: 0; margin-top: .6rem; }}
  & .hero-media {{ aspect-ratio: auto; clip-path: polygon(0 0, 100% 0, 82% 100%, 0 100%); border-radius: 0; }}
  [dir=rtl] & .hero-media {{ clip-path: polygon(0 0, 100% 0, 100% 100%, 18% 100%); }}
  & .hero-copy {{ align-self: center; padding: 3rem var(--gutter) 3rem 1rem; }}
}}
""")

layout("shadowbox", "Shadow box", "صندوق الظل", '<rect class="ac" x="12" y="9" width="24" height="28" rx="2"/><rect x="8" y="4" width="24" height="28" rx="2"/><rect class="ln" x="40" y="15" width="16" height="4" rx="2"/>', f"""
& .hero-grid {{ display: grid; gap: 2.4rem; padding: 1.4rem calc(var(--gutter) + 1rem) 2.6rem var(--gutter); }}
& .hero-media {{ aspect-ratio: 4/5; box-shadow: 18px 18px 0 var(--c-accent); }}
[dir=rtl] & .hero-media {{ box-shadow: -18px 18px 0 var(--c-accent); }}
{NO_WIPE}
{NAME_SM}
{DESK} {{
  & .hero-grid {{ {WRAP} grid-template-columns: 1fr 1fr; align-items: center; gap: 5rem; padding-top: 2.2rem; padding-bottom: 3.4rem; }}
  & .hero-media {{ max-height: 80svh; box-shadow: 28px 28px 0 var(--c-accent); }}
  [dir=rtl] & .hero-media {{ box-shadow: -28px 28px 0 var(--c-accent); }}
}}
""")

layout("window", "Window", "نافذة", '<rect class="ac" x="3" y="3" width="54" height="34" rx="3"/><rect class="ln" x="18" y="6" width="24" height="4" rx="2" style="fill:#fff"/><rect x="16" y="13" width="28" height="18" rx="9" style="fill:#fff"/>', f"""
& .hero {{ padding: .6rem clamp(.6rem, 2vw, 1.25rem) 0; }}
& .hero-grid {{ display: grid; justify-items: center; padding: 2rem 1.2rem 2.4rem; border-radius: var(--r-xl); }}
{on_primary(".hero-grid")}
& .hero-copy {{ display: contents; }}
& .hero-name {{ order: -2; text-align: center; font-size: clamp(2.8rem, 12vw, 8rem); margin-bottom: .2em; }}
& .hero-logo img {{ margin-inline: auto; }}
& .hero-title {{ order: -1; text-align: center; font-size: clamp(1.1rem, 3vw, 1.6rem); margin-bottom: 1.4rem; }}
& .hero-media {{ width: 100%; max-width: 900px; aspect-ratio: 4/3.4; border-radius: 999px; }}
{NO_WIPE}
& .hero-copy .lede {{ text-align: center; margin: 1.4rem auto 1.2rem; }}
& .hero-actions {{ justify-content: center; }}
{DESK} {{ & .hero-grid {{ max-width: var(--maxw); margin-inline: auto; padding: 3rem; }} & .hero-media {{ aspect-ratio: 21/8; }} }}
""")

layout("blob", "Soft shape", "شكل ناعم", '<path d="M14 6c8-5 20-2 22 8s-2 20-12 21S4 30 5 21s1-12 9-15z"/><rect class="ln" x="40" y="16" width="16" height="4" rx="2"/>', f"""
& .hero-grid {{ display: grid; justify-items: center; gap: 1.6rem; {INSET} padding: 2rem var(--gutter) 2.6rem; border-radius: var(--r-xl); background: color-mix(in srgb, var(--c-accent) 14%, var(--c-bg)); }}
& .hero-media {{ width: min(80vw, 480px); aspect-ratio: 1; border-radius: 42% 58% 63% 37% / 41% 44% 56% 59%; animation: hl-blob 14s ease-in-out infinite; }}
html.js body& .hero-media {{ animation: hl-blob 14s ease-in-out infinite, hl-fade 1.2s var(--ease-out) both; clip-path: none; }}
& .hero-copy {{ text-align: center; }}
& .hero-copy .lede {{ margin-inline: auto; }}
& .hero-actions {{ justify-content: center; }}
& .hero-logo img {{ margin-inline: auto; }}
{NAME_SM}
{DESK} {{
  & .hero-grid {{ grid-template-columns: 1fr 1fr; align-items: center; padding: 3rem 4rem; max-width: var(--maxw); margin-inline: auto; }}
  & .hero-media {{ width: min(36vw, 540px); grid-column: 2; grid-row: 1; }}
  & .hero-copy {{ grid-column: 1; grid-row: 1; text-align: start; justify-self: start; }}
  & .hero-copy .lede {{ margin-inline: 0; }}
  & .hero-actions {{ justify-content: flex-start; }}
  & .hero-logo img {{ margin-inline: 0; }}
}}
""")

layout("aurora", "Aurora", "شفق", '<rect class="ac" x="3" y="3" width="54" height="34" rx="4" style="opacity:.6"/><rect x="34" y="7" width="18" height="26" rx="3"/><rect class="ln" x="8" y="16" width="20" height="4" rx="2"/>', f"""
& .hero-grid {{ position: relative; display: grid; gap: 1.8rem; {INSET} padding: 2.2rem 1.4rem 2.6rem; border-radius: var(--r-xl); overflow: hidden; isolation: isolate;
  background: radial-gradient(60% 60% at 20% 20%, color-mix(in srgb, var(--c-accent) 70%, transparent), transparent 70%), radial-gradient(50% 60% at 85% 30%, color-mix(in srgb, var(--c-primary) 80%, transparent), transparent 70%), radial-gradient(60% 50% at 50% 100%, color-mix(in srgb, var(--c-accent) 45%, var(--c-primary)), transparent 70%), var(--c-primary);
  background-size: 160% 160%; animation: hl-aurora 16s ease-in-out infinite alternate; }}
& .hero-media {{ aspect-ratio: 4/5; border-radius: var(--r-xl); box-shadow: 0 0 0 1px rgb(255 255 255 / .25), 0 40px 80px -30px rgb(0 0 0 / .6); }}
{NO_WIPE}
{ON_PHOTO}
{NAME_SM}
{DESK} {{
  & .hero-grid {{ grid-template-columns: 1.1fr 1fr; align-items: center; gap: 4rem; padding: 3.4rem 4rem; max-width: var(--maxw); margin-inline: auto; }}
  & .hero-media {{ grid-column: 2; grid-row: 1; max-height: 76svh; rotate: 2deg; }}
  & .hero-copy {{ grid-column: 1; grid-row: 1; }}
}}
""")

layout("ticket", "Ticket", "تذكرة", '<rect x="3" y="3" width="30" height="34" rx="3"/><path class="ac" d="M36 8h20v9a3 3 0 0 0 0 6v9H36v-9a3 3 0 0 0 0-6z"/>', f"""
& .hero-grid {{ display: grid; {INSET} }}
& .hero-media {{ aspect-ratio: 4/4.4; border-radius: var(--r-xl); }}
& .hero-copy {{ position: relative; margin: -1.4rem .8rem 2rem; padding: 1.8rem 1.4rem; background: var(--c-accent); color: var(--c-on-accent); border-radius: var(--r-lg);
  -webkit-mask: radial-gradient(circle 16px at 0 50%, #0000 98%, #000) left / 51% 100% no-repeat, radial-gradient(circle 16px at 100% 50%, #0000 98%, #000) right / 51% 100% no-repeat;
  mask: radial-gradient(circle 16px at 0 50%, #0000 98%, #000) left / 51% 100% no-repeat, radial-gradient(circle 16px at 100% 50%, #0000 98%, #000) right / 51% 100% no-repeat; }}
& .hero-copy::before {{ content: ""; position: absolute; inset-inline: 22px; top: 50%; border-top: 2px dashed currentColor; opacity: .25; }}
& .hero-copy :is(.hero-name, .hero-title, .lede) {{ color: var(--c-on-accent); position: relative; }}
& .hero-name {{ font-size: clamp(2.4rem, 9vw, 5rem); }}
body.accent-dark& .hero-logo img {{ filter: brightness(0) invert(1); }}
body.accent-dark& .hero .hero-actions .btn {{ background: #fff; color: #111; border-color: #fff; }}
body.accent-dark& .hero .hero-actions .btn.btn-ghost {{ background: transparent; color: #fff; border-color: rgb(255 255 255 / .7); }}
& .hero-actions {{ position: relative; }}
{DESK} {{
  & .hero-grid {{ {WRAP} grid-template-columns: 1.3fr 1fr; align-items: center; margin-top: 1.25rem; }}
  & .hero-media {{ max-height: 82svh; aspect-ratio: 4/4.6; }}
  & .hero-copy {{ margin: 0; margin-inline-start: -4rem; padding: 3rem 2.6rem; }}
}}
""")

layout("panel", "Sliding panel", "لوحة منزلقة", '<rect x="3" y="3" width="54" height="34" rx="4"/><path class="ac" d="M3 24h54v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z"/>', f"""
& .hero-grid {{ display: grid; {INSET} border-radius: var(--r-xl); overflow: hidden; }}
& .hero-media {{ aspect-ratio: 4/4.6; }}
& .hero-copy {{ position: relative; margin-top: -2.2rem; padding: 1.8rem var(--gutter) 2rem; border-radius: var(--r-xl) var(--r-xl) 0 0; }}
& .hero-copy::before {{ content: ""; position: absolute; top: .6rem; inset-inline: 0; margin-inline: auto; width: 42px; height: 4px; border-radius: 4px; background: currentColor; opacity: .25; }}
{on_primary(".hero-copy")}
{NAME_SM}
{DESK} {{
  & .hero-grid {{ grid-template-columns: 1.25fr 1fr; min-height: min(84svh, 800px); }}
  & .hero-media {{ aspect-ratio: auto; }}
  & .hero-copy {{ margin: 0; margin-inline-start: -3rem; border-radius: var(--r-xl) 0 0 var(--r-xl); display: flex; flex-direction: column; justify-content: center; padding: clamp(2.5rem, 5vw, 5rem); }}
  [dir=rtl] & .hero-copy {{ border-radius: 0 var(--r-xl) var(--r-xl) 0; }}
  & .hero-copy::before {{ display: none; }}
}}
""")

# ---------- type-led ----------
layout("minimal", "Quiet", "هادئ", '<rect class="ln" x="20" y="6" width="20" height="3" rx="1.5"/><rect x="25" y="13" width="10" height="14" rx="1"/><rect class="ln" x="23" y="31" width="14" height="2" rx="1"/>', f"""
& .hero-grid {{ display: grid; justify-items: center; padding: clamp(2.6rem, 8vw, 6rem) var(--gutter) clamp(2.6rem, 6vw, 5rem); }}
& .hero-copy {{ display: contents; }}
& .hero-name {{ order: -1; font-size: clamp(1.1rem, 2.4vw, 1.4rem); font-family: var(--f-text); letter-spacing: .32em; text-transform: uppercase; font-weight: 500; margin-bottom: 2rem; }}
:lang(ar)& .hero-name {{ letter-spacing: 0; font-size: clamp(1.3rem, 3vw, 1.7rem); }}
& .hero-logo img {{ width: min(200px, 50vw); margin-inline: auto; }}
& .hero-media {{ width: min(56vw, 320px); aspect-ratio: 3/4; }}
& .hero-title {{ margin-top: 2.2rem; text-align: center; font-weight: 400; font-size: clamp(1.6rem, 4vw, 2.8rem); }}
& .hero-copy .lede {{ text-align: center; margin-inline: auto; }}
& .hero-actions {{ justify-content: center; }}
""")

layout("type", "Big type", "خط كبير", '<rect class="ln" x="3" y="5" width="54" height="9" rx="2"/><rect class="ln" x="3" y="17" width="30" height="9" rx="2"/><circle cx="45" cy="21" r="7"/>', f"""
& .hero-grid {{ display: grid; padding: clamp(1.6rem, 5vw, 4rem) var(--gutter) 2.6rem; {WRAP} }}
& .hero-copy {{ display: contents; }}
& .hero-name {{ font-size: clamp(3.6rem, 18vw, 16rem); line-height: .86; margin-bottom: .1em; }}
& .hero-title {{ font-size: clamp(2rem, 7vw, 5.6rem); line-height: 1; font-weight: 400; max-width: 16ch; }}
& .hero-media {{ order: 2; width: clamp(110px, 30vw, 300px); aspect-ratio: 1; border-radius: 50%; justify-self: end; margin: -.4rem 0 1rem; }}
& .hero-name {{ order: 0; }} & .hero-title {{ order: 1; }} & .hero-copy .lede {{ order: 3; }} & .hero-actions {{ order: 4; }}
{NO_WIPE}
& .hero-copy .lede {{ max-width: 46ch; }}
{DESK} {{
  & .hero-grid {{ grid-template-columns: 1fr auto; column-gap: 3rem; }}
  & .hero-name {{ grid-column: 1 / -1; }}
  & .hero-title {{ grid-column: 1; }}
  & .hero-media {{ grid-column: 2; grid-row: 2 / 5; align-self: start; margin: 0; }}
  & .hero-copy .lede, & .hero-actions {{ grid-column: 1; }}
}}
""")

layout("headline", "Headline", "عنوان عريض", '<rect class="ln" x="3" y="4" width="54" height="8" rx="2"/><rect x="3" y="16" width="54" height="21" rx="3"/>', f"""
& .hero-grid {{ display: grid; padding-top: 1.6rem; }}
& .hero-copy {{ display: contents; }}
& .hero-title {{ order: -2; padding-inline: var(--gutter); font-size: clamp(2.4rem, 9vw, 7.6rem); line-height: .98; letter-spacing: -.02em; max-width: 15ch; }}
& .hero-name {{ order: -3; padding-inline: var(--gutter); font-size: clamp(1rem, 2vw, 1.2rem); font-family: var(--f-text); font-weight: 600; letter-spacing: .2em; text-transform: uppercase; margin-bottom: 1.2rem; }}
:lang(ar)& .hero-name {{ letter-spacing: 0; }}
& .hero-logo img {{ width: min(180px, 46vw); }}
& .hero-copy .lede {{ order: -1; padding-inline: var(--gutter); margin-bottom: 1rem; }}
& .hero-actions {{ order: -1; padding-inline: var(--gutter); margin-bottom: 1.6rem; }}
& .hero-media {{ {INSET} aspect-ratio: 4/3; border-radius: var(--r-xl); }}
{DESK} {{
  & .hero-grid {{ grid-template-columns: 1fr auto; {WRAP} padding-top: 2.6rem; }}
  & .hero-title, & .hero-name {{ grid-column: 1 / -1; padding: 0; }}
  & .hero-copy .lede {{ grid-column: 1; padding: 0; }}
  & .hero-actions {{ grid-column: 2; padding: 0; align-self: start; }}
  & .hero-media {{ grid-column: 1 / -1; margin: 0; aspect-ratio: 2.5/1; max-height: 62svh; }}
}}
""")

layout("column", "Side column", "عمود جانبي", '<rect class="ln" x="4" y="8" width="12" height="4" rx="2"/><rect class="ln" x="4" y="15" width="9" height="2" rx="1"/><rect x="20" y="3" width="37" height="34" rx="3"/>', f"""
& .hero-grid {{ display: grid; padding: 1.4rem var(--gutter) 2.4rem; gap: 1.4rem; }}
& .hero-copy {{ border-inline-start: 2px solid var(--c-text); padding-inline-start: 1.1rem; }}
& .hero-name {{ font-size: clamp(2.2rem, 8vw, 3.8rem); }}
& .hero-title {{ font-size: clamp(1.1rem, 3vw, 1.5rem); }}
& .hero-media {{ aspect-ratio: 4/4.4; border-radius: var(--r-xl); }}
{DESK} {{
  & .hero-grid {{ grid-template-columns: minmax(260px, 28%) 1fr; gap: 3rem; max-width: none; padding-inline: var(--gutter) clamp(.6rem, 2vw, 1.25rem); }}
  & .hero-copy {{ align-self: end; padding-bottom: 1rem; }}
  & .hero-media {{ aspect-ratio: auto; height: min(86svh, 820px); }}
}}
""")

layout("overlap", "Overlap", "تداخل", '<rect x="24" y="3" width="33" height="34" rx="3"/><rect class="ac" x="4" y="12" width="26" height="18" rx="3" style="fill:#fff;stroke:#bbb"/><rect class="ln" x="8" y="17" width="16" height="3" rx="1.5"/>', f"""
& .hero-grid {{ display: grid; padding: .6rem clamp(.6rem, 2vw, 1.25rem) 2rem; }}
& .hero-media {{ aspect-ratio: 4/4.6; border-radius: var(--r-xl); }}
& .hero-copy {{ position: relative; margin: -3.4rem 1.2rem 0; padding: 1.6rem; background: var(--c-surface, var(--c-bg)); border-radius: var(--r-xl); box-shadow: 0 30px 70px -30px rgb(0 0 0 / .4); }}
{NAME_SM}
{DESK} {{
  & .hero-grid {{ {WRAP} grid-template-columns: 5fr 7fr; align-items: center; padding-top: 1.25rem; }}
  & .hero-media {{ grid-column: 2; grid-row: 1; max-height: 84svh; }}
  & .hero-copy {{ grid-column: 1 / 2; grid-row: 1; margin: 0; margin-inline-end: -6rem; z-index: 2; padding: 3rem; }}
}}
""")

layout("hairline", "Hairline frame", "إطار رفيع", '<rect x="3" y="3" width="54" height="34" rx="3"/><rect x="7" y="7" width="46" height="26" rx="1" style="fill:none;stroke:#fff;stroke-width:1"/><rect class="ln" x="20" y="18" width="20" height="4" rx="2" style="fill:#fff"/>', f"""
& .hero-grid {{ position: relative; {INSET} min-height: min(88svh, 820px); display: grid; place-items: center; border-radius: var(--r-xl); overflow: hidden; }}
& .hero-media {{ position: absolute; inset: 0; }}
& .hero-media::after {{ content: ""; position: absolute; inset: 0; background: rgb(0 0 0 / .34); }}
& .hero-grid::after {{ content: ""; position: absolute; inset: clamp(.8rem, 2.4vw, 1.6rem); border: 1px solid rgb(255 255 255 / .7); border-radius: calc(var(--r-xl) * .6); pointer-events: none; }}
& .hero-copy {{ position: relative; padding: 3rem calc(var(--gutter) + 1rem); max-width: 820px; }}
{CENTER_COPY}
& .hero-name {{ font-weight: 400; letter-spacing: .06em; }}
{ON_PHOTO}
""")

layout("corners", "Corner marks", "زوايا", '<rect x="3" y="3" width="54" height="34" rx="3"/><path d="M7 12V7h5M48 7h5v5M53 28v5h-5M12 33H7v-5" style="fill:none;stroke:#fff;stroke-width:1.5"/>', f"""
& .hero-grid {{ position: relative; {INSET} min-height: min(88svh, 820px); display: grid; align-items: end; justify-items: center; border-radius: var(--r-xl); overflow: hidden; }}
& .hero-media {{ position: absolute; inset: 0; }}
{SCRIM_BOTTOM}
& .hero-grid::before, & .hero-grid::after {{ content: ""; position: absolute; z-index: 2; width: clamp(34px, 6vw, 70px); aspect-ratio: 1; border: 2px solid #fff; pointer-events: none; }}
& .hero-grid::before {{ top: 1.2rem; inset-inline-start: 1.2rem; border-inline-end: 0; border-bottom: 0; }}
& .hero-grid::after {{ bottom: 1.2rem; inset-inline-end: 1.2rem; border-inline-start: 0; border-top: 0; }}
& .hero-copy {{ position: relative; padding: 2rem var(--gutter) 3rem; max-width: 760px; }}
{CENTER_COPY}
& .hero-name {{ font-size: clamp(2.6rem, 10vw, 7rem); }}
{ON_PHOTO}
""")

# ---------- moving ----------
layout("sash", "Name sash", "وشاح الاسم", '<rect x="3" y="3" width="54" height="34" rx="4"/><rect class="ac" x="0" y="15" width="60" height="8" transform="rotate(-6 30 19)"/>', f"""
& .hero-grid {{ position: relative; {INSET} min-height: min(86svh, 800px); display: grid; align-items: end; border-radius: var(--r-xl); overflow: hidden; }}
& .hero-media {{ position: absolute; inset: 0; }}
{SCRIM_BOTTOM}
& .hero-band {{ display: block; position: absolute; top: 34%; inset-inline: -10%; rotate: -5deg; background: var(--c-accent); color: var(--c-on-accent); padding: .5rem 0; font-size: clamp(1.6rem, 5vw, 3.4rem); z-index: 2; box-shadow: 0 20px 40px -20px rgb(0 0 0 / .5); }}
& .hero-copy {{ position: relative; z-index: 3; padding: 2rem var(--gutter) 2.6rem; }}
& .hero-copy .hero-name {{ display: none; }}
{ON_PHOTO}
""", uses=["band"])

layout("marquee", "Marquee", "اسم متحرك", '<rect class="ln" x="0" y="3" width="60" height="9" rx="1"/><rect x="3" y="15" width="54" height="22" rx="3"/>', f"""
& .hero-grid {{ display: grid; padding-top: .8rem; }}
& .hero-band {{ display: block; order: -1; font-size: clamp(3.4rem, 15vw, 12rem); line-height: 1; padding: .1em 0 .15em; }}
& .hero-band span {{ font-weight: 700; }}
& .hero-band span:nth-child(even) {{ color: transparent; -webkit-text-stroke: 1.4px var(--c-text); }}
:lang(ar)& .hero-band span:nth-child(even) {{ -webkit-text-stroke: 0; color: var(--c-text); opacity: .3; }}
& .hero-media {{ {INSET} aspect-ratio: 4/4.2; border-radius: var(--r-xl); }}
& .hero-copy {{ padding: 1.6rem var(--gutter) 2.4rem; }}
& .hero-copy .hero-name {{ display: none; }}
{DESK} {{
  & .hero-grid {{ grid-template-columns: 1fr 1fr; }}
  & .hero-band {{ grid-column: 1 / -1; }}
  & .hero-media {{ margin: 0 0 0 clamp(.6rem, 2vw, 1.25rem); margin-inline: clamp(.6rem, 2vw, 1.25rem) 0; aspect-ratio: auto; height: min(70svh, 680px); }}
  & .hero-copy {{ align-self: center; padding: 2rem 4rem; }}
}}
""", uses=["band"])

layout("sticker", "Sticker", "ملصق دائري", '<rect x="3" y="3" width="54" height="26" rx="3"/><circle class="ac" cx="48" cy="27" r="9"/><rect class="ln" x="6" y="32" width="22" height="3" rx="1.5"/>', f"""
& .hero-grid {{ position: relative; display: grid; {INSET} }}
& .hero-media {{ aspect-ratio: 4/4.6; border-radius: var(--r-xl); }}
& .hero-ring {{ display: grid; top: calc(min(100vw * 1.15, 100%) - 70px); inset-inline-end: 1rem; background: var(--c-accent); color: var(--c-on-accent); box-shadow: 0 16px 30px -12px rgb(0 0 0 / .45); }}
& .hero-copy {{ padding: 1.8rem .6rem 2.4rem; }}
& .hero-name {{ font-size: clamp(2.6rem, 10vw, 7rem); }}
{DESK} {{
  & .hero-grid {{ {WRAP} grid-template-columns: 1fr 1.25fr; gap: 4rem; align-items: end; margin-top: 1.25rem; }}
  & .hero-media {{ grid-column: 2; grid-row: 1; max-height: 84svh; }}
  & .hero-copy {{ grid-column: 1; grid-row: 1; padding-bottom: 3rem; }}
  & .hero-ring {{ top: 2rem; inset-inline-end: auto; inset-inline-start: calc(var(--gutter) + 44% - 70px); width: 150px; }}
}}
""", uses=["ring"])

layout("street", "Street", "ستريت", '<rect x="12" y="3" width="36" height="34" rx="2"/><rect class="ln" x="2" y="18" width="56" height="10" rx="1" transform="skewX(-8)"/><circle class="ac" cx="50" cy="9" r="6"/>', f"""
& .hero-grid {{ position: relative; display: grid; justify-items: center; padding: 1.2rem var(--gutter) 2.4rem; overflow: hidden; }}
& .hero-media {{ width: min(84vw, 560px); aspect-ratio: 4/5; border-radius: var(--r-lg); }}
& .hero-copy {{ display: contents; }}
& .hero-name {{ grid-row: 1; grid-column: 1; align-self: end; z-index: 2; margin: 0 0 18%; font-size: clamp(3.6rem, 19vw, 13rem); line-height: .82; text-transform: uppercase; font-weight: 900; font-style: italic; letter-spacing: -.04em; color: var(--c-bg); text-shadow: 0 4px 30px rgb(0 0 0 / .25); transform: skewY(-6deg); text-align: center; pointer-events: none; }}
:lang(ar)& .hero-name {{ text-transform: none; font-style: normal; letter-spacing: 0; transform: skewY(6deg); }}
& .hero-logo img {{ filter: brightness(0) invert(1) drop-shadow(0 6px 20px rgb(0 0 0 / .4)); width: min(520px, 80vw); }}
& .hero-media {{ grid-row: 1; grid-column: 1; }}
& .hero-ring {{ display: grid; position: absolute; top: 1.6rem; inset-inline-end: calc(50% - min(42vw, 280px) - 10px); background: var(--c-accent); color: var(--c-on-accent); }}
& .hero-title {{ margin-top: 1.6rem; text-align: center; text-transform: uppercase; font-weight: 800; }}
:lang(ar)& .hero-title {{ text-transform: none; }}
& .hero-copy .lede {{ text-align: center; margin-inline: auto; }}
& .hero-actions {{ justify-content: center; }}
""", uses=["ring"])

layout("focus", "Zoom on scroll", "تكبير مع التمرير", '<rect x="12" y="8" width="36" height="24" rx="4"/><path d="M5 5h6M5 5v6M55 5h-6M55 5v6M5 35h6M5 35v-6M55 35h-6M55 35v-6" style="fill:none;stroke:#999;stroke-width:1.5"/>', f"""
& .hero-grid {{ position: relative; display: grid; min-height: min(92svh, 900px); align-items: end; margin-top: .6rem; }}
& .hero-media {{ position: absolute; inset: 0; margin-inline: 8%; border-radius: var(--r-xl); }}
@supports (animation-timeline: scroll()) {{
  & .hero-media {{ animation: hl-open linear both !important; animation-timeline: scroll(root) !important; animation-range: 0px 420px !important; }}
}}
{SCRIM_BOTTOM}
& .hero-copy {{ position: relative; padding: 2rem calc(8% + var(--gutter)) 3rem; }}
{CENTER_COPY}
{ON_PHOTO}
""")

# ---------- dark & luxe ----------
layout("luxe", "Luxe", "فاخر", '<rect x="3" y="3" width="54" height="34" rx="2" style="fill:#151515"/><rect x="7" y="7" width="46" height="26" style="fill:none;stroke:#c9a96e;stroke-width:.8"/><rect x="25" y="11" width="10" height="13" style="fill:#777"/><rect class="ln" x="21" y="27" width="18" height="2" rx="1" style="fill:#c9a96e"/>', f"""
& .hero {{ padding: .6rem clamp(.6rem, 2vw, 1.25rem) 0; }}
& .hero-grid {{ position: relative; display: grid; justify-items: center; padding: 3rem 1.6rem; border-radius: var(--r-xl); background: #0f0e0d; }}
& .hero-grid::before {{ content: ""; position: absolute; inset: .9rem; border: 1px solid color-mix(in srgb, var(--c-accent) 70%, #c9a96e); border-radius: calc(var(--r-xl) * .6); pointer-events: none; }}
& .hero-copy {{ display: contents; }}
& .hero-name {{ order: -1; font-weight: 400; letter-spacing: .12em; text-transform: uppercase; font-size: clamp(2.4rem, 9vw, 6.4rem); text-align: center; margin-bottom: 1.6rem; }}
:lang(ar)& .hero-name {{ letter-spacing: 0; text-transform: none; }}
& .hero-logo img {{ margin-inline: auto; }}
& .hero-media {{ width: min(60vw, 340px); aspect-ratio: 3/4; }}
& .hero-title {{ margin-top: 1.8rem; font-weight: 400; text-align: center; color: color-mix(in srgb, var(--c-accent) 60%, #e8d6b0) !important; }}
& .hero-copy .lede {{ text-align: center; margin-inline: auto; }}
& .hero-actions {{ justify-content: center; }}
{ON_PHOTO}
{DESK} {{ & .hero-grid {{ max-width: var(--maxw); margin-inline: auto; padding: 4.4rem 3rem; }} }}
""")

layout("spotlight", "Spotlight", "تحت الضوء", '<rect x="3" y="3" width="54" height="34" rx="4" style="fill:#1a1a1a"/><circle class="ac" cx="30" cy="17" r="12" style="opacity:.5"/><rect x="23" y="8" width="14" height="19" rx="7"/><rect class="ln" x="20" y="31" width="20" height="3" rx="1.5" style="fill:#fff"/>', f"""
& .hero-grid {{ position: relative; display: grid; justify-items: center; gap: 1.8rem; {INSET} padding: 2.6rem var(--gutter) 2.8rem; border-radius: var(--r-xl); overflow: hidden; isolation: isolate; background: radial-gradient(circle at 50% 36%, color-mix(in srgb, var(--c-accent) 55%, transparent), transparent 46%), #0d0c0e; }}
& .hero-media {{ width: min(66vw, 380px); aspect-ratio: 3/4; border-radius: 999px; box-shadow: 0 0 120px -10px color-mix(in srgb, var(--c-accent) 70%, transparent); }}
{NO_WIPE}
& .hero-copy {{ text-align: center; }}
& .hero-copy .lede {{ margin-inline: auto; }}
& .hero-actions {{ justify-content: center; }}
& .hero-logo img {{ margin-inline: auto; }}
{NAME_SM}
{ON_PHOTO}
""")

layout("night", "Night", "ليلي", '<rect x="3" y="3" width="54" height="34" rx="4" style="fill:#222"/><rect x="34" y="6" width="19" height="28" rx="4" style="stroke:#c9a;stroke-width:1"/><rect class="ln" x="8" y="15" width="20" height="4" rx="2" style="fill:#fff"/>', f"""
& .hero-grid {{ display: grid; gap: 1.8rem; {INSET} padding: 2rem 1.4rem 2.4rem; border-radius: var(--r-xl); background: linear-gradient(160deg, #18161c, #0b0a0d 60%, color-mix(in srgb, var(--c-primary) 40%, #0b0a0d)); }}
& .hero-media {{ aspect-ratio: 4/5; border-radius: var(--r-xl); outline: 1px solid color-mix(in srgb, var(--c-accent) 70%, transparent); outline-offset: 6px; box-shadow: 0 0 80px -20px color-mix(in srgb, var(--c-accent) 60%, transparent); }}
{NO_WIPE}
{ON_PHOTO}
{NAME_SM}
{DESK} {{
  & .hero-grid {{ grid-template-columns: 1fr 1fr; align-items: center; gap: 5rem; padding: 3.4rem 4rem; max-width: var(--maxw); margin-inline: auto; }}
  & .hero-media {{ grid-column: 2; grid-row: 1; max-height: 78svh; }}
  & .hero-copy {{ grid-column: 1; grid-row: 1; }}
}}
""")

# ---------- write ----------
BANNED = {"grid", "media", "copy", "name", "title", "logo", "actions", "scroll", "video", "tiles", "band", "ring"}
os.makedirs(os.path.join(ROOT, "public", "heroes"), exist_ok=True)
for f in os.listdir(os.path.join(ROOT, "public", "heroes")):
    if f.endswith(".css"): os.remove(os.path.join(ROOT, "public", "heroes", f))
ids = set()
for x in L:
    assert x["id"] not in ids and x["id"] not in BANNED, x["id"]
    ids.add(x["id"])
    if x["css"] is None: continue
    css = x["css"].replace("&", ".hero-" + x["id"]).strip()
    css = re.sub(r"\n{2,}", "\n", css)
    with open(os.path.join(ROOT, "public", "heroes", x["id"] + ".css"), "w") as fh:
        fh.write(f"/* Home banner: {x['en']}. Generated by scripts/build-heroes.py, edit there. */\n{css}\n")

ts = ["// Generated by scripts/build-heroes.py, edit there.",
      "export type HeroLayout = { id: string; en: string; ar: string; thumb: string; uses: (\"tiles\" | \"band\" | \"ring\" | \"lead\")[]; css: boolean };",
      "export const HERO_LAYOUTS: readonly HeroLayout[] = " + json.dumps([dict(id=x["id"], en=x["en"], ar=x["ar"], thumb=x["thumb"], uses=x["uses"], css=x["css"] is not None) for x in L], ensure_ascii=False, indent=1) + " as const;",
      "export const HERO_IDS: readonly string[] = HERO_LAYOUTS.map((h) => h.id);",
      "export const heroLayout = (id: string): HeroLayout => HERO_LAYOUTS.find((h) => h.id === id) ?? HERO_LAYOUTS[0];", ""]
with open(os.path.join(ROOT, "src", "render", "hero-layouts.ts"), "w") as fh:
    fh.write("\n".join(ts))
print(len(L), "layouts,", sum(1 for x in L if x["css"]), "css files")
