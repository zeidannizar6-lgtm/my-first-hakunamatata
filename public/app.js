// Storefront client: cart, drawers, product picker, gallery. No dependencies.
// The shop owner can turn animation down (Design → Animation); visitors can too, in their device settings.
const noMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.body.classList.contains("motion-off");
(() => {
  const body = document.body;
  const slug = body.dataset.store;
  const KEY = `cart:${slug}`;
  let T = {};
  try { T = JSON.parse(document.getElementById("i18n").textContent); } catch {}

  // ---------- cart storage ----------
  function readCart() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || "[]");
      return Array.isArray(v) ? v.filter((l) => Number.isInteger(l.variantId) && l.qty > 0) : [];
    } catch { return []; }
  }
  function writeCart(lines) {
    try { localStorage.setItem(KEY, JSON.stringify(lines)); } catch {}
    updateCount(true);
  }
  function addToCart(variantId, qty = 1) {
    const lines = readCart();
    const line = lines.find((l) => l.variantId === variantId);
    if (line) line.qty = Math.min(line.qty + qty, 20);
    else lines.push({ variantId, qty });
    writeCart(lines);
  }
  function setQty(variantId, qty) {
    let lines = readCart();
    if (qty <= 0) lines = lines.filter((l) => l.variantId !== variantId);
    else lines.forEach((l) => { if (l.variantId === variantId) l.qty = Math.min(qty, 20); });
    writeCart(lines);
  }
  function updateCount(bump) {
    const n = readCart().reduce((s, l) => s + l.qty, 0);
    document.querySelectorAll("[data-cart-count]").forEach((el) => {
      el.textContent = n;
      el.hidden = n === 0;
      if (bump && n) { el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump"); }
    });
  }
  window.storeCart = { readCart, writeCart, addToCart, setQty, clear: () => writeCart([]) };

  // ---------- sheets ----------
  let lastFocus = null;
  function openSheet(id) {
    const sheet = document.getElementById(id);
    if (!sheet) return;
    lastFocus = document.activeElement;
    window.storeHeader && window.storeHeader.close && window.storeHeader.close();
    sheet.hidden = false;
    body.classList.add("locked");
    requestAnimationFrame(() => sheet.classList.add("open"));
    document.querySelectorAll(`[aria-controls="${id}"]`).forEach((b) => b.setAttribute("aria-expanded", "true"));
    const focusable = sheet.querySelector("[data-close]");
    focusable && focusable.focus();
    if (id === "cart") renderCart();
  }
  function closeSheet(sheet) {
    sheet.classList.remove("open");
    body.classList.remove("locked");
    document.querySelectorAll(`[aria-controls="${sheet.id}"]`).forEach((b) => b.setAttribute("aria-expanded", "false"));
    const done = () => { sheet.hidden = true; };
    const reduce = noMotion();
    reduce ? done() : setTimeout(done, 320);
    lastFocus && lastFocus.focus && lastFocus.focus();
  }
  document.addEventListener("click", (e) => {
    const opener = e.target.closest("[data-open]");
    if (opener) { e.preventDefault(); openSheet(opener.dataset.open); return; }
    const closer = e.target.closest("[data-close]");
    if (closer) { closeSheet(closer.closest(".sheet")); return; }
    if (e.target.classList && e.target.classList.contains("sheet")) closeSheet(e.target);
  });
  document.addEventListener("keydown", (e) => {
    const open = document.querySelector(".sheet.open");
    if (!open) return;
    if (e.key === "Escape") closeSheet(open);
    if (e.key === "Tab") {
      const els = [...open.querySelectorAll("a[href],button:not([disabled]),input,select,textarea")].filter((el) => el.offsetParent !== null);
      if (!els.length) return;
      const first = els[0], last = els[els.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  // ---------- toast ----------
  let toastTimer;
  function toast(msg) {
    const el = document.querySelector("[data-toast]");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2400);
  }

  // ---------- cart rendering ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  async function preview(code, extra = {}) {
    const items = readCart();
    if (!items.length) return { lines: [], subtotalText: "", count: 0 };
    const res = await fetch("/cart/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items, locale: body.dataset.locale, code: code || "", ...extra }) });
    if (!res.ok) throw new Error("preview failed");
    return res.json();
  }
  const skeleton = (n) => `<div class="sk-lines" aria-hidden="true">${Array.from({ length: Math.min(Math.max(n, 1), 4) }, () => `<div class="sk-row"><span class="sk sk-img"></span><span><span class="sk"></span><span class="sk"></span></span></div>`).join("")}</div>`;
  async function renderCart() {
    const boxes = document.querySelectorAll("[data-cart-body]");
    if (!boxes.length) return;
    const items = readCart();
    boxes.forEach((box) => { if (items.length && !box.querySelector(".cart-line")) box.innerHTML = skeleton(items.length); });
    let data;
    try { data = await preview(); } catch {
      // the connection failed: keep the bag as it is and offer to try again (never empty it)
      boxes.forEach((box) => { box.innerHTML = `<div class="load-error" data-cart-error><p>${esc(T.loadError)}</p><button type="button" class="btn btn-ghost" data-cart-retry>${esc(T.retry)}</button></div>`; });
      document.querySelectorAll("[data-cart-retry]").forEach((b) => b.addEventListener("click", renderCart));
      return;
    }
    // drop lines the server no longer knows
    const known = new Set(data.lines.map((l) => l.variantId));
    const cleaned = readCart().filter((l) => known.has(l.variantId));
    if (cleaned.length !== readCart().length) writeCart(cleaned);
    if (!data.lines.length) {
      boxes.forEach((box) => { box.innerHTML = `<div class="cart-empty"><p>${esc(T.empty)}</p><a class="btn btn-ghost" href="/store">${esc(T.continue)}</a></div>`; });
      return;
    }
    const markup =
      data.lines.map((l) => `
        <div class="cart-line" data-variant="${l.variantId}">
          <a href="${esc(l.url)}">${l.image ? `<img src="${esc(l.image)}" alt="" loading="lazy">` : `<span class="ph"></span>`}</a>
          <div>
            <h3><a href="${esc(l.url)}">${esc(l.name)}</a></h3>
            <p class="meta">${[l.size, l.color].filter(Boolean).map(esc).join(" / ")}</p>
            ${l.available ? `<div class="qty" role="group" aria-label="${esc(T.qty)}">
              <button type="button" data-qty="-1" aria-label="-">−</button><output>${l.qty}</output>
              <button type="button" data-qty="1" aria-label="+" ${l.qty >= l.maxQty ? "disabled" : ""}>+</button></div>`
            : `<p class="gone">${esc(T.unavailable)}</p>`}
          </div>
          <div><span class="price">${esc(l.lineTotalText)}</span><button type="button" class="remove" data-remove>${esc(T.remove)}</button></div>
        </div>`).join("") +
      `<div class="cart-summary"><div class="row"><span>${esc(T.subtotal)}</span><span>${esc(data.subtotalText)}</span></div>
        <p class="note">${esc(T.note)}</p>
        <a class="btn btn-block" href="/checkout">${esc(T.checkout)}</a></div>`;
    boxes.forEach((box) => { box.innerHTML = markup; });
  }
  document.addEventListener("click", (e) => {
    const line = e.target.closest(".cart-line");
    if (!line) return;
    const id = Number(line.dataset.variant);
    const cur = (readCart().find((l) => l.variantId === id) || { qty: 0 }).qty;
    if (e.target.closest("[data-remove]")) { setQty(id, 0); renderCart(); }
    const q = e.target.closest("[data-qty]");
    if (q) { setQty(id, cur + Number(q.dataset.qty)); renderCart(); }
  });
  if (document.querySelector(".cart-page [data-cart-body]")) renderCart();

  // ---------- product page ----------
  const form = document.querySelector("[data-add-form]");
  if (form) {
    const variants = JSON.parse(document.getElementById("variants").textContent);
    const btn = form.querySelector("[data-add]");
    const note = form.querySelector("[data-stock-note]");
    const sizes = [...new Set(variants.map((v) => v.size))];
    const colors = [...new Set(variants.map((v) => v.color))];
    const selected = () => {
      const size = (form.querySelector('input[name="size"]:checked') || {}).value ?? (sizes.length === 1 ? sizes[0] : null);
      const color = (form.querySelector('input[name="color"]:checked') || {}).value ?? (colors.length === 1 ? colors[0] : null);
      return variants.find((v) => v.size === size && v.color === color) || null;
    };
    // in stock for this size and colour (null = any)
    const has = (size, color) => variants.some((v) => (size == null || v.size === size) && (color == null || v.color === color) && v.stock > 0);
    const picked = (name) => { const i = form.querySelector(`input[type="radio"][name="${name}"]:checked`); return i ? i.value : null; };
    const sync = () => {
      const size = picked("size"), color = picked("color");
      // sold out in every combination: disabled. Only missing with the current choice: marked, still clickable.
      form.querySelectorAll('input[type="radio"][name="size"]').forEach((i) => {
        i.disabled = !has(i.value, null);
        i.closest("label")?.classList.toggle("is-out", !i.disabled && color != null && !has(i.value, color));
      });
      form.querySelectorAll('input[type="radio"][name="color"]').forEach((i) => {
        i.disabled = !has(null, i.value);
        i.closest("label")?.classList.toggle("is-out", !i.disabled && size != null && !has(size, i.value));
      });
      const v = selected();
      // the button only greys out when nothing at all is left; otherwise a tap explains what's missing
      btn.disabled = !variants.some((x) => x.stock > 0);
      note.textContent = v && v.stock > 0 && v.stock <= 3 ? v.lowText : "";
    };
    const showColorPhoto = (value) => {
      const img = value != null && document.querySelector(`.gallery-track img[data-color="${CSS.escape(value)}"]`);
      if (img) img.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest", inline: "center" });
    };
    form.addEventListener("change", (e) => {
      const name = e.target.name;
      const before = picked("color");
      if (name === "size" || name === "color") {
        const other = name === "size" ? "color" : "size";
        const cur = picked(other), val = e.target.value;
        const ok = name === "size" ? has(val, cur) : has(cur, val);
        if (cur != null && !ok) {
          // switch the other choice to one that's in stock with this one, and say so
          const alt = [...form.querySelectorAll(`input[type="radio"][name="${other}"]`)].find((i) => (name === "size" ? has(val, i.value) : has(i.value, val)));
          if (alt) { alt.checked = true; toast((T.switched || "{x}").replace("{x}", alt.closest("label").textContent.trim())); }
        }
      }
      sync();
      if (name === "color" || picked("color") !== before) showColorPhoto(picked("color"));
    });
    sync();
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const v = selected();
      if (!v) {
        const needSize = sizes.length > 1 && !form.querySelector('input[name="size"]:checked');
        toast(needSize ? T.chooseSize : T.chooseColor);
        return;
      }
      if (v.stock <= 0) { toast(T.comboOut || T.chooseSize); return; }
      addToCart(v.id, 1);
      toast(T.added);
      const tag = document.querySelector(".product .tag");
      if (tag) { tag.classList.remove("swing"); void tag.offsetWidth; tag.classList.add("swing"); }
      flyToBag(() => openSheet("cart"));
    });
  }

  // gallery dots
  const track = document.querySelector(".gallery-track");
  const dots = document.querySelectorAll(".gallery-dots button");
  if (track && dots.length) {
    dots.forEach((d, i) => d.addEventListener("click", () => track.children[i].scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" })));
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          const i = [...track.children].indexOf(en.target);
          dots.forEach((d, j) => d.setAttribute("aria-current", String(i === j)));
        }
      });
    }, { root: track, threshold: 0.6 });
    [...track.children].forEach((c) => io.observe(c));
  }

  // checkout: send cart with the form
  const checkout = document.querySelector("[data-checkout-form]");
  if (checkout) {
    const hidden = checkout.querySelector('input[name="items"]');
    if (hidden.value === "[]" || !hidden.value) hidden.value = JSON.stringify(readCart());
    checkout.addEventListener("submit", () => { hidden.value = JSON.stringify(readCart()); });
    const box = document.querySelector("[data-checkout-summary]");
    const zone = checkout.querySelector("[data-zone]");
    let subtotal = 0, sub = null, discount = 0, creditOff = 0;
    const useCredits = checkout.querySelector("[data-use-credits]"), phoneInput = checkout.querySelector('input[name="phone"]');
    const creditExtra = () => (useCredits?.checked ? { useCredits: true, phone: phoneInput.value } : {});
    const fmt = (agorot) => "₪" + (agorot % 100 === 0 ? agorot / 100 : (agorot / 100).toFixed(2));
    // reserving to try in the shop: no address, no delivery fee, pick how many days
    const delivery = checkout.querySelector("[data-delivery-only]"), holdBox = checkout.querySelector("[data-hold-days]");
    const reserving = () => checkout.querySelector('[data-pay]:checked')?.value === "reserve";
    const payChange = () => {
      const r = reserving();
      if (delivery) { delivery.hidden = r; delivery.querySelectorAll("input, select").forEach((el) => { el.disabled = r; }); }
      if (holdBox) holdBox.hidden = !r;
      const feeLine = box.querySelector("[data-fee]")?.closest(".sum-line"); if (feeLine) feeLine.hidden = r;
      const creditOpt = checkout.querySelector(".credit-opt"); if (creditOpt) { creditOpt.hidden = r; if (r && useCredits?.checked) { useCredits.checked = false; applyCode(); } }
      sync();
    };
    checkout.querySelectorAll("[data-pay]").forEach((el) => el.addEventListener("change", payChange));
    const sync = () => {
      const opt = zone.selectedOptions[0];
      const fee = reserving() ? 0 : opt && opt.dataset.fee ? Number(opt.dataset.fee) : null;
      box.querySelector("[data-fee]").textContent = fee == null ? "—" : opt && !reserving() ? opt.dataset.feeText : fmt(0);
      if (sub != null) box.querySelector("[data-total]").textContent = fmt(subtotal - discount - creditOff + (fee || 0));
    };
    const codeInput = checkout.querySelector("[data-code]"), codeMsg = checkout.querySelector("[data-code-msg]");
    const applyCode = async () => {
      const code = codeInput.value.trim();
      const data = await preview(code, creditExtra()).catch(() => null);
      if (!data) return;
      discount = data.discount || 0;
      creditOff = data.creditDiscount || 0;
      const cl = box.querySelector("[data-credit-line]");
      if (cl) { cl.hidden = !creditOff; box.querySelector("[data-credit]").textContent = data.creditText || ""; }
      const cm = checkout.querySelector("[data-credit-msg]");
      if (cm) cm.textContent = useCredits?.checked && phoneInput.value.trim().length >= 9 ? (creditOff ? data.creditText : T.noCredits || "") : "";
      const line = box.querySelector("[data-discount-line]");
      line.hidden = !discount;
      box.querySelector("[data-discount]").textContent = data.discountText || "";
      codeMsg.textContent = !code ? "" : data.codeOk ? T.codeOk.replace("{pct}", data.percent) : T.codeBad;
      codeMsg.className = "help " + (!code ? "" : data.codeOk ? "ok" : "bad");
      codeInput.setAttribute("aria-invalid", String(!!code && !data.codeOk));
      sync();
    };
    checkout.querySelector("[data-apply-code]").addEventListener("click", applyCode);
    codeInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); applyCode(); } });
    if (codeInput.value) applyCode();
    zone.addEventListener("change", sync);
    if (reserving()) payChange();
    useCredits?.addEventListener("change", applyCode);
    phoneInput?.addEventListener("change", () => { if (useCredits?.checked) applyCode(); });
    preview().then((data) => {
      if (!data.lines.length) { location.href = "/cart"; return; }
      subtotal = data.subtotal; sub = data.subtotalText;
      box.querySelector("[data-summary-lines]").innerHTML = data.lines.filter((l) => l.available)
        .map((l) => `<div class="sum-line"><span>${esc(l.name)} ×${l.qty}</span><span>${esc(l.lineTotalText)}</span></div>`).join("");
      box.querySelector("[data-subtotal]").textContent = sub;
      sync();
    }).catch(() => {
      box.querySelector("[data-summary-lines]").innerHTML = `<p class="load-error">${esc(T.loadError)}</p>`;
    });
  }
  // confirmation: clear cart
  if (document.querySelector("[data-order-placed]")) writeCart([]);

  // ---------- motion ----------
  const reduce = noMotion();
  // stagger items inside a group unless they set their own --i
  document.querySelectorAll("[data-reveal-group]").forEach((g) => {
    // stagger by position in the row, so long grids don't make later cards wait
    g.querySelectorAll(":scope > [data-reveal]").forEach((el, i) => { if (!el.style.getPropertyValue("--i")) el.style.setProperty("--i", i % 4); });
  });
  const revealEls = document.querySelectorAll("[data-reveal]");
  document.documentElement.classList.add("motion-ready");
  if (!("IntersectionObserver" in window) || reduce) {
    revealEls.forEach((el) => el.classList.add("in"));
  } else {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    revealEls.forEach((el) => io.observe(el));
  }

  // ---------- header ----------
  // Lifts into a floating bar once you scroll. Going down it slips away, going up it comes back.
  // Movement is added up in one direction, so slow scrolling and trackpads behave like a flick.
  const header = document.querySelector("[data-header]");
  const parallax = [...document.querySelectorAll("[data-parallax]")];
  let lastY = Math.max(0, scrollY), travel = 0, ticking = false;
  const keyboardInHeader = () => { try { return !!header.querySelector(":focus-visible"); } catch { return false; } };
  const headerBusy = () => document.querySelector(".sheet.open") || header.classList.contains("panel-open") || keyboardInHeader();
  function showHeader() { if (header) { header.classList.remove("hide"); travel = 0; } }
  window.storeHeader = { show: showHeader };
  function onScroll() {
    const max = Math.max(0, document.documentElement.scrollHeight - innerHeight);
    const y = Math.min(Math.max(scrollY, 0), max); // ignore the iPhone bounce past either end
    if (header) {
      header.classList.toggle("scrolled", y > 24);
      const d = y - lastY;
      if (y < 160 || headerBusy()) showHeader();
      else if (d) {
        travel = (d > 0) === (travel > 0) ? travel + d : d;
        if (travel > 14) header.classList.add("hide");
        else if (travel < -10) header.classList.remove("hide");
      }
    }
    if (!reduce && !body.classList.contains("motion-calm")) {
      parallax.forEach((img) => {
        const r = img.parentElement.getBoundingClientRect();
        if (r.bottom < 0 || r.top > innerHeight) return;
        const p = (r.top + r.height / 2 - innerHeight / 2) / innerHeight; // -1..1
        img.style.transform = `translate3d(0, ${(-p * 9 - 9).toFixed(2)}%, 0)`;
      });
    }
    lastY = y; ticking = false;
  }
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  header && header.addEventListener("focusin", showHeader);
  onScroll();

  // ---------- header panels: the Store menu and search ----------
  const mega = document.querySelector("[data-mega]");
  const megaRoot = document.querySelector("[data-mega-root]");
  const megaBtn = document.querySelector("[data-mega-toggle]");
  const searchPanel = document.querySelector("[data-search-panel]");
  const hoverable = matchMedia("(hover: hover) and (pointer: fine)");
  let openPanel = null, panelOpener = null, hoverTimer = 0, byHover = false;
  function setPanel(panel, opener) {
    if (openPanel === panel) return;
    if (openPanel) {
      openPanel.hidden = true;
      openPanel.classList.remove("is-open");
      document.querySelectorAll(`[aria-controls="${openPanel.id}"]`).forEach((b) => b.setAttribute("aria-expanded", "false"));
    }
    openPanel = panel; panelOpener = opener || null;
    if (header) header.classList.toggle("panel-open", !!panel);
    if (!panel) return;
    showHeader();
    panel.hidden = false;
    panel.classList.add("is-open");
    document.querySelectorAll(`[aria-controls="${panel.id}"]`).forEach((b) => b.setAttribute("aria-expanded", "true"));
  }
  function closePanel(giveFocusBack) {
    const opener = panelOpener;
    clearTimeout(hoverTimer); byHover = false;
    setPanel(null);
    if (giveFocusBack && opener && opener.offsetParent !== null) opener.focus();
  }
  window.storeHeader.close = () => closePanel(false);
  if (mega && megaRoot && megaBtn) {
    const later = (fn, ms) => { clearTimeout(hoverTimer); hoverTimer = setTimeout(fn, ms); };
    const enter = () => { if (hoverable.matches && openPanel !== searchPanel) later(() => { if (openPanel !== mega) { setPanel(mega, megaBtn); byHover = true; } }, 90); };
    const leave = () => { if (hoverable.matches && byHover) later(() => { if (openPanel === mega) closePanel(false); }, 240); };
    megaRoot.addEventListener("pointerenter", enter);
    megaRoot.addEventListener("pointerleave", leave);
    mega.addEventListener("pointerenter", () => clearTimeout(hoverTimer));
    mega.addEventListener("pointerleave", leave);
    megaBtn.addEventListener("click", (e) => {
      clearTimeout(hoverTimer);
      if (openPanel === mega && byHover) { byHover = false; return; } // opened by hovering: a click keeps it open
      if (openPanel === mega) { closePanel(false); return; }
      setPanel(mega, megaBtn); byHover = false;
      if (e.detail === 0) mega.querySelector("a").focus(); // opened from the keyboard: go into the menu
    });
    // keyboard: the menu behaves as if it sat right after the arrow button
    megaBtn.addEventListener("keydown", (e) => {
      if (e.key === "Tab" && !e.shiftKey && openPanel === mega) { e.preventDefault(); mega.querySelector("a").focus(); }
    });
    mega.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      const links = [...mega.querySelectorAll("a")];
      if (e.shiftKey && document.activeElement === links[0]) { e.preventDefault(); megaBtn.focus(); }
      else if (!e.shiftKey && document.activeElement === links[links.length - 1]) {
        e.preventDefault();
        const items = [...header.querySelectorAll(".main-nav a, .bar-actions a, .bar-actions button")].filter((el) => el.offsetParent !== null);
        const next = items[items.indexOf(megaRoot.querySelector("a")) + 1];
        closePanel(false);
        next && next.focus();
      }
    });
    megaRoot.addEventListener("focusout", (e) => { if (openPanel === mega && !mega.contains(e.relatedTarget) && !megaRoot.contains(e.relatedTarget)) closePanel(false); });
    mega.addEventListener("focusout", (e) => { if (openPanel === mega && e.relatedTarget && !mega.contains(e.relatedTarget) && !megaRoot.contains(e.relatedTarget)) closePanel(false); });
  }
  if (searchPanel) {
    const input = searchPanel.querySelector("input");
    document.querySelectorAll("[data-open-search]").forEach((b) => b.addEventListener("click", (e) => {
      e.preventDefault();
      if (openPanel === searchPanel) { closePanel(true); return; }
      setPanel(searchPanel, b);
      input.focus({ preventScroll: true }); // in the tap itself, so phones open the keyboard
    }));
    searchPanel.querySelector("[data-close-search]")?.addEventListener("click", () => closePanel(true));
  }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && openPanel) { e.stopPropagation(); closePanel(true); } });
  document.addEventListener("pointerdown", (e) => { if (openPanel && header && !header.contains(e.target) && !e.target.closest("[data-open-search]")) closePanel(false); });

  // ---------- nav highlight that glides to the link under the pointer ----------
  const nav = document.querySelector(".main-nav");
  if (nav) {
    const place = (el) => {
      if (!el) { nav.classList.remove("ink-on"); return; }
      nav.style.setProperty("--ink-x", el.offsetLeft + "px");
      nav.style.setProperty("--ink-w", el.offsetWidth + "px");
      nav.classList.add("ink-on");
      requestAnimationFrame(() => nav.classList.add("ink-ready"));
    };
    nav.querySelectorAll(":scope > a, :scope > .nav-store").forEach((el) => {
      el.addEventListener("pointerenter", () => place(el));
      el.addEventListener("focusin", () => place(el));
    });
    nav.addEventListener("pointerleave", () => { if (!nav.contains(document.activeElement)) place(null); });
    nav.addEventListener("focusout", (e) => { if (!nav.contains(e.relatedTarget)) place(null); });
  }

  // ---------- messages bar: one message at a time ----------
  const rotator = document.querySelector("[data-rotator]");
  if (rotator && rotator.children.length > 1) {
    const items = [...rotator.children];
    const bar = rotator.closest(".announce");
    const toggle = bar.querySelector("[data-rotator-toggle]");
    let at = 0, paused = false, holding = false;
    setInterval(() => {
      if (paused || holding || document.hidden) return;
      const prev = items[at];
      at = (at + 1) % items.length;
      prev.classList.replace("is-on", "is-out");
      setTimeout(() => prev.classList.remove("is-out"), 800);
      items[at].classList.add("is-on");
    }, 4500);
    bar.addEventListener("pointerenter", () => (holding = true));
    bar.addEventListener("pointerleave", () => (holding = false));
    toggle && toggle.addEventListener("click", () => { paused = !paused; toggle.setAttribute("aria-pressed", String(paused)); });
  }

  // ---------- footer: the shop's name fills the width and rises into view ----------
  const mark = document.querySelector("[data-wordmark]");
  if (mark) {
    const line = mark.querySelector(".wm-line");
    const fit = () => {
      line.style.removeProperty("--wm-size");
      const cs = getComputedStyle(mark);
      const room = mark.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const size = parseFloat(getComputedStyle(line).fontSize);
      if (line.offsetWidth > 0 && room > 0) line.style.setProperty("--wm-size", Math.min((size * room) / line.offsetWidth, 230).toFixed(1) + "px");
    };
    fit();
    document.fonts && document.fonts.ready.then(fit);
    let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(fit, 150); });
    if (reduce || !("IntersectionObserver" in window)) mark.classList.add("in");
    else {
      const seen = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { mark.classList.add("in"); seen.disconnect(); } }, { threshold: 0.4 });
      seen.observe(mark);
    }
  }
  document.querySelector("[data-to-top]")?.addEventListener("click", () => {
    scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    document.querySelector(".site-header .logo")?.focus({ preventScroll: true });
  });

  // new-arrivals rail buttons
  const rail = document.querySelector("[data-rail]");
  if (rail) {
    const step = () => (rail.querySelector(".rail-item")?.getBoundingClientRect().width || 300) + 16;
    const dir = document.documentElement.dir === "rtl" ? -1 : 1;
    document.querySelector("[data-rail-next]")?.addEventListener("click", () => rail.scrollBy({ left: step() * dir, behavior: reduce ? "auto" : "smooth" }));
    document.querySelector("[data-rail-prev]")?.addEventListener("click", () => rail.scrollBy({ left: -step() * dir, behavior: reduce ? "auto" : "smooth" }));
  }

  // smooth photo hand-off from a product card to its page (View Transitions, where supported)
  document.addEventListener("click", (e) => {
    const card = e.target.closest("a.card");
    if (!card || e.metaKey || e.ctrlKey || !("startViewTransition" in document)) return;
    document.querySelectorAll("[style*='product-hero']").forEach((el) => (el.style.viewTransitionName = ""));
    // only one element may carry the name: drop the product page's own photo name when leaving via a related card
    document.querySelectorAll(".gallery-track img").forEach((el) => (el.style.viewTransitionName = "none"));
    const img = card.querySelector(".card-media img");
    if (img) img.style.viewTransitionName = "product-hero";
  });
  addEventListener("pageshow", () => document.querySelectorAll(".card-media img").forEach((el) => (el.style.viewTransitionName = "")));

  // filters are always open on wide screens
  const filters = document.querySelector("[data-filters]");
  if (filters && matchMedia("(min-width: 1024px)").matches) filters.open = true;

  updateCount(false);
})();

