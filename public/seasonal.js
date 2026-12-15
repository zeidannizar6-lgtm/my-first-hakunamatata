// Seasonal styles, the live version: draws the decorations as animated pictures (lights that twinkle in turn,
// lanterns that sway, spiders that drop, bunnies that peek) and runs the falling or flying things on one canvas.
// Without this script the plain pictures from seasonal.css still show. Nothing moves when the shopper's device
// asks for less movement or the shop's motion is off.
(() => {
  const b = document.body;
  const kind = (b.className.match(/\bseason-(christmas|easter|ramadan|halloween|blackfriday)\b/) || [])[1];
  if (!kind || window.__seasonLive) return;
  window.__seasonLive = true;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches || b.classList.contains("motion-off");
  const dark = () => document.documentElement.dataset.scheme === "dark" || b.classList.contains("bg-dark");
  const rtl = document.documentElement.dir === "rtl";
  const rnd = (a, z) => a + Math.random() * (z - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  if (still) b.classList.add("season-still");
  // ---------- the live countdown in the Bethlehem night scene ----------
  const cd = document.querySelector("[data-countdown]");
  const clock = cd && cd.querySelector(".bn-clock");
  if (clock) {
    const [y, m, d] = cd.dataset.countdown.split("-").map(Number);
    const target = Date.UTC(y, m - 1, d) - 2 * 3600e3; // midnight in Bethlehem (UTC+2 in winter)
    const two = (n) => String(n).padStart(2, "0");
    const run = () => {
      const left = Math.max(0, target - Date.now());
      const h = Math.floor(left / 3600e3) % 24, mi = Math.floor(left / 60e3) % 60, se = Math.floor(left / 1e3) % 60;
      clock.textContent = `${two(h)}:${two(mi)}:${two(se)}`;
    };
    run(); setInterval(run, 1000);
  }

  // ---------- the decorated band under the header: built to the page's width ----------
  const strip = document.querySelector(".season-strip");
  const STRIPS = {
    christmas(w) {
      const step = 116, n = Math.ceil(w / step) + 1, cols = ["#e63946", "#2a9d8f", "#f4c430", "#3a86ff", "#ff7ab6"];
      let s = "", bulbs = "";
      for (let i = 0; i < n; i++) {
        const x = i * step;
        s += `<path class="sx-wire" d="M${x} 6 Q${x + step / 2} 30 ${x + step} 6"/>`;
        s += `<path class="sx-pine" d="M${x - 12} 6 q12 -7 24 0 q-12 7 -24 0z"/><circle class="sx-berry" cx="${x}" cy="6" r="2.6"/>`;
        for (let k = 1; k <= 3; k++) {
          const t = k / 4, bx = x + step * t, by = 6 + 24 * 2 * t * (1 - t) * 1.05;
          const c = cols[(i * 3 + k) % cols.length];
          bulbs += `<g class="sx-bulb" style="--i:${(i * 3 + k) % 7};--c:${c}" transform="translate(${bx.toFixed(1)} ${by.toFixed(1)})"><rect x="-2.6" y="-2" width="5.2" height="5" rx="1.2" class="sx-cap"/><ellipse cx="0" cy="9" rx="5" ry="7.5" fill="${c}"/><ellipse cx="-1.6" cy="6.4" rx="1.4" ry="2.6" fill="#fff" opacity=".55"/></g>`;
        }
      }
      return [50, s + bulbs];
    },
    ramadan(w) {
      const step = 132, n = Math.ceil(w / step) + 1;
      let s = "";
      for (let i = 0; i < n; i++) {
        const x = i * step;
        s += `<path class="sx-rope" d="M${x} 3 Q${x + step / 2} 15 ${x + step} 3"/>`;
        const len = [14, 26, 18][i % 3], lx = x + step / 2;
        s += `<g transform="translate(${lx} 9)"><g class="sx-lantern" style="--i:${i % 5}"><line y1="0" y2="${len}" class="sx-thread"/>${lantern(len, i % 2 ? "#14213d" : "#c9962f")}</g></g>`;
        s += `<g transform="translate(${x + 22} 8)"><g class="sx-hstar" style="--i:${i % 4}"><line y1="0" y2="10" class="sx-thread"/><path d="M0 10l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7z" class="sx-gold"/></g></g>`;
        s += `<g transform="translate(${x + step - 24} 7)"><line y1="0" y2="9" class="sx-thread"/><path d="M5 9a7 7 0 1 0 4 12.5A5.6 5.6 0 1 1 5 9z" class="sx-gold" transform="translate(-6 0)"/></g>`;
      }
      return [64, s];
    },
    easter(w) {
      const step = 64, n = Math.ceil(w / step) + 1, eggs = ["#f6a8c6", "#9fe0c6", "#c9b5ea", "#ffe08a", "#a8d8ff"];
      let s = `<path class="sx-grass" d="M0 40 ${Array.from({ length: Math.ceil(w / 8) + 2 }, (_, i) => `L${i * 8} ${i % 2 ? 30 + (i * 7) % 6 : 40}`).join(" ")} L${w + 16} 46 L0 46z"/>`;
      for (let i = 0; i < n; i++) {
        const x = i * step + 20, c = eggs[i % eggs.length], d = eggs[(i + 2) % eggs.length];
        if (i % 3 === 2) { s += `<g transform="translate(${x} 30)"><g class="sx-flower" style="--i:${i % 4}">${[0, 72, 144, 216, 288].map((a) => `<ellipse rx="3" ry="5.5" cy="-5" fill="#fff" transform="rotate(${a})"/>`).join("")}<circle r="2.8" fill="#ffc94d"/></g></g>`; continue; }
        s += `<g transform="translate(${x} 26)"><g class="sx-egg" style="--i:${i % 5}"><ellipse rx="9" ry="12" fill="${c}"/>${i % 2 ? `<path d="M-9 -1 l3 -3 3 3 3 -3 3 3 3 -3 3 3" stroke="${d}" stroke-width="2.2" fill="none"/>` : `<circle cx="-3" cy="-4" r="2" fill="${d}"/><circle cx="3.5" cy="1" r="2" fill="${d}"/><circle cx="-2" cy="6" r="2" fill="${d}"/>`}<ellipse cx="-3.5" cy="-5" rx="2" ry="3.4" fill="#fff" opacity=".5"/></g></g>`;
      }
      return [48, s];
    },
    halloween(w) {
      const step = 150, n = Math.ceil(w / step) + 1;
      let s = `<path class="sx-web-line" d="M0 2H${w + 20}"/>`;
      for (let i = 0; i < n; i++) {
        const x = i * step + 40;
        s += `<g transform="translate(${x} 2)"><g class="sx-spider" style="--i:${i % 4}"><line y1="0" y2="20" class="sx-silk"/>${spider()}</g></g>`;
        s += `<g transform="translate(${x + 72} 30)"><g class="sx-pumpkin" style="--i:${i % 3}">${pumpkin(1)}</g></g>`;
      }
      return [52, s];
    },
  };
  function lantern(drop, body) {
    return `<g transform="translate(0 ${drop})"><path d="M-4 0h8l2 4h-12z" class="sx-gold"/><path d="M-7 4h14l3 6-3 13h-14l-3-13z" fill="${body}"/><path d="M-4.5 7h9l1.6 4-1.6 9h-9l-1.6-9z" class="sx-glow"/><path d="M-7 23h14l-3 4h-8z" class="sx-gold"/><path d="M0 27v4" class="sx-thread"/><circle cy="32" r="1.6" class="sx-gold"/></g>`;
  }
  function spider() {
    return `<g transform="translate(0 24)"><g class="sx-spider-body"><g class="sx-legs">${[-1, 1].map((d) => [0, 1, 2, 3].map((k) => `<path d="M${d * 3} ${k * 2 - 2} q${d * 6} ${-4 + k * 2} ${d * 9} ${k * 3 - 1}"/>`).join("")).join("")}</g><ellipse rx="4.2" ry="5" class="sx-spider-fill"/><circle cy="-5.5" r="3" class="sx-spider-fill"/><circle cx="-1.2" cy="-6" r=".8" fill="#ff5a36"/><circle cx="1.2" cy="-6" r=".8" fill="#ff5a36"/></g></g>`;
  }
  function pumpkin(scale) {
    return `<g transform="scale(${scale})"><path d="M0 -12 q2 -6 6 -7" stroke="#3a6b2a" stroke-width="2.4" fill="none" stroke-linecap="round"/><ellipse cx="-6" rx="7" ry="10" fill="#e8700a"/><ellipse cx="6" rx="7" ry="10" fill="#e8700a"/><ellipse rx="7.5" ry="10.5" fill="#f58a1f"/><g class="sx-face"><path d="M-6 -3l3-3 2 3zM6 -3l-3-3-2 3z"/><path d="M-6 3q6 6 12 0l-2 2-2-1-2 2-2-2-2 1z"/></g></g>`;
  }
  const drawStrip = () => {
    if (!strip || !STRIPS[kind]) return;
    const w = Math.max(320, strip.clientWidth || innerWidth);
    const [h, inner] = STRIPS[kind](w);
    strip.innerHTML = `<svg class="sx-svg" width="100%" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMin slice" aria-hidden="true">${inner}</svg>`;
    strip.classList.add("sx-live");
    strip.style.height = `${h}px`;
  };

  // ---------- corner ornaments ----------
  const CORNERS = {
    christmas: `<svg viewBox="0 0 140 150"><line x1="104" y1="0" x2="104" y2="58" class="sx-thread"/><g class="sx-ornament"><circle cx="104" cy="78" r="18" fill="#c8102e"/><rect x="98" y="55" width="12" height="7" rx="2" class="sx-cap"/><path d="M88 74q16 8 32 0" stroke="#f4c430" stroke-width="3" fill="none"/><path d="M87 84q17 7 34 0" stroke="#f4c430" stroke-width="2" fill="none" opacity=".7"/><circle cx="97" cy="70" r="5" fill="#fff" opacity=".45"/></g><g class="sx-holly"><path d="M6 34c22-16 44-6 50 12-20-5-33 4-42 18C10 52 2 46 6 34z" fill="#1f8a4c"/><path d="M50 22c20 5 32 22 28 40-13-13-29-13-42-7 2-13 5-24 14-33z" fill="#146b3a"/><path d="M14 40l34 8M54 30l12 26" stroke="#0f5132" stroke-width="1.4"/><circle cx="46" cy="52" r="7.5" fill="#d7263d"/><circle cx="57" cy="60" r="6.5" fill="#c8102e"/><circle cx="40" cy="62" r="6" fill="#e03b4d"/><circle cx="44" cy="50" r="2" fill="#fff" opacity=".6"/></g></svg>`,
    ramadan: `<svg viewBox="0 0 140 170"><line x1="42" y1="0" x2="42" y2="22" class="sx-thread"/><g class="sx-lantern-big">${lantern(22, "#c9962f").replace('transform="translate(0 22)"', 'transform="translate(42 22) scale(2.6)"')}</g><g class="sx-moon"><circle cx="102" cy="44" r="26" class="sx-moon-glow"/><path d="M114 62a20 20 0 1 1-10-38 15.5 15.5 0 1 0 10 38z" class="sx-gold"/><path d="M120 30l1.6 3.4 3.7.5-2.7 2.6.7 3.7-3.3-1.8-3.3 1.8.7-3.7-2.7-2.6 3.7-.5z" class="sx-gold sx-twinkle"/></g></svg>`,
    easter: `<svg viewBox="0 0 150 140"><g class="sx-bunny"><g class="sx-ear sx-ear-l"><ellipse cx="58" cy="44" rx="10" ry="30" fill="#fff" stroke="#e7d9e3" stroke-width="2"/><ellipse cx="58" cy="46" rx="5" ry="22" fill="#f6a8c6"/></g><g class="sx-ear sx-ear-r"><ellipse cx="86" cy="44" rx="10" ry="30" fill="#fff" stroke="#e7d9e3" stroke-width="2"/><ellipse cx="86" cy="46" rx="5" ry="22" fill="#f6a8c6"/></g><circle cx="72" cy="96" r="30" fill="#fff" stroke="#e7d9e3" stroke-width="2"/><circle cx="62" cy="92" r="3.4" fill="#3b2650"/><circle cx="82" cy="92" r="3.4" fill="#3b2650"/><ellipse cx="72" cy="101" rx="4" ry="3" fill="#f08bb0"/><circle cx="54" cy="104" r="5" fill="#f6a8c6" opacity=".5"/><circle cx="90" cy="104" r="5" fill="#f6a8c6" opacity=".5"/></g><path d="M0 128q40-14 80 0t70 0v12H0z" fill="#7cc49f"/><g class="sx-egg" style="--i:1"><ellipse cx="24" cy="120" rx="12" ry="15" fill="#c9b5ea"/><path d="M12 118h24" stroke="#fff" stroke-width="3"/></g><g class="sx-egg" style="--i:3"><ellipse cx="124" cy="122" rx="11" ry="14" fill="#ffe08a"/><circle cx="120" cy="118" r="2.4" fill="#f6a8c6"/><circle cx="128" cy="124" r="2.4" fill="#f6a8c6"/></g></svg>`,
    halloween: `<svg viewBox="0 0 150 160"><g class="sx-web" fill="none"><path d="M0 0l140 140M0 0l78 150M0 0l150 78M0 0l20 150M0 0l150 20"/><path d="M0 34q15 3 28-7 3 16 21 18-4-15 6-27-16 0-21-18M0 70q30 5 54-14 4 30 38 34-8-30 12-52-30 0-42-38M0 108q46 8 82-22 6 46 56 50-12-46 18-80-46 0-64-56"/></g><g class="sx-drop"><line x1="118" y1="0" x2="118" y2="46" class="sx-silk"/><g transform="translate(118 50) scale(1.6)">${spider()}</g></g><g transform="translate(40 132) scale(1.9)"><g class="sx-pumpkin">${pumpkin(1)}</g></g></svg>`,
    blackfriday: `<svg viewBox="0 0 150 160"><line x1="70" y1="0" x2="70" y2="34" class="sx-thread"/><g class="sx-tag"><path d="M36 34h68l20 26-54 88-54-88z" class="sx-tag-fill"/><circle cx="70" cy="47" r="5" class="sx-tag-hole"/><text x="70" y="88" text-anchor="middle" direction="ltr" unicode-bidi="isolate" class="sx-tag-big">−50%</text><text x="70" y="106" text-anchor="middle" class="sx-tag-small">SALE</text></g></svg>`,
  };
  const corners = document.querySelectorAll(".season-corners span");
  corners.forEach((c, i) => { if (CORNERS[kind]) { c.innerHTML = CORNERS[kind]; c.classList.add("sx-live"); c.style.setProperty("--i", i); } });

  drawStrip();
  let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(drawStrip, 200); }, { passive: true });

  // ---------- one canvas for everything that falls, flies or twinkles ----------
  const box = document.querySelector("[data-season-fx]");
  if (!box || still) return;
  const cv = document.createElement("canvas");
  box.appendChild(cv);
  const g = cv.getContext("2d");
  let W = 0, H = 0, dpr = 1, parts = [], last = performance.now();
  const size = () => { dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + "px"; cv.style.height = H + "px"; g.setTransform(dpr, 0, 0, dpr, 0, 0); };
  size(); addEventListener("resize", size, { passive: true });
  const phone = W < 760;
  const make = {
    christmas: (top) => ({ x: rnd(0, W), y: top ? rnd(-H, 0) : rnd(0, H), z: rnd(0.3, 1), sw: rnd(0, 6.28), big: Math.random() < 0.12 }),
    easter: (top) => ({ x: rnd(0, W), y: top ? rnd(-H, 0) : rnd(0, H), z: rnd(0.4, 1), sw: rnd(0, 6.28), rot: rnd(0, 6.28), spin: rnd(0.6, 1.8), c: pick(["#f9b8cf", "#fde2ee", "#ffffff", "#f6a8c6", "#ffd6e6"]) }),
    ramadan: () => ({ x: rnd(0, W), y: rnd(0, H * 0.7), z: rnd(0.4, 1), ph: rnd(0, 6.28), sp: rnd(0.8, 2.2) }),
    halloween: () => ({ x: rtl ? W + rnd(40, W) : -rnd(40, W), y: rnd(H * 0.08, H * 0.6), z: rnd(0.5, 1), ph: rnd(0, 6.28), dir: rtl ? -1 : 1, bob: rnd(20, 60) }),
    blackfriday: (top) => ({ x: rnd(0, W), y: top ? rnd(-H, 0) : rnd(0, H), z: rnd(0.5, 1), rot: rnd(0, 6.28), spin: rnd(-3, 3), c: pick(["#ffd400", "#ffd400", "#0b0b0b", "#ffffff", "#ff3d3d"]), tag: Math.random() < 0.15 }),
  };
  const N = { christmas: phone ? 55 : 120, easter: phone ? 18 : 34, ramadan: phone ? 26 : 50, halloween: phone ? 4 : 8, blackfriday: phone ? 30 : 60 }[kind];
  parts = Array.from({ length: N }, () => make[kind](false));
  if (kind === "halloween") parts.forEach((p) => { p.x = rnd(0, W); });
  let shoot = null, butterflies = kind === "easter" ? [0, 1].map((i) => ({ t: rnd(0, 100), y: rnd(0.2, 0.55), c: i ? "#c9b5ea" : "#ffb703", s: rnd(0.9, 1.2) })) : [];

  let wind = 0, gust = 0, gustT = 8;
  const blow = (dt) => { gustT -= dt; if (gustT < 0) { gust = rnd(25, 60) * (Math.random() < 0.5 ? -1 : 1); gustT = rnd(9, 18); } gust *= Math.pow(0.55, dt); wind = Math.sin(performance.now() / 7000) * 8 + gust; };
  const snow = (p, dt) => {
    p.y += (18 + 52 * p.z) * dt; p.sw += dt * (0.8 + p.z); p.x += Math.sin(p.sw) * 0.35 * p.z + (6 + wind) * p.z * dt;
    if (p.x > W + 12) p.x = -10; else if (p.x < -12) p.x = W + 10;
    if (p.y > H + 10) Object.assign(p, make.christmas(true), { y: -10 });
    const r = (p.big ? 4.2 : 1.1 + 2.4 * p.z);
    g.globalAlpha = 0.45 + 0.55 * p.z;
    if (p.big) {
      g.strokeStyle = dark() ? "#ffffff" : "#b9d6ef"; g.lineWidth = 1.3;
      g.save(); g.translate(p.x, p.y); g.rotate(p.sw * 0.3);
      for (let k = 0; k < 6; k++) { g.rotate(Math.PI / 3); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, r * 2.2); g.moveTo(0, r * 1.3); g.lineTo(r * 0.7, r * 1.9); g.moveTo(0, r * 1.3); g.lineTo(-r * 0.7, r * 1.9); g.stroke(); }
      g.restore();
    } else {
      g.fillStyle = "#ffffff"; g.shadowColor = dark() ? "rgba(255,255,255,.6)" : "rgba(110,150,190,.75)"; g.shadowBlur = 4;
      g.beginPath(); g.arc(p.x, p.y, r, 0, 6.283); g.fill(); g.shadowBlur = 0;
    }
  };
  const petal = (p, dt) => {
    p.y += (26 + 40 * p.z) * dt; p.sw += dt * 1.3; p.rot += dt * p.spin; p.x += Math.sin(p.sw) * 0.9;
    if (p.y > H + 20) Object.assign(p, make.easter(true), { y: -20 });
    g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.scale(Math.cos(p.rot * 1.7), 1);
    g.globalAlpha = 0.85; g.fillStyle = p.c; g.shadowColor = "rgba(180,90,130,.35)"; g.shadowBlur = 3;
    const s = 5 + 5 * p.z; g.beginPath(); g.moveTo(0, -s); g.bezierCurveTo(s, -s * 0.6, s * 0.6, s, 0, s); g.bezierCurveTo(-s * 0.6, s, -s, -s * 0.6, 0, -s); g.fill();
    g.restore(); g.shadowBlur = 0;
  };
  const butterfly = (f, dt) => {
    f.t += dt * 0.06 * f.s;
    const x = ((f.t % 1.3) - 0.15) * W, y = H * f.y + Math.sin(f.t * 22) * 30, flap = Math.abs(Math.sin(f.t * 160));
    g.save(); g.translate(rtl ? W - x : x, y); g.scale(rtl ? -1 : 1, 1); g.globalAlpha = 0.95;
    g.fillStyle = f.c;
    for (const d of [-1, 1]) { g.save(); g.scale(d * (0.25 + 0.75 * flap), 1); g.beginPath(); g.ellipse(7, -5, 8, 6, 0.5, 0, 6.283); g.ellipse(6, 5, 5.5, 4.5, -0.4, 0, 6.283); g.fill(); g.restore(); }
    g.fillStyle = "#3b2650"; g.fillRect(-1, -7, 2, 14);
    g.restore();
  };
  const star = (p, dt) => {
    p.ph += dt * p.sp;
    const a = Math.max(0, Math.sin(p.ph)), s = (2 + 4 * p.z) * (0.6 + 0.4 * a);
    if (a <= 0.02) { if (Math.random() < 0.01) Object.assign(p, make.ramadan()); return; }
    g.globalAlpha = a * (0.55 + 0.45 * p.z);
    g.fillStyle = "#f3d27a"; g.shadowColor = "rgba(243,210,122,.9)"; g.shadowBlur = 8 * a;
    g.beginPath(); g.moveTo(p.x, p.y - s * 2); g.quadraticCurveTo(p.x, p.y, p.x + s * 2, p.y); g.quadraticCurveTo(p.x, p.y, p.x, p.y + s * 2); g.quadraticCurveTo(p.x, p.y, p.x - s * 2, p.y); g.quadraticCurveTo(p.x, p.y, p.x, p.y - s * 2); g.fill();
    g.shadowBlur = 0;
  };
  const shooting = (dt) => {
    if (!shoot && Math.random() < dt / 7) shoot = { x: rnd(W * 0.2, W * 0.9), y: rnd(10, H * 0.3), life: 1 };
    if (!shoot) return;
    shoot.life -= dt * 1.1; shoot.x -= 520 * dt * (rtl ? -1 : 1); shoot.y += 220 * dt;
    if (shoot.life <= 0) { shoot = null; return; }
    const tail = g.createLinearGradient(shoot.x, shoot.y, shoot.x + 90 * (rtl ? -1 : 1), shoot.y - 38);
    tail.addColorStop(0, `rgba(255,236,170,${shoot.life})`); tail.addColorStop(1, "rgba(255,236,170,0)");
    g.globalAlpha = 1; g.strokeStyle = tail; g.lineWidth = 2.2; g.beginPath(); g.moveTo(shoot.x, shoot.y); g.lineTo(shoot.x + 90 * (rtl ? -1 : 1), shoot.y - 38); g.stroke();
  };
  const bat = (p, dt) => {
    p.x += p.dir * (70 + 70 * p.z) * dt; p.ph += dt * (9 + 4 * p.z);
    if ((p.dir > 0 && p.x > W + 60) || (p.dir < 0 && p.x < -60)) Object.assign(p, make.halloween());
    const y = p.y + Math.sin(p.x / 90) * p.bob, flap = Math.sin(p.ph), s = 9 + 9 * p.z;
    g.save(); g.translate(p.x, y); g.scale(p.dir * s / 10, s / 10); g.globalAlpha = 0.9;
    g.fillStyle = dark() ? "#cdb3ec" : "#2a1638";
    g.beginPath(); g.moveTo(0, 0);
    for (const d of [1, -1]) { g.moveTo(0, 0); g.quadraticCurveTo(d * 6, -6 - flap * 7, d * 16, -2 - flap * 9); g.quadraticCurveTo(d * 12, 2, d * 9, 1); g.quadraticCurveTo(d * 6, 4, d * 3, 2); }
    g.fill(); g.beginPath(); g.ellipse(0, 1, 2.6, 3.6, 0, 0, 6.283); g.fill();
    g.beginPath(); g.moveTo(-2, -2); g.lineTo(-1.2, -5); g.lineTo(0, -2.5); g.lineTo(1.2, -5); g.lineTo(2, -2); g.fill();
    g.restore();
  };
  const confetti = (p, dt) => {
    p.y += (60 + 70 * p.z) * dt; p.rot += p.spin * dt; p.x += Math.sin(p.rot) * 0.6;
    if (p.y > H + 20) Object.assign(p, make.blackfriday(true), { y: -20 });
    g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.scale(1, Math.cos(p.rot * 2)); g.globalAlpha = 0.92;
    if (p.tag) { g.fillStyle = dark() ? "#ffd400" : "#0b0b0b"; g.beginPath(); g.moveTo(-9, -6); g.lineTo(5, -6); g.lineTo(11, 0); g.lineTo(5, 6); g.lineTo(-9, 6); g.fill(); g.fillStyle = dark() ? "#0b0b0b" : "#ffd400"; g.font = "bold 8px system-ui,sans-serif"; g.fillText("%", -5, 3); }
    else { g.fillStyle = p.c === "#ffffff" && !dark() ? "#e7e7e7" : p.c; g.fillRect(-4, -2.5, 8, 5); }
    g.restore();
  };
  const step = { christmas: snow, easter: petal, ramadan: star, halloween: bat, blackfriday: confetti }[kind];
  const frame = (t) => {
    const dt = Math.min(0.05, (t - last) / 1000); last = t;
    if (!document.hidden) {
      g.clearRect(0, 0, W, H);
      if (kind === "christmas") blow(dt);
      for (const p of parts) step(p, dt);
      if (kind === "ramadan") shooting(dt);
      if (kind === "easter") butterflies.forEach((f) => butterfly(f, dt));
      g.globalAlpha = 1;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
})();
