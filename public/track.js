// Visit details for the shop's visitor log: screen, time zone, connection, then time on the page,
// how far the visitor scrolled and the main things they clicked. Sent to the shop itself only.
(function () {
  var p = location.pathname + location.search, start = Date.now(), maxScroll = 0, sent = false;
  function send(o) {
    o.p = p;
    var body = JSON.stringify(o);
    try { if (navigator.sendBeacon && navigator.sendBeacon("/__v", new Blob([body], { type: "application/json" }))) return; } catch (e) {}
    try { fetch("/__v", { method: "POST", body: body, headers: { "content-type": "application/json" }, keepalive: true }); } catch (e) {}
  }
  function scrolled() {
    var h = document.documentElement, total = h.scrollHeight - innerHeight;
    var pct = total > 0 ? Math.round((scrollY / total) * 100) : 100;
    if (pct > maxScroll) maxScroll = Math.min(100, pct);
  }
  addEventListener("scroll", scrolled, { passive: true });
  var c = navigator.connection || {};
  var langs = (navigator.languages || [navigator.language]).slice(0, 4).join(", ");
  var tz = ""; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
  setTimeout(function () {
    scrolled();
    send({ t: "load", screen: screen.width + "×" + screen.height + (devicePixelRatio > 1 ? " @" + Math.round(devicePixelRatio * 10) / 10 + "x" : ""),
      vp: innerWidth + "×" + innerHeight, tz: tz, langs: langs, net: [c.effectiveType, c.type].filter(Boolean).join(" "),
      touch: navigator.maxTouchPoints > 0, dark: !!(matchMedia && matchMedia("(prefers-color-scheme: dark)").matches) });
  }, 800);
  function leave() {
    if (sent) return; sent = true;
    send({ t: "exit", dur: Date.now() - start, scroll: maxScroll });
  }
  addEventListener("pagehide", leave);
  // a quiet update every 20 seconds, so time on the page is kept even when a phone closes the tab without saying so
  var beats = 0, beat = setInterval(function () {
    if (document.visibilityState !== "visible") return;
    if (++beats > 45) { clearInterval(beat); return; }
    send({ t: "exit", dur: Date.now() - start, scroll: maxScroll });
  }, 20000);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") { leave(); } else { sent = false; } });
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest("a,button") : null;
    if (!a) return;
    var href = a.getAttribute("href") || "", txt = (a.getAttribute("aria-label") || a.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40), what = "";
    if (/wa\.me|whatsapp/i.test(href)) what = "WhatsApp";
    else if (/^tel:/.test(href)) what = "Called the shop";
    else if (/instagram\.com/.test(href)) what = "Opened Instagram";
    else if (/facebook\.com/.test(href)) what = "Opened Facebook";
    else if (/maps\.google|google\.com\/maps/.test(href)) what = "Opened the map";
    else if (a.form && /\/cart/.test(a.form.getAttribute("action") || "")) what = "Add to cart: " + txt;
    else if (a.form && /checkout/.test(a.form.getAttribute("action") || "")) what = "Placed an order";
    else if (a.type === "submit" && a.form) what = "Pressed: " + txt;
    if (what) send({ t: "act", a: what });
  }, true);
  document.addEventListener("submit", function (e) {
    var f = e.target, act = (f && f.getAttribute && f.getAttribute("action")) || "";
    if (/checkout/.test(act)) send({ t: "act", a: "Placed an order" });
    else if (/\/cart/.test(act)) send({ t: "act", a: "Added to cart" });
    else if (/search|\/store/.test(act)) { var q = f.querySelector("input[type=search],input[name=q]"); if (q && q.value) send({ t: "act", a: "Searched: " + q.value.slice(0, 40) }); }
    else if (/contact|message/.test(act)) send({ t: "act", a: "Sent a message" });
  }, true);
})();