/* Product gallery: thumbnails + full-screen zoom */
(() => {
  const gallery = document.querySelector("[data-gallery]");
  if (!gallery) return;
  const track = gallery.querySelector(".gallery-track");
  const thumbs = [...gallery.querySelectorAll("[data-thumb]")];
  const go = (i) => track.children[i]?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  thumbs.forEach((b) => b.addEventListener("click", () => go(Number(b.dataset.thumb))));
  const current = () => Math.round(Math.abs(track.scrollLeft) / Math.max(1, track.children[0]?.getBoundingClientRect().width + 12 || track.clientWidth));
  track.addEventListener("scroll", () => {
    const i = current();
    thumbs.forEach((b, k) => b.setAttribute("aria-current", String(k === i)));
  }, { passive: true });
  const box = document.querySelector("[data-lightbox]");
  const zoom = gallery.querySelector("[data-zoom]");
  if (!box || !zoom || typeof box.showModal !== "function") { zoom && (zoom.hidden = true); return; }
  const lt = box.querySelector(".lightbox-track");
  const open = (i) => {
    box.showModal(); document.body.classList.add("locked");
    requestAnimationFrame(() => lt.children[i]?.scrollIntoView({ block: "nearest", inline: "center" }));
  };
  zoom.addEventListener("click", () => open(current()));
  track.addEventListener("click", (e) => { if (e.target.tagName === "IMG" && matchMedia("(min-width: 900px)").matches) open(current()); });
  box.querySelector("[data-lightbox-close]").addEventListener("click", () => box.close());
  box.addEventListener("close", () => document.body.classList.remove("locked"));
})();

