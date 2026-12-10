from urllib.parse import quote
def uri(svg): return 'url("data:image/svg+xml,' + quote(svg, safe=" =:/,;'") .replace('"',"'") + '")'
strips = {
 "christmas": '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="30" viewBox="0 0 96 30"><path d="M0 6 Q24 18 48 6 T96 6" fill="none" stroke="#2f3a2f" stroke-width="1.6"/><g><rect x="10" y="10" width="4" height="4" rx="1" fill="#555"/><ellipse cx="12" cy="18" rx="4" ry="6" fill="#d7263d"/><rect x="34" y="12" width="4" height="4" rx="1" fill="#555"/><ellipse cx="36" cy="20" rx="4" ry="6" fill="#e3b448"/><rect x="58" y="10" width="4" height="4" rx="1" fill="#555"/><ellipse cx="60" cy="18" rx="4" ry="6" fill="#1f8a4c"/><rect x="82" y="7" width="4" height="4" rx="1" fill="#555"/><ellipse cx="84" cy="15" rx="4" ry="6" fill="#2b7bd4"/></g></svg>',
 "easter": '<svg xmlns="http://www.w3.org/2000/svg" width="110" height="30" viewBox="0 0 110 30"><ellipse cx="14" cy="16" rx="8" ry="11" fill="#f6a8c6"/><path d="M6 14h16" stroke="#fff" stroke-width="2"/><ellipse cx="42" cy="16" rx="8" ry="11" fill="#9fe0c6"/><path d="M34 18l4-3 4 3 4-3 4 3" stroke="#fff" stroke-width="1.6" fill="none"/><ellipse cx="70" cy="16" rx="8" ry="11" fill="#c9b5ea"/><circle cx="67" cy="12" r="1.8" fill="#fff"/><circle cx="73" cy="17" r="1.8" fill="#fff"/><circle cx="67" cy="21" r="1.8" fill="#fff"/><ellipse cx="98" cy="16" rx="8" ry="11" fill="#ffe08a"/><path d="M90 16h16" stroke="#f6a8c6" stroke-width="2"/></svg>',
 "ramadan": '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="30" viewBox="0 0 120 30"><path d="M0 2 Q30 9 60 2 T120 2" fill="none" stroke="#b8862d" stroke-width="1.2"/><line x1="18" y1="5" x2="18" y2="9" stroke="#b8862d"/><path d="M14 9h8l1 3-2 9h-6l-2-9z" fill="#d4a53c"/><rect x="15.5" y="12" width="5" height="6" fill="#fff3c4"/><line x1="58" y1="3" x2="58" y2="8" stroke="#b8862d"/><path d="M63 12a6 6 0 1 1-4-6 4.6 4.6 0 1 0 4 6z" fill="#d4a53c"/><line x1="98" y1="5" x2="98" y2="9" stroke="#b8862d"/><path d="M94 9h8l1 3-2 9h-6l-2-9z" fill="#14213d"/><rect x="95.5" y="12" width="5" height="6" fill="#f3d27a"/><path d="M80 18l1 2 2 .3-1.5 1.4.4 2.1-1.9-1-1.9 1 .4-2.1L77 20.3l2-.3z" fill="#d4a53c"/></svg>',
 "halloween": '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="30" viewBox="0 0 120 30"><path d="M0 1h120" stroke="#3b2a4a" stroke-width="1"/><line x1="20" y1="1" x2="20" y2="12" stroke="#3b2a4a"/><circle cx="20" cy="15" r="3.5" fill="#1b1023"/><path d="M16 14l-4-2M16 16l-4 2M24 14l4-2M24 16l4 2" stroke="#1b1023" stroke-width="1.2"/><ellipse cx="60" cy="18" rx="9" ry="7.5" fill="#f57c00"/><path d="M60 10.5v-3" stroke="#3a6b2a" stroke-width="2"/><path d="M56 16l2 2-2 1zM64 16l-2 2 2 1zM55 21q5 3 10 0" fill="#1b1023" stroke="#1b1023" stroke-width=".8"/><path d="M92 12q4-5 8 0 4-5 8 0-4 1-4 4-4-3-8 0 0-3-4-4z" fill="#5b2a86"/></svg>',
}
corners = {
 "christmas": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><path d="M18 30c20-14 40-6 46 10-18-4-30 4-38 16C20 46 14 40 18 30z" fill="#1f8a4c"/><path d="M60 22c18 4 30 20 26 36-12-12-26-12-38-6 2-12 4-22 12-30z" fill="#146b3a"/><circle cx="56" cy="50" r="7" fill="#d7263d"/><circle cx="66" cy="58" r="6" fill="#c8102e"/><circle cx="50" cy="60" r="5.5" fill="#e03b4d"/></svg>',
 "easter": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><path d="M10 92q30-16 60 0" fill="none" stroke="#7cc49f" stroke-width="4"/><ellipse cx="34" cy="74" rx="14" ry="18" fill="#f6a8c6"/><path d="M20 72h28" stroke="#fff" stroke-width="3"/><ellipse cx="62" cy="70" rx="13" ry="17" fill="#c9b5ea"/><circle cx="58" cy="64" r="2.5" fill="#fff"/><circle cx="66" cy="72" r="2.5" fill="#fff"/><ellipse cx="86" cy="80" rx="11" ry="14" fill="#ffe08a"/></svg>',
 "ramadan": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><line x1="40" y1="0" x2="40" y2="28" stroke="#b8862d" stroke-width="1.5"/><path d="M31 28h18l3 8-4 26H32l-4-26z" fill="#d4a53c"/><path d="M34 38h12v18H34z" fill="#fff3c4"/><path d="M36 62h8l-4 8z" fill="#b8862d"/><line x1="78" y1="0" x2="78" y2="14" stroke="#b8862d" stroke-width="1.5"/><path d="M92 34a16 16 0 1 1-10-17 12 12 0 1 0 10 17z" fill="#d4a53c"/></svg>',
 "halloween": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><g fill="none" stroke="#5b4a66" stroke-width="1.2"><path d="M0 0l110 110M0 0l60 110M0 0l110 60"/><path d="M0 30q14 4 26-6M0 60q30 6 52-12M0 90q46 8 78-18M30 0q-4 14 6 26M60 0q-6 30 12 52M90 0q-8 46 18 78"/></g><circle cx="58" cy="58" r="5" fill="#1b1023"/></svg>',
 "blackfriday": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><path d="M20 30h50l26 26-40 40-36-36z" fill="#0b0b0b"/><circle cx="34" cy="44" r="5" fill="#ffd400"/><text x="44" y="72" font-family="Arial,sans-serif" font-weight="900" font-size="22" fill="#ffd400" transform="rotate(45 56 66)">%</text></svg>',
}
css = ['/* Seasonal styles: decorations over the shop\'s own look. Loaded only while a season is on. */',
'.season-strip { height: 30px; margin-top: -2px; background-repeat: repeat-x; background-position: center top; pointer-events: none; position: relative; z-index: 2; overflow-x: clip; }']
for k,v in strips.items(): css.append(f'.season-{k} .season-strip {{ background-image: {uri(v)}; }}')
css += [
'.season-blackfriday .season-strip { height: 34px; overflow: hidden; background: #0b0b0b; color: #ffd400; display: flex; align-items: center; }',
'.season-tape { display: inline-flex; gap: 1.6rem; white-space: nowrap; padding-inline: 1rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; font-size: .82rem; animation: season-tape 26s linear infinite; }',
'.season-tape i { font-style: normal; color: #fff; }',
'@keyframes season-tape { to { transform: translateX(-50%); } }',
'[dir="rtl"] .season-tape { animation-name: season-tape-rtl; } @keyframes season-tape-rtl { to { transform: translateX(50%); } }',
'.season-ribbon { max-width: none; margin: 0; padding: .7rem var(--gutter); display: flex; align-items: center; justify-content: center; gap: .6rem; text-align: center; font-weight: 700; font-size: .98rem; position: relative; z-index: 2; }',
'.season-ribbon-icon { width: 22px; height: 22px; flex: none; background: currentColor; -webkit-mask: var(--season-icon) center / contain no-repeat; mask: var(--season-icon) center / contain no-repeat; }',
'.season-christmas .season-ribbon { background: linear-gradient(90deg, #0f5132, #146b3a 50%, #0f5132); color: #fff; box-shadow: inset 0 -3px 0 #c8102e; }',
'.season-easter .season-ribbon { background: linear-gradient(90deg, #fde2ee, #e7defa 50%, #dff6ec); color: #3b2650; }',
'.season-ramadan .season-ribbon { background: radial-gradient(120% 220% at 50% 0%, #22325a, #14213d 60%); color: #f3d27a; box-shadow: inset 0 -2px 0 #b8862d; }',
'.season-halloween .season-ribbon { background: linear-gradient(90deg, #1b1023, #2a1638 50%, #1b1023); color: #ffa64d; }',
'.season-blackfriday .season-ribbon { background: #0b0b0b; color: #ffd400; text-transform: uppercase; letter-spacing: .06em; }',
':lang(ar) .season-ribbon { letter-spacing: 0; text-transform: none; }',
]
icons = {
 "christmas": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 2l3 5h-2l3 5h-2l4 6H6l4-6H8l3-5H9z"/><rect x="11" y="18" width="2" height="4"/></svg>',
 "easter": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 2c4 0 7 7 7 12a7 7 0 0 1-14 0c0-5 3-12 7-12z"/></svg>',
 "ramadan": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M16 20A9 9 0 1 1 12.5 2.6 7 7 0 1 0 16 20z"/><path d="M18 5l.8 1.7 1.8.2-1.3 1.2.3 1.8-1.6-.9-1.6.9.3-1.8L15.4 6.9l1.8-.2z"/></svg>',
 "halloween": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 5c5 0 9 3.5 9 8.5S17 22 12 22 3 18.5 3 13.5 7 5 12 5z"/><path d="M11 5c0-2 1-3 3-3"/></svg>',
 "blackfriday": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 12V3h9l9 9-9 9z"/></svg>',
}
for k,v in icons.items(): css.append(f'.season-{k} {{ --season-icon: {uri(v)}; }}')
css += [
'.season-corners { position: relative; height: 0; z-index: 3; pointer-events: none; }',
'.season-corners span { position: absolute; top: 0; width: clamp(70px, 9vw, 130px); aspect-ratio: 1; background-repeat: no-repeat; background-size: contain; }',
'.season-corners span:first-child { inset-inline-start: 0; } .season-corners span:last-child { inset-inline-end: 0; transform: scaleX(-1); }',
'@media (max-width: 759px) { .season-corners span { width: 64px; opacity: .85; } }',
]
for k,v in corners.items(): css.append(f'.season-{k} .season-corners span {{ background-image: {uri(v)}; }}')
css += [
'.sd-badges .card:not(.gift-tile) .card-media::before { content: var(--season-badge); position: absolute; z-index: 3; inset-inline-start: .6rem; top: .6rem; padding: .3rem .65rem; border-radius: 999px; font-size: .72rem; font-weight: 700; line-height: 1.2; pointer-events: none; }',
'.season-christmas.sd-badges .card .card-media::before { background: #146b3a; color: #fff; box-shadow: 0 0 0 2px #fff, 0 0 0 3.5px #c8102e; }',
'.season-easter.sd-badges .card .card-media::before { background: #fde2ee; color: #5a2340; }',
'.season-ramadan.sd-badges .card .card-media::before { background: #14213d; color: #f3d27a; }',
'.season-halloween.sd-badges .card .card-media::before { background: #f57c00; color: #1b1023; }',
'.season-blackfriday.sd-badges .card .card-media::before { background: #0b0b0b; color: #ffd400; text-transform: uppercase; letter-spacing: .05em; }',
'.season-blackfriday.sd-badges .card:not(:has(.tag.sale)) .card-media::before { display: none; }',
'/* a few notes, not one on every photo */',
'.sd-badges :is(.grid, .rail, .ring-spin) > :nth-child(n+4) .card-media::before, .sd-badges .grid > .card:nth-child(n+4) .card-media::before { display: none; }',
'/* falling / twinkling things (seasonal.js fills this) */',
'.season-fx { position: fixed; inset: 0; z-index: 35; pointer-events: none; overflow: hidden; }',
'.season-fx i { position: absolute; top: -40px; display: block; width: var(--s, 14px); height: var(--s, 14px); background: var(--fx) center / contain no-repeat; opacity: var(--o, .85); animation: season-fall var(--d, 12s) linear var(--w, 0s) infinite; will-change: transform; }',
'@keyframes season-fall { from { transform: translate3d(0, 0, 0) rotate(0deg); } to { transform: translate3d(var(--x, 30px), 110vh, 0) rotate(var(--r, 180deg)); } }',
'.season-fx i.twinkle { top: var(--t, 20%); animation: season-twinkle var(--d, 4s) ease-in-out var(--w, 0s) infinite; }',
'@keyframes season-twinkle { 0%, 100% { opacity: 0; transform: scale(.5); } 50% { opacity: var(--o, .9); transform: scale(1); } }',
'.season-fx i.fly { top: var(--t, 20%); animation: season-fly var(--d, 14s) ease-in-out var(--w, 0s) infinite; }',
'@keyframes season-fly { from { transform: translate3d(-10vw, 0, 0); } 50% { transform: translate3d(50vw, -40px, 0); } to { transform: translate3d(110vw, 10px, 0); } }',
'@media (prefers-reduced-motion: reduce) { .season-fx { display: none; } .season-tape { animation: none; } }',
'.motion-off .season-fx { display: none; }',
]
fx = {
 "christmas": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><g stroke="#9cc3e6" stroke-width="2" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7"/><path d="M9 4l3 2 3-2M9 20l3-2 3 2"/></g><circle cx="12" cy="12" r="2" fill="#ffffff" stroke="#9cc3e6"/></svg>',
 "easter": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 2c5 4 7 9 4 15-2 3-6 3-8 0-3-6-1-11 4-15z" fill="#f6a8c6"/></svg>',
 "ramadan": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 1l2.6 7.4L22 12l-7.4 2.6L12 23l-2.6-8.4L2 12l7.4-3.6z" fill="#d4a53c"/></svg>',
 "halloween": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 16"><path d="M16 6c1-2 2-3 3-3-.3 1 0 2 1 2 2-2 6-3 12-2-3 1-5 3-5 6-2-1-4-1-5 1-1-1-2-1-3 0-1-2-2-2-3-1-1-2-3-2-5-1 0-3-2-5-5-6 6-1 10 0 12 2 1 0 1.3-1 1-2 1 0 2 1 3 3z" fill="#2a1638"/></svg>',
 "blackfriday": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 11V3h8l11 11-8 8z" fill="#0b0b0b"/><circle cx="6.5" cy="7" r="1.6" fill="#ffd400"/><path d="M10 16l6-6M10.5 11.5h.01M15 15.5h.01" stroke="#ffd400" stroke-width="2" stroke-linecap="round"/></svg>',
}
for k,v in fx.items(): css.append(f'.season-{k} .season-fx {{ --fx: {uri(v)}; }}')
css.append('html[data-scheme=dark] .season-christmas .season-fx { --o: 1; }')
# dark pages (a dark look, or dark mode): lighter versions of the shapes that would vanish on a dark page
D = ':is(html[data-scheme=dark] body, body.bg-dark)'
dark_strips = {
 "christmas": strips["christmas"].replace('stroke="#2f3a2f"', 'stroke="#a9b8a9"').replace('fill="#555"', 'fill="#bbb"'),
 "ramadan": strips["ramadan"].replace('fill="#14213d"', 'fill="#e9c46a"').replace('fill="#f3d27a"', 'fill="#fff3c4"'),
 "halloween": strips["halloween"].replace('#3b2a4a', '#cdb8de').replace('#1b1023', '#e8dcf2').replace('fill="#5b2a86"', 'fill="#c9a3ff"'),
}
for k, v in dark_strips.items(): css.append(f'{D}.season-{k} .season-strip {{ background-image: {uri(v)}; }}')
dark_corners = {
 "halloween": corners["halloween"].replace('#5b4a66', '#cdb8de').replace('#1b1023', '#e8dcf2'),
 "blackfriday": corners["blackfriday"].replace('fill="#0b0b0b"', 'fill="#ffd400"').replace('<circle cx="34" cy="44" r="5" fill="#ffd400"/>', '<circle cx="34" cy="44" r="5" fill="#0b0b0b"/>').replace('fill="#ffd400" transform', 'fill="#0b0b0b" transform'),
}
for k, v in dark_corners.items(): css.append(f'{D}.season-{k} .season-corners span {{ background-image: {uri(v)}; }}')
dark_fx = {
 "halloween": fx["halloween"].replace('fill="#2a1638"', 'fill="#d8c2f0"'),
 "blackfriday": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 11V3h8l11 11-8 8z" fill="#ffd400"/><circle cx="6.5" cy="7" r="1.6" fill="#0b0b0b"/><path d="M10 16l6-6M10.5 11.5h.01M15 15.5h.01" stroke="#0b0b0b" stroke-width="2" stroke-linecap="round"/></svg>',
}
for k, v in dark_fx.items(): css.append(f'{D}.season-{k} .season-fx {{ --fx: {uri(v)}; }}')
css.append(f'{D}.season-blackfriday .season-strip {{ box-shadow: inset 0 -1px 0 #ffd400, inset 0 1px 0 #ffd400; }}')

