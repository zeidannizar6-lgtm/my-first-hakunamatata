// Control panel helpers: repeatable rows, photo upload/reorder, confirmations.
(() => {
  // add/remove rows (variants, delivery zones)
  document.addEventListener("click", (e) => {
    const add = e.target.closest("[data-add-row]");
    if (add) {
      const scope = add.parentElement;
      const tpl = scope.querySelector("template[data-row-template]");
      const rows = scope.querySelector("[data-rows]");
      rows.appendChild(tpl.content.cloneNode(true));
      const inputs = rows.lastElementChild && rows.lastElementChild.querySelectorAll("input");
      inputs && inputs[0] && inputs[0].focus();
    }
    const rm = e.target.closest("[data-remove-row]");
    if (rm) {
      const rows = rm.closest("[data-rows]");
      const row = rm.closest(".a-vrow");
      if (rows.children.length > 1) row.remove();
      else row.querySelectorAll("input").forEach((i) => { i.value = ""; });
    }
    const cc = e.target.closest("[data-confirm-click]");
    if (cc && !window.confirm(cc.dataset.confirmClick)) e.preventDefault();
  });

  // confirm destructive forms
  document.addEventListener("submit", (e) => {
    const f = e.target.closest("[data-confirm]");
    if (f && !window.confirm(f.dataset.confirm)) e.preventDefault();
  });

  // upload as soon as photos are chosen
  document.querySelectorAll("[data-autosubmit]").forEach((input) => {
    input.addEventListener("change", () => { if (input.files.length) input.form.submit(); });
  });

  // photo color tags save as soon as they change
  document.querySelectorAll("[data-autosubmit-select]").forEach((sel) => {
    sel.addEventListener("change", () => document.getElementById(sel.getAttribute("form")).submit());
  });

  // drag to reorder photos, then save order
  const list = document.querySelector("[data-sortable]");
  if (list) {
    let dragged = null;
    list.addEventListener("dragstart", (e) => { dragged = e.target.closest("li"); dragged.classList.add("dragging"); });
    list.addEventListener("dragend", () => {
      if (!dragged) return;
      dragged.classList.remove("dragging");
      dragged = null;
      list.closest("form").submit();
    });
    list.addEventListener("dragover", (e) => {
      e.preventDefault();
      const over = e.target.closest("li");
      if (!over || over === dragged) return;
      const rect = over.getBoundingClientRect();
      const after = (e.clientX - rect.left) / rect.width > 0.5;
      const rtl = document.dir === "rtl";
      over.parentNode.insertBefore(dragged, after !== rtl ? over.nextSibling : over);
    });
  }
})();

// Sidebar drawer on phones and tablets
(() => {
  const side = document.querySelector("[data-side]");
  if (!side) return;
  const open = () => { side.classList.add("open"); document.body.style.overflow = "hidden"; };
  const close = () => { side.classList.remove("open"); document.body.style.overflow = ""; };
  document.querySelector("[data-side-open]")?.addEventListener("click", open);
  document.querySelector("[data-side-close]")?.addEventListener("click", close);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
})();