/* Phone dock: search jumps to the store's search box */
(() => {
  const focusSearch = () => { const s = document.getElementById("search"); if (s) { s.scrollIntoView({ block: "center", behavior: "smooth" }); setTimeout(() => s.focus({ preventScroll: true }), 350); return true; } return false; };
  if (location.hash === "#search") focusSearch();
  document.querySelector("[data-dock-search]")?.addEventListener("click", (e) => { if (focusSearch()) e.preventDefault(); });
})();


/* The chosen piece flies into the bag before the bag opens */
function flyToBag(done) {
  const reduce = noMotion();
  const src = document.querySelector(".gallery-track img");
  const targets = [...document.querySelectorAll('.dock [data-open="cart"], .site-header .cart-btn')].filter((el) => el.offsetParent !== null);
  const dest = targets[0];
  if (reduce || !src || !dest || !src.animate) { done(); return; }
  const head = dest.closest("[data-header]");
  const wasHidden = head && head.classList.contains("hide");
  const a = src.getBoundingClientRect(), r = dest.getBoundingClientRect();
  // a hidden header slides back to the top while the piece is in the air
  const b = wasHidden ? { left: r.left, width: r.width, height: r.height, top: r.top - head.getBoundingClientRect().top } : r;
  if (wasHidden) window.storeHeader.show();
  const ghost = src.cloneNode();
  ghost.removeAttribute("srcset"); ghost.src = src.currentSrc || src.src;
  Object.assign(ghost.style, { position: "fixed", left: a.left + "px", top: a.top + "px", width: a.width + "px", height: a.height + "px", objectFit: "cover", borderRadius: "24px", zIndex: 100, pointerEvents: "none", viewTransitionName: "none" });
  document.body.appendChild(ghost);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const anim = ghost.animate([
    { transform: "translate(0,0) scale(1)", opacity: 1, borderRadius: "24px" },
    { transform: `translate(${dx * 0.6}px, ${dy * 0.35 - 80}px) scale(.45)`, opacity: 1, offset: 0.55 },
    { transform: `translate(${dx}px, ${dy}px) scale(.06)`, opacity: 0.4, borderRadius: "50%" },
  ], { duration: 750, easing: "cubic-bezier(.55,0,.25,1)" });
  anim.onfinish = () => { ghost.remove(); dest.animate([{ transform: "scale(1)" }, { transform: "scale(1.25)" }, { transform: "scale(1)" }], { duration: 380, easing: "ease-out" }); setTimeout(done, 180); };
}