# ---------------------------------------------------------------- the live pictures (seasonal.js draws them)
css += [
'/* live band: the script draws it to the page width, so the plain picture steps aside */',
'.season-strip.sx-live { background-image: none !important; overflow: visible; }',
'.sx-svg { display: block; overflow: visible; }',
'.sx-wire, .sx-rope { fill: none; stroke: #2f3a2f; stroke-width: 1.6; }',
'.sx-rope { stroke: #b8862d; stroke-width: 1.3; }',
'.sx-thread { stroke: #b8862d; stroke-width: 1.2; }',
'.sx-pine { fill: #1f6f43; } .sx-berry { fill: #d7263d; }',
'.sx-cap { fill: #8a8f96; }',
'.sx-gold { fill: #d4a53c; }',
'.sx-glow { fill: #fff3c4; animation: sx-flicker 2.6s ease-in-out infinite; animation-delay: calc(var(--i, 0) * -.45s); }',
'.sx-grass { fill: #7cc49f; }',
'.sx-web-line { stroke: #3b2a4a; stroke-width: 1; }',
'.sx-silk { stroke: #6b5a78; stroke-width: .9; }',
'.sx-spider-fill { fill: #1b1023; } .sx-legs path { fill: none; stroke: #1b1023; stroke-width: 1.3; stroke-linecap: round; }',
'.sx-face path { fill: #3b1a00; animation: sx-candle 1.8s ease-in-out infinite; }',
'/* the lights twinkle one after another, with a soft glow */',
'.sx-bulb { transform-box: fill-box; animation: sx-twinkle 2.8s ease-in-out infinite; animation-delay: calc(var(--i) * -.4s); filter: drop-shadow(0 0 5px var(--c)); }',
'@keyframes sx-twinkle { 0%, 100% { opacity: 1; filter: drop-shadow(0 0 7px var(--c)) brightness(1.15); } 45% { opacity: .55; filter: drop-shadow(0 0 0 transparent) brightness(.8); } }',
'/* lanterns and hanging stars sway on their threads */',
'.sx-lantern, .sx-hstar { transform-box: fill-box; transform-origin: 50% 0; animation: sx-sway 4.6s ease-in-out infinite; animation-delay: calc(var(--i) * -.9s); }',
'@keyframes sx-sway { 0%, 100% { rotate: -5deg; } 50% { rotate: 5deg; } }',
'@keyframes sx-flicker { 0%, 100% { opacity: .95; } 30% { opacity: .7; } 55% { opacity: 1; } 75% { opacity: .78; } }',
'@keyframes sx-candle { 0%, 100% { fill: #ffb300; } 50% { fill: #ff7a00; } }',
'/* eggs and flowers bob in the grass */',
'.sx-egg, .sx-flower { transform-box: fill-box; transform-origin: 50% 100%; animation: sx-bob 3.2s ease-in-out infinite; animation-delay: calc(var(--i) * -.6s); }',
'@keyframes sx-bob { 0%, 100% { translate: 0 0; rotate: -4deg; } 50% { translate: 0 -3px; rotate: 4deg; } }',
'/* spiders go up and down their silk */',
'.sx-spider .sx-silk { transform-box: fill-box; transform-origin: 50% 0; animation: sx-silk 5.5s ease-in-out infinite; animation-delay: calc(var(--i) * -1.3s); }',
'.sx-spider .sx-spider-body { animation: sx-drop 5.5s ease-in-out infinite; animation-delay: calc(var(--i) * -1.3s); }',
'@keyframes sx-silk { 0%, 100% { scale: 1 .4; } 50% { scale: 1 1.15; } }',
'@keyframes sx-drop { 0%, 100% { translate: 0 -12px; } 50% { translate: 0 4px; } }',
'.sx-pumpkin { transform-box: fill-box; transform-origin: 50% 100%; animation: sx-bob 4s ease-in-out infinite; animation-delay: calc(var(--i, 0) * -1.2s); }',
'/* corner ornaments */',
'.season-corners span.sx-live { background-image: none !important; width: clamp(96px, 11vw, 160px); }',
'.season-corners span.sx-live svg { width: 100%; height: auto; display: block; overflow: visible; }',
'.sx-ornament { transform-origin: 104px 0; animation: sx-sway 5s ease-in-out infinite; }',
'.sx-holly { transform-origin: 0 0; animation: sx-rustle 6s ease-in-out infinite; }',
'@keyframes sx-rustle { 0%, 100% { rotate: 0deg; } 50% { rotate: 3deg; } }',
'.sx-lantern-big { transform-origin: 42px 0; animation: sx-sway 5.5s ease-in-out infinite; }',
'.sx-moon-glow { fill: #f3d27a; opacity: .18; animation: sx-halo 4s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }',
'@keyframes sx-halo { 0%, 100% { scale: .9; opacity: .12; } 50% { scale: 1.12; opacity: .28; } }',
'.sx-twinkle { transform-box: fill-box; transform-origin: center; animation: sx-pop 2.4s ease-in-out infinite; }',
'@keyframes sx-pop { 0%, 100% { scale: .7; opacity: .6; } 50% { scale: 1.25; opacity: 1; } }',
'.sx-bunny { animation: sx-peek 7s ease-in-out infinite; }',
'@keyframes sx-peek { 0%, 100% { translate: 0 40px; } 18%, 70% { translate: 0 0; } 85% { translate: 0 40px; } }',
'.sx-ear { transform-box: fill-box; transform-origin: 50% 100%; animation: sx-ear 3.5s ease-in-out infinite; }',
'.sx-ear-r { animation-delay: -1.7s; }',
'@keyframes sx-ear { 0%, 80%, 100% { rotate: 0deg; } 86% { rotate: -14deg; } 92% { rotate: 6deg; } }',
'.sx-web path { stroke: #5b4a66; stroke-width: 1.1; }',
'.sx-drop { animation: sx-drop-big 6s ease-in-out infinite; }',
'@keyframes sx-drop-big { 0%, 100% { translate: 0 -18px; } 50% { translate: 0 22px; } }',
'.sx-tag { transform-origin: 70px 0; animation: sx-swing 3.2s ease-in-out infinite; }',
'@keyframes sx-swing { 0%, 100% { rotate: -9deg; } 50% { rotate: 9deg; } }',
'.season-blackfriday .season-corners span:last-child { transform: none; }',
'.sx-tag-fill { fill: #0b0b0b; } .sx-tag-hole { fill: #ffd400; }',
'.sx-tag-big { font: 900 20px/1 system-ui, sans-serif; fill: #ffd400; } .sx-tag-small { font: 800 11px/1 system-ui, sans-serif; letter-spacing: .2em; fill: #fff; }',
'/* the greeting bar: a slow light passes across it */',
'.season-ribbon { overflow: hidden; }',
'.season-ribbon::after { content: ""; position: absolute; inset: 0; background: linear-gradient(105deg, transparent 35%, rgb(255 255 255 / .22) 50%, transparent 65%); translate: -100% 0; animation: sx-sheen 5.5s ease-in-out infinite; pointer-events: none; }',
'@keyframes sx-sheen { 0%, 55% { translate: -100% 0; } 100% { translate: 100% 0; } }',
'.season-ribbon-icon { animation: sx-pop 2.6s ease-in-out infinite; }',
'.season-blackfriday .season-ribbon span[dir] { animation: sx-neon 2.2s ease-in-out infinite; }',
'@keyframes sx-neon { 0%, 100% { text-shadow: 0 0 0 transparent; } 50% { text-shadow: 0 0 10px rgb(255 212 0 / .8); } }',
'.season-fx canvas { position: absolute; inset: 0; }',
'.season-corners text, .season-tape i { direction: ltr; unicode-bidi: isolate; }',
'/* dark pages: lighter lines, so the drawings stay visible */',
f'{D}.sx-wire {{ stroke: #a9b8a9; }}',
f'{D}.sx-web-line, {D}.sx-web path {{ stroke: #cdb8de; }}',
f'{D}.sx-silk {{ stroke: #cdb8de; }}',
f'{D}.sx-spider-fill {{ fill: #e8dcf2; }} {D}.sx-legs path {{ stroke: #e8dcf2; }}',
f'{D}.sx-tag-fill {{ fill: #ffd400; }} {D}.sx-tag-hole {{ fill: #0b0b0b; }} {D}.sx-tag-big {{ fill: #0b0b0b; }} {D}.sx-tag-small {{ fill: #0b0b0b; }}',
'/* nothing moves when the shopper asked for less movement */',
'@media (prefers-reduced-motion: reduce) { .season-on [class^="sx-"], .season-on [class*=" sx-"], .season-ribbon::after, .season-ribbon-icon { animation: none !important; } }',
'.season-still [class^="sx-"], .season-still [class*=" sx-"], .season-still .season-ribbon::after { animation: none !important; }',
]
open('public/seasonal.css','w').write('\n'.join(css)+'\n')