// Design editor: live preview while choosing colors, fonts and corners
(() => {
  const form = document.querySelector("[data-design]");
  const prev = form && form.querySelector("[data-preview]");
  if (!prev) return;
  const ar = prev.dataset.lang === "ar";
  const RADII = { sharp: 8, soft: 16, round: 26 };
  const onColor = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? "#141414" : "#ffffff";
  };
  const stack = (name) => { const o = form.querySelector(`select[name="${name}"]`)?.selectedOptions[0]; return o ? o.dataset.stack : ""; };
  const update = () => {
    const v = (n) => form.querySelector(`[name="${n}"]`)?.value;
    const set = (k, val) => val && prev.style.setProperty(k, val);
    set("--p-primary", v("primary")); set("--p-on-primary", onColor(v("primary")));
    set("--p-accent", v("accent")); set("--p-on-accent", onColor(v("accent")));
    set("--p-bg", v("bg")); set("--p-text", v("text"));
    const r = form.querySelector('[name="radius"]:checked')?.value;
    if (r) set("--p-r", RADII[r] + "px");
    const shape = form.querySelector('[name="cardShape"]:checked')?.value;
    if (shape) set("--p-ratio", shape === "square" ? "1" : shape === "tall" ? "2/3" : "4/5");
    set("--p-head", stack(ar ? "fontArHeading" : "fontHeading"));
    set("--p-body", stack(ar ? "fontArBody" : "fontBody"));
    form.querySelectorAll('input[type="color"]').forEach((c) => { const code = c.closest(".a-color")?.querySelector("[data-hex]"); if (code) code.textContent = c.value; });
    const name = v("name");
    if (name) prev.querySelectorAll("[data-p-logo],[data-p-title]").forEach((el) => (el.textContent = name));
  };
  form.addEventListener("input", update);
  form.addEventListener("change", update);
  form.querySelectorAll("[data-preset]").forEach((b) => b.addEventListener("click", () => {
    const p = JSON.parse(b.dataset.preset);
    for (const [k, v] of Object.entries(p)) {
      const radio = form.querySelector(`input[type="radio"][name="${k}"][value="${v}"]`);
      if (radio) { radio.checked = true; continue; }
      const el = form.querySelector(`[name="${k}"]`);
      if (el) el.value = v;
    }
    form.querySelectorAll("[data-preset]").forEach((x) => x.removeAttribute("aria-pressed"));
    b.setAttribute("aria-pressed", "true");
    update();
  }));
})();

// Design editor: move home page sections up and down (the hidden number boxes carry the order)
(() => {
  const list = document.querySelector("[data-sections]");
  if (!list) return;
  const sync = () => {
    const rows = [...list.children];
    rows.forEach((li, i) => {
      li.querySelector("select").value = String(i + 1);
      li.querySelector('[data-move="-1"]').disabled = i === 0;
      li.querySelector('[data-move="1"]').disabled = i === rows.length - 1;
    });
  };
  list.classList.add("has-js");
  list.addEventListener("click", (e) => {
    const b = e.target.closest("[data-move]");
    if (!b) return;
    const li = b.closest("li");
    const to = b.dataset.move === "-1" ? li.previousElementSibling : li.nextElementSibling?.nextElementSibling;
    if (b.dataset.move === "-1" && !to) return;
    list.insertBefore(li, to || null);
    li.classList.add("moved"); setTimeout(() => li.classList.remove("moved"), 600);
    sync();
    const again = li.querySelector(`[data-move="${b.dataset.move}"]`);
    (again.disabled ? li.querySelector("[data-move]:not(:disabled)") : again)?.focus();
  });
  sync();
})();

// Pages editor: highlight the section tab you're looking at
(() => {
  const tabs = document.querySelectorAll('.a-pages .a-tabs a[href^="#"]');
  if (!tabs.length || !("IntersectionObserver" in window)) return;
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      tabs.forEach((t) => (t.getAttribute("href") === "#" + en.target.id ? t.setAttribute("aria-current", "page") : t.removeAttribute("aria-current")));
    });
  }, { rootMargin: "-30% 0px -60% 0px" });
  tabs.forEach((t) => { const s = document.querySelector(t.getAttribute("href")); if (s) io.observe(s); });
})();