/* Photos fade in over a soft placeholder once loaded */
(() => {
  // a photo that fails also counts as done, so its placeholder stops shimmering
  const mark = (img) => { if (img.complete) img.classList.add("is-loaded"); else { const done = () => img.classList.add("is-loaded"); img.addEventListener("load", done, { once: true }); img.addEventListener("error", done, { once: true }); } };
  document.querySelectorAll(".card-media img, .cat-tile img, .mosaic img, .insta-tile img").forEach(mark);
})();

/* Size guide sheet */
(() => {
  const dlg = document.querySelector("[data-size-guide]");
  if (!dlg || typeof dlg.showModal !== "function") { document.querySelectorAll("[data-open-guide]").forEach((b) => (b.hidden = true)); return; }
  document.querySelectorAll("[data-open-guide]").forEach((b) => b.addEventListener("click", () => dlg.showModal()));
  dlg.querySelector("[data-close-guide]")?.addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
})();

/* Phone buy bar: appears once the main Add to bag button scrolls away */
(() => {
  const bar = document.querySelector("[data-buybar]");
  const main = document.querySelector("[data-add]");
  if (!bar || !main) return;
  // checked on every scroll (not only when the button crosses the edge), so a jump back to the top hides it too
  let queued = false, shown = null;
  const update = () => {
    queued = false;
    const show = main.getBoundingClientRect().bottom < 0;
    if (show === shown) return;
    shown = show;
    bar.classList.toggle("show", show);
    bar.setAttribute("aria-hidden", String(!show));
    bar.querySelector("button").tabIndex = show ? 0 : -1;
    document.body.classList.toggle("buybar-on", show);
  };
  addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener("resize", update);
  update();
  bar.querySelector("[data-buybar-add]").addEventListener("click", () => {
    const form = main.closest("form");
    const missing = ["size", "color"].find((n) => form.querySelector(`input[type="radio"][name="${n}"]`) && !form.querySelector(`input[name="${n}"]:checked`));
    if (missing) form.querySelector(`input[name="${missing}"]`).closest("fieldset").scrollIntoView({ behavior: "smooth", block: "center" });
    form.requestSubmit();
  });
})();

/* Home banner slideshow */
(() => {
  const fig = document.querySelector("[data-slides]");
  if (!fig) return;
  const slides = [...fig.querySelectorAll(".slide")], bars = [...fig.querySelectorAll(".slide-bars i")];
  const reduce = noMotion();
  const MS = 6000; let i = 0, timer = null;
  fig.style.setProperty("--slide-ms", MS + "ms");
  const show = (n) => {
    slides.forEach((s, k) => { s.classList.toggle("was-on", k === i && k !== n); s.classList.toggle("is-on", k === n); });
    bars.forEach((b, k) => { b.classList.toggle("on", k === n); b.classList.toggle("done", k < n); });
    // restart the bar animation for the current slide
    const cur = bars[n]; if (cur) { cur.classList.remove("on"); void cur.offsetWidth; cur.classList.add("on"); }
    i = n;
  };
  // slides 2 and 3 load only after the page has settled, so the first photo shows as fast as possible
  const load = (img) => { if (img && img.dataset.src && !img.getAttribute("src")) { if (img.dataset.srcset) img.srcset = img.dataset.srcset; img.src = img.dataset.src; } };
  const next = () => { const n = (i + 1) % slides.length; load(slides[n]); const go = () => show(n); slides[n].complete && slides[n].naturalWidth ? go() : slides[n].decode().then(go, go); };
  show(0);
  if (reduce) return;
  addEventListener("load", () => setTimeout(() => slides.slice(1).forEach(load), 1200), { once: true });
  const start = () => { stop(); timer = setInterval(next, MS); };
  const stop = () => { if (timer) clearInterval(timer); timer = null; };
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
  start();
})();