// New-order alerts while the panel is open: badge, sound, toast and a system notification
(() => {
  const body = document.body;
  if (!body.hasAttribute("data-pulse") || document.documentElement.classList.contains("in-pv")) return; // the panel inside the phone preview stays quiet
  let known = Number(body.dataset.pulse) || 0;
  const baseTitle = document.title;
  const T = { neu: body.dataset.tNew || "New order", on: body.dataset.tOn || "Alerts on" };
  let audio = null;
  const ding = () => {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.18].forEach((t, i) => {
        const o = audio.createOscillator(), g = audio.createGain();
        o.frequency.value = i ? 1318.5 : 987.8; o.type = "sine";
        g.gain.setValueAtTime(0.0001, audio.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.25, audio.currentTime + t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + t + 0.45);
        o.connect(g).connect(audio.destination); o.start(audio.currentTime + t); o.stop(audio.currentTime + t + 0.5);
      });
    } catch {}
  };
  const toast = (text, href) => {
    const el = document.createElement("a");
    el.className = "a-toast"; el.href = href || "/admin/orders?status=new"; el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.classList.add("out"), 7000); setTimeout(() => el.remove(), 7600);
  };
  const setBadge = (n) => {
    document.title = n ? `(${n}) ${baseTitle}` : baseTitle;
    const link = document.querySelector('.a-nav a[href="/admin/orders"]');
    if (!link) return;
    let em = link.querySelector(".a-badge");
    if (n && !em) { em = document.createElement("em"); em.className = "a-badge"; link.appendChild(em); }
    if (em) { if (n) em.textContent = n; else em.remove(); }
  };
  const check = async () => {
    try {
      const r = await fetch("/admin/api/pulse", { headers: { accept: "application/json" }, credentials: "same-origin" });
      if (!r.ok) return;
      const d = await r.json();
      if (d.newOrders > known && d.latest) {
        const text = `${T.neu} #${d.latest.number} · ${d.latest.name} · ${d.latest.total}`;
        ding(); toast(text, `/admin/orders/${d.latest.id}`);
        if ("Notification" in window && Notification.permission === "granted") {
          const n = new Notification(T.neu, { body: text, tag: "order-" + d.latest.id });
          n.onclick = () => { window.focus(); location.href = `/admin/orders/${d.latest.id}`; };
        }
      }
      known = d.newOrders; setBadge(known);
    } catch {}
  };
  setInterval(check, 20000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
  const btn = document.querySelector("[data-enable-alerts]");
  if (btn) {
    const mark = () => { btn.textContent = T.on; btn.disabled = true; };
    if ("Notification" in window && Notification.permission === "granted") mark();
    btn.addEventListener("click", async () => {
      ding();
      if ("Notification" in window) { const p = await Notification.requestPermission(); if (p === "granted") mark(); }
    });
  }
})();

// WhatsApp Status image: a 1080x1920 picture of the piece with its price, made in the browser and downloaded
(() => {
  document.querySelectorAll("[data-status-card]").forEach((btn) => btn.addEventListener("click", async () => {
    const d = btn.dataset;
    const img = new Image();
    img.src = d.img;
    try { await img.decode(); } catch { return; }
    const W = 1080, H = 1920, c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    g.fillStyle = d.color; g.fillRect(0, 0, W, H);
    // photo in a rounded frame
    const fx = 70, fy = 150, fw = W - 140, fh = Math.round(fw * 1.25), r = 56;
    g.save(); g.beginPath(); g.roundRect(fx, fy, fw, fh, r); g.clip();
    const s = Math.max(fw / img.width, fh / img.height), iw = img.width * s, ih = img.height * s;
    g.drawImage(img, fx + (fw - iw) / 2, fy + (fh - ih) / 2, iw, ih); g.restore();
    const rtl = document.dir === "rtl", x = rtl ? W - 90 : 90;
    g.direction = rtl ? "rtl" : "ltr"; g.textAlign = rtl ? "right" : "left";
    const font = getComputedStyle(document.body).fontFamily;
    const light = (() => { const h = d.color.replace("#", ""); const [R, G, B] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); return 0.299 * R + 0.587 * G + 0.114 * B > 150; })();
    const ink = light ? "#141414" : "#ffffff";
    g.fillStyle = ink; g.globalAlpha = 0.8; g.font = `600 44px ${font}`; g.fillText(d.store, x, 100); g.globalAlpha = 1;
    // price tag
    const tagY = fy + fh - 40;
    g.font = `800 76px ${font}`;
    const tw = g.measureText(d.price).width + 80, tx = rtl ? fx + 40 : fx + fw - tw - 40;
    g.fillStyle = d.accent; g.beginPath(); g.roundRect(tx, tagY - 110, tw, 130, 65); g.fill();
    g.fillStyle = "#fff"; g.textAlign = "center"; g.fillText(d.price, tx + tw / 2, tagY - 20);
    g.textAlign = rtl ? "right" : "left";
    if (d.old) { g.font = `600 44px ${font}`; g.fillStyle = ink; g.globalAlpha = 0.6; const ow = g.measureText(d.old).width, oy = fy + fh + 90; g.fillText(d.old, x, oy); g.fillRect(rtl ? x - ow : x, oy - 15, ow, 4); g.globalAlpha = 1; }
    g.fillStyle = ink; g.font = `700 68px ${font}`;
    const words = d.name.split(" "); let line = "", y = fy + fh + (d.old ? 190 : 130);
    for (const w of words) { const t = line ? line + " " + w : w; if (g.measureText(t).width > W - 180 && line) { g.fillText(line, x, y); line = w; y += 84; } else line = t; }
    g.fillText(line, x, y);
    g.font = `500 40px ${font}`; g.globalAlpha = 0.75; g.fillText(d.url, x, H - 90); g.globalAlpha = 1;
    const a = document.createElement("a");
    a.download = d.file; a.href = c.toDataURL("image/png"); a.click();
  }));
})();

// Reports: tooltips on chart marks (pointer and keyboard), arrow keys across columns, heatmap numbers
(() => {
  const marks = document.querySelectorAll("[data-tip]");
  if (!marks.length) return;
  const tip = document.createElement("div");
  tip.className = "r-tip"; tip.hidden = true; tip.setAttribute("aria-hidden", "true");
  document.body.append(tip);
  const fill = (el) => {
    const parts = el.dataset.tip.split(" · ");
    const value = document.createElement("strong"); value.textContent = parts.slice(1).join(" · ") || parts[0];
    const label = document.createElement("span"); label.textContent = parts.length > 1 ? parts[0] : "";
    tip.replaceChildren(value, label);
  };
  const place = (x, y) => {
    tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)) + "px";
    tip.style.top = (y - h - 12 < 8 ? y + 18 : y - h - 12) + "px";
  };
  const hide = () => { tip.hidden = true; };
  marks.forEach((el) => {
    el.addEventListener("pointermove", (e) => { fill(el); place(e.clientX, e.clientY); });
    el.addEventListener("pointerleave", hide);
    el.addEventListener("focus", () => { fill(el); const r = el.getBoundingClientRect(); place(r.left + r.width / 2, r.top); });
    el.addEventListener("blur", hide);
  });
  addEventListener("scroll", hide, { passive: true });
  document.querySelectorAll("[data-roving]").forEach((group) => group.addEventListener("keydown", (e) => {
    const items = [...group.children];
    const i = items.indexOf(document.activeElement);
    if (i < 0) return;
    const rtl = getComputedStyle(group).direction === "rtl";
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
    const to = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : step ? Math.max(0, Math.min(items.length - 1, i + step)) : -1;
    if (to < 0) return;
    e.preventDefault();
    items.forEach((x, n) => (x.tabIndex = n === to ? 0 : -1));
    items[to].focus();
  }));
  document.querySelectorAll("[data-heat-numbers]").forEach((b) => b.addEventListener("click", () => {
    const table = b.closest(".a-card").querySelector("[data-heat]");
    const on = table.classList.toggle("nums");
    b.setAttribute("aria-pressed", String(on));
  }));
})();

// Operator, new store: show "what to copy" only for copies, and the Look box only for blank stores
(() => {
  const box = document.querySelector("[data-start]");
  if (!box) return;
  const parts = box.querySelector("[data-copy-parts]");
  const look = document.querySelector("[data-look]");
  const sel = box.querySelector('select[name="copyFrom"]');
  const sync = () => {
    const v = box.querySelector('input[name="start"]:checked')?.value ?? "blank";
    if (parts) parts.hidden = v !== "copy";
    if (look) look.hidden = v !== "blank";
  };
  box.addEventListener("change", sync);
  sel?.addEventListener("focus", () => { const r = box.querySelector("[data-copy-radio]"); if (r) { r.checked = true; sync(); } });
  sync();
})();