// Background videos: still picture only for people who asked for less motion, or when "Animations: off"
(() => {
  const vids = document.querySelectorAll(".hero-video, .sec-video, .page-hero-video");
  if (!vids.length) return;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches || document.body.classList.contains("motion-off") || navigator.connection?.saveData;
  vids.forEach((v) => {
    if (still) { v.removeAttribute("autoplay"); v.pause(); return; }
    // pause off-screen videos to save battery
    new IntersectionObserver(([e]) => { if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }).observe(v);
  });
})();

// "More" menu: close when clicking elsewhere or pressing Escape
(() => {
  const more = document.querySelector("[data-nav-more]");
  if (!more) return;
  document.addEventListener("click", (e) => { if (more.open && !more.contains(e.target)) more.open = false; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && more.open) { more.open = false; more.querySelector("summary").focus(); } });
})();

// Countdowns (sale end, coming collection): tick every second; at zero, reload once so the shop shows what launched
(() => {
  const els = [...document.querySelectorAll("[data-countdown]")];
  if (!els.length) return;
  const pad = (n) => String(n).padStart(2, "0");
  const tick = () => {
    for (const el of els) {
      const left = Math.max(0, Date.parse(el.dataset.countdown) - Date.now());
      const v = [Math.floor(left / 86400000), Math.floor(left / 3600000) % 24, Math.floor(left / 60000) % 60, Math.floor(left / 1000) % 60];
      el.querySelectorAll("[data-part]").forEach((b) => { const s = pad(v[+b.dataset.part]); if (b.textContent !== s) b.textContent = s; });
      if (left === 0 && el.hasAttribute("data-reload") && !el.dataset.done) {
        el.dataset.done = "1";
        let seen = true;
        try { const k = "cd:" + el.dataset.countdown; seen = !!sessionStorage.getItem(k); sessionStorage.setItem(k, "1"); } catch {}
        if (!seen) setTimeout(() => location.reload(), 1500);
      }
    }
  };
  tick();
  setInterval(tick, 1000);
})();