// Phone preview: switch device size, fit it on the screen, switch shop language
(() => {
  const box = document.querySelector("[data-device-preview]");
  if (!box) return;
  const dev = box.querySelector(".pv-device"), frame = dev.querySelector("iframe"), stage = box.querySelector(".pv-stage");
  const fit = () => {
    const w = +getComputedStyle(dev).getPropertyValue("--w"), h = +getComputedStyle(dev).getPropertyValue("--h");
    const room = stage.clientWidth - 48, tall = Math.max(480, window.innerHeight - 220);
    dev.style.setProperty("--scale", String(Math.min(1, room / (w + 20), tall / (h + 20))));
  };
  box.querySelectorAll("[data-w]").forEach((b) => b.addEventListener("click", () => {
    box.querySelectorAll("[data-w]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    dev.style.setProperty("--w", b.dataset.w); dev.style.setProperty("--h", b.dataset.h);
    dev.dataset.kind = +b.dataset.w > 1000 ? "desktop" : "mobile";
    fit();
  }));
  box.querySelectorAll("[data-lang]").forEach((b) => b.addEventListener("click", () => {
    const u = new URL(frame.src, location.href);
    try { const cur = new URL(frame.contentWindow.location.href); if (cur.origin === u.origin) u.pathname = cur.pathname; } catch {}
    u.searchParams.set("lang", b.dataset.lang);
    frame.src = u.toString();
  }));
  addEventListener("resize", fit);
  fit();
})();

// Operator: the end-date box only for "Set the end date"
(() => {
  const sel = document.querySelector("[data-renew]");
  if (!sel) return;
  const until = sel.form.querySelector("[data-until]");
  const sync = () => { until.hidden = sel.value !== "date"; };
  sel.addEventListener("change", sync); sync();
})();

// Copy buttons
document.addEventListener("click", async (e) => {
  const b = e.target.closest?.("[data-copy-target]");
  if (!b) return;
  const el = document.getElementById(b.dataset.copyTarget);
  try { await navigator.clipboard.writeText(el.textContent.trim()); } catch { const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r); return; }
  const was = b.textContent; b.textContent = b.dataset.done || "Copied"; setTimeout(() => (b.textContent = was), 1800);
});

// In-store sale: search and live total
(() => {
  const f = document.querySelector("[data-sell]");
  if (!f) return;
  const sum = f.querySelector("[data-sell-sum]"), disc = f.querySelector("[data-sell-discount]");
  const calc = () => {
    let t = 0;
    f.querySelectorAll("input[data-price]").forEach((i) => { t += (+i.value || 0) * +i.dataset.price; });
    t = Math.max(0, t - Math.round((parseFloat(disc.value) || 0) * 100));
    sum.textContent = "₪" + (t / 100).toLocaleString("en", { maximumFractionDigits: 2 });
  };
  f.addEventListener("input", calc);
  f.querySelector("[data-sell-search]").addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    f.querySelectorAll(".sell-item").forEach((s) => { s.hidden = !!q && !s.dataset.name.includes(q); });
  });
  calc();
})();