// Light/dark switch (only in shops that allow it): remembered per shop on this device
(() => {
  const btns = document.querySelectorAll("[data-scheme-toggle]");
  if (!btns.length) return;
  const root = document.documentElement, key = "scheme:" + document.body.dataset.store;
  const paint = () => {
    const dark = root.getAttribute("data-scheme") === "dark";
    btns.forEach((b) => { b.setAttribute("aria-pressed", String(dark)); b.querySelector("[data-scheme-label]").textContent = dark ? b.dataset.lightLabel : b.dataset.darkLabel; });
  };
  btns.forEach((b) => b.addEventListener("click", () => {
    const next = root.getAttribute("data-scheme") === "dark" ? "light" : "dark";
    try { localStorage.setItem(key, next); } catch {}
    root.setAttribute("data-scheme", next);
    paint();
  }));
  matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => setTimeout(paint));
  paint();
})();

// "Just bought" notes (only in shops that turned them on): real recent sales, a few per visit, easy to dismiss
(() => {
  const box = document.querySelector("[data-proof]");
  if (!box) return;
  const KEY = "proof:" + document.body.dataset.store;
  let state = { shown: 0, off: false };
  try { state = JSON.parse(sessionStorage.getItem(KEY) || "null") || state; } catch {}
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch {} };
  if (state.off || state.shown >= 3) return;
  const place = () => {
    // sit above whatever is fixed at the bottom: the phone bar and the product's buy bar
    let bottom = 16;
    document.querySelectorAll(".dock, [data-buybar]").forEach((el) => {
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      if (cs.display !== "none" && cs.visibility !== "hidden" && r.height && r.top < innerHeight && el.getAttribute("aria-hidden") !== "true") bottom = Math.max(bottom, innerHeight - r.top + 10);
    });
    box.style.bottom = `${bottom}px`;
  };
  let items = [], i = 0, timer = 0;
  const hide = () => { box.classList.remove("show"); setTimeout(() => { box.hidden = true; }, 350); };
  const show = () => {
    if (state.off || state.shown >= 3 || !items.length || document.hidden || document.querySelector(".sheet.open, [data-toast]:not([hidden])")) { timer = setTimeout(show, 15000); return; }
    const it = items[i++ % items.length];
    box.querySelector("[data-proof-link]").href = it.url;
    box.querySelector("[data-proof-name]").textContent = it.name;
    box.querySelector("[data-proof-meta]").textContent = `${it.city ? box.dataset.bought.replace("{city}", it.city) : box.dataset.boughtNocity} · ${it.when}`;
    box.querySelector("[data-proof-img]").innerHTML = it.image ? `<img src="${it.image.replace(/"/g, "")}" alt="" width="44" height="55">` : "";
    place(); box.hidden = false; requestAnimationFrame(() => box.classList.add("show"));
    state.shown++; save();
    // stays while the shopper points at it or tabs into it
    const later = () => { if (box.matches(":hover, :focus-within")) setTimeout(later, 1500); else hide(); };
    setTimeout(later, 6500);
    if (state.shown < 3) timer = setTimeout(show, 40000);
  };
  box.querySelector("[data-proof-close]").addEventListener("click", () => { state.off = true; save(); clearTimeout(timer); hide(); });
  addEventListener("scroll", () => { if (!box.hidden) place(); }, { passive: true });
  setTimeout(() => {
    fetch(`/recent.json?lang=${document.body.dataset.locale}`).then((r) => r.json()).then((d) => { items = d.items || []; if (items.length) show(); }).catch(() => {});
  }, 12000);
})();

// Panel preview of an unsaved design: keep showing it while you click around inside the phone
(() => {
  const pv = document.body.dataset.pv;
  if (!pv) return;
  const keep = (href) => { const u = new URL(href, location.href); if (u.origin === location.origin && !u.pathname.startsWith("/admin")) u.searchParams.set("pv", pv); return u.href; };
  document.addEventListener("click", (e) => { const a = e.target.closest("a[href]"); if (a && !a.target && !e.defaultPrevented) a.href = keep(a.getAttribute("href")); }, true);
  document.addEventListener("submit", (e) => { const f = e.target; if ((f.method || "get").toLowerCase() === "get" && !f.querySelector('input[name="pv"]')) { const i = document.createElement("input"); i.type = "hidden"; i.name = "pv"; i.value = pv; f.append(i); } }, true);
})();