// Ready-made looks: filter by style, and show only the first five until "Show all" is pressed
document.querySelectorAll("[data-look-filter]").forEach((bar) => {
  const grid = document.querySelector(`[data-looks="${bar.dataset.lookFilter}"]`);
  if (!grid) return;
  const ar = document.documentElement.lang === "ar";
  const SHORT = 5;
  let family = "", open = false;
  const more = document.createElement("button");
  more.type = "button"; more.className = "a-btn a-ghost look-more";
  grid.after(more);
  const apply = () => {
    const cards = [...grid.querySelectorAll(".look-card")];
    const match = cards.filter((c) => !family || c.dataset.family === family || c.querySelector("input:checked"));
    cards.forEach((c) => { c.hidden = true; });
    match.forEach((c, i) => { c.hidden = !open && i >= SHORT && !c.querySelector("input:checked"); });
    more.hidden = match.length <= SHORT;
    more.setAttribute("aria-expanded", String(open));
    more.textContent = open ? (ar ? "عرض أقل" : "Show fewer") : (ar ? `عرض الكل (${match.length})` : `Show all (${match.length})`);
  };
  more.addEventListener("click", () => { open = !open; apply(); if (!open) grid.scrollIntoView({ block: "nearest" }); });
  bar.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-family]");
    if (!b) return;
    bar.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    family = b.dataset.family; apply();
  });
  apply();
});

// Before uploading: catch videos over 40 MB and saves over 190 MB here, so nothing typed is lost
document.addEventListener("submit", (e) => {
  const form = e.target;
  if (!(form instanceof HTMLFormElement) || form.enctype !== "multipart/form-data" || form.action.includes("/stores/import")) return;
  const ar = document.documentElement.lang === "ar";
  let total = 0, tooBig = "";
  for (const input of form.querySelectorAll('input[type="file"]')) for (const f of input.files || []) {
    total += f.size;
    if ((/^video\//.test(f.type) || /\.(mp4|mov|webm)$/i.test(f.name)) && f.size > 40 * 1024 * 1024) tooBig = f.name;
  }
  const msg = tooBig ? (ar ? `الفيديو «${tooBig}» أكبر من 40 ميغابايت. اختصره أو صغّره ثم حاول مرة أخرى.` : `The video “${tooBig}” is over 40 MB. Trim or shrink it, then try again.`)
    : total > 190 * 1024 * 1024 ? (ar ? "الملفات المختارة كبيرة جداً لحفظة واحدة. احفظ بعضها أولاً ثم أضف الباقي." : "The files you picked are too big for one save. Save some first, then add the rest.") : "";
  if (!msg) return;
  e.preventDefault();
  let box = form.querySelector(".a-upload-error");
  if (!box) { box = document.createElement("p"); box.className = "a-error a-upload-error"; box.setAttribute("role", "alert"); form.prepend(box); }
  box.textContent = msg;
  box.scrollIntoView({ block: "center" });
}, true);

// Collections: type to find a piece; keep the "picked" number current
(() => {
  for (const box of document.querySelectorAll("[data-filter-list]")) {
    const list = document.getElementById(box.dataset.filterList);
    if (!list) continue;
    box.addEventListener("input", () => {
      const q = box.value.trim().toLowerCase();
      for (const li of list.children) li.hidden = !!q && !li.textContent.toLowerCase().includes(q);
    });
    const count = box.closest("section")?.querySelector("[data-count-checked]");
    if (count) list.addEventListener("change", () => { const n = list.querySelectorAll("input:checked").length; count.textContent = n ? String(n) : ""; });
  }
})();

// Phone preview dock: the shop or this panel on a phone. Open/closed and which one are remembered.
(() => {
  const box = document.querySelector("[data-pv]"), btn = document.querySelector("[data-pv-toggle]");
  if (!box || !btn || document.documentElement.classList.contains("in-pv")) return;
  const frame = box.querySelector("iframe"), phone = box.querySelector(".a-pv-phone"), stage = box.querySelector(".a-pv-stage");
  const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  let mode = get("pvMode") === "panel" ? "panel" : "shop";
  const fit = () => {
    const s = Math.min(1, (stage.clientWidth - 30) / 408, (stage.clientHeight - 30) / 862);
    phone.style.setProperty("--scale", String(Math.max(.4, s)));
  };
  const isPanel = (p) => p.startsWith("/admin");
  const src = (lang) => {
    let u;
    if (mode === "panel") u = new URL(location.pathname + location.search, location.href); // the page you're on
    else {
      u = new URL(get("pvPath") || frame.dataset.src, location.href);
      if (u.origin !== location.origin || isPanel(u.pathname)) u = new URL(frame.dataset.src, location.href);
    }
    u.searchParams.delete("ok");
    if (lang) u.searchParams.set("lang", lang);
    return u.pathname + u.search;
  };
  const setMode = (m) => {
    mode = m; put("pvMode", m);
    box.querySelectorAll("[data-pv-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pvMode === m)));
  };
  const show = (open, keep = true) => {
    box.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("pv-open", open);
    if (keep) put("pvOpen", open ? "1" : "0");
    if (open) { if (!frame.getAttribute("src")) frame.src = src(); requestAnimationFrame(fit); }
  };
  frame.addEventListener("load", () => {
    try {
      const w = frame.contentWindow.location;
      if (w.origin === location.origin && !isPanel(w.pathname)) { const q = new URLSearchParams(w.search); q.delete("hero"); q.delete("pv"); put("pvPath", w.pathname + (q.size ? "?" + q : "")); }
    } catch {}
  });
  setMode(mode);
  btn.addEventListener("click", () => show(box.hidden));
  box.querySelector("[data-pv-close]").addEventListener("click", () => show(false));
  box.querySelectorAll("[data-pv-mode]").forEach((b) => b.addEventListener("click", () => { setMode(b.dataset.pvMode); frame.src = src(); }));
  box.querySelector("[data-pv-reload]").addEventListener("click", () => { try { frame.contentWindow.location.reload(); } catch { frame.src = src(); } });
  box.querySelectorAll("[data-pv-lang]").forEach((b) => b.addEventListener("click", () => { frame.src = src(b.dataset.pvLang); }));
  // Design page: every change shows in the phone straight away, before saving
  const designForm = document.querySelector('form[action="/admin/design"]');
  if (designForm) {
    let timer = 0, seq = 0;
    const send = async () => {
      const mine = ++seq;
      const fd = new FormData(designForm);
      for (const [k, v] of [...fd.entries()]) if (v instanceof File) fd.delete(k); // photos are only sent when you save
      fd.delete("blockAction");
      try {
        const r = await fetch("/admin/design/preview", { method: "POST", body: fd, credentials: "same-origin", headers: { accept: "application/json" } });
        if (!r.ok || mine !== seq) return;
        const { token } = await r.json();
        if (mode !== "shop") setMode("shop");
        if (box.hidden) show(true, false);
        const u = new URL(src(), location.href);
        u.searchParams.set("pv", token);
        frame.src = u.pathname + u.search;
      } catch {}
    };
    const later = (e) => { if (e.target.type === "file") return; clearTimeout(timer); timer = setTimeout(send, e.type === "change" ? 120 : 450); };
    designForm.addEventListener("input", later);
    designForm.addEventListener("change", later);
    designForm.addEventListener("submit", () => { seq++; clearTimeout(timer); });
  }
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !box.hidden && innerWidth < 1180) show(false); });
  addEventListener("resize", fit);
  const saved = get("pvOpen");
  show(saved === "1" || (saved === null && box.dataset.auto === "1" && innerWidth >= 1180), false);
})();

// Long choice lists: show the first few (plus the chosen one) until "Show all" is pressed
document.querySelectorAll("[data-more]").forEach((list) => {
  const n = Number(list.dataset.more) || 9;
  const items = [...list.children];
  if (items.length <= n) return;
  const ar = document.documentElement.lang === "ar";
  let open = false;
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "a-btn a-ghost more-btn";
  list.after(btn);
  const apply = () => {
    items.forEach((c, i) => { c.hidden = !open && i >= n && !c.querySelector("input:checked"); });
    btn.setAttribute("aria-expanded", String(open));
    btn.textContent = open ? (ar ? "عرض أقل" : "Show fewer") : (ar ? `عرض الكل (${items.length})` : `Show all (${items.length})`);
  };
  btn.addEventListener("click", () => { open = !open; apply(); if (!open) list.scrollIntoView({ block: "nearest" }); });
  apply();
});
