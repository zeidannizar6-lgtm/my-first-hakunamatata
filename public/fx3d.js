// Ready-made 3D effects (Design → 3D effects). Each runs only when its class is on <body>, never when the
// shopper's device asks for less movement or the shop's motion is off/calm, and hover effects only with a mouse.
(() => {
  const b = document.body, on = (x) => b.classList.contains(`fx-${x}`);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || b.classList.contains("motion-off")) return; // chosen on purpose, so they also run on calm looks
  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const rtl = document.documentElement.dir === "rtl";

  // tilting cards: the photo frame leans toward the pointer, with a soft shine
  if (on("tilt") && fine) {
    document.addEventListener("pointermove", (e) => {
      const m = e.target.closest?.(".card .card-media");
      if (!m) return;
      const r = m.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      m.style.setProperty("--ty", `${(x - .5) * 14}deg`); m.style.setProperty("--tx", `${(.5 - y) * 10}deg`);
      m.style.setProperty("--gx", `${x * 100}%`); m.style.setProperty("--gy", `${y * 100}%`);
      m.classList.add("fx-tilting");
    }, { passive: true });
    document.addEventListener("pointerout", (e) => {
      const m = e.target.closest?.(".card .card-media");
      if (m && !m.contains(e.relatedTarget)) { m.classList.remove("fx-tilting"); m.style.removeProperty("--tx"); m.style.removeProperty("--ty"); }
    }, { passive: true });
  }

  // sections rise in 3D as they come into view (home page)
  if (on("depth") && "IntersectionObserver" in window) {
    const secs = document.querySelectorAll("main > [data-sec], main > section.section"); // every home section, styled or not
    const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("fx-in"); io.unobserve(en.target); } }), { rootMargin: "0px 0px -12% 0px" });
    secs.forEach((s) => { if (s.getBoundingClientRect().top > innerHeight * .9) { s.classList.add("fx-wait"); io.observe(s); } });
  }

  // floating banner: the main photo turns gently with the mouse, or with the scroll on phones
  if (on("float")) {
    const hero = document.querySelector("[data-hero]"), media = hero?.querySelector(".hero-media");
    if (media) {
      media.classList.add("fx-floating");
      const set = (x, y) => { media.style.setProperty("--fx", `${x * 8}deg`); media.style.setProperty("--fy", `${y * -6}deg`); };
      if (fine) hero.addEventListener("pointermove", (e) => { const r = hero.getBoundingClientRect(); set((e.clientX - r.left) / r.width - .5, (e.clientY - r.top) / r.height - .5); }, { passive: true });
      else addEventListener("scroll", () => set(0, Math.min(1, scrollY / innerHeight) - .3), { passive: true });
      hero.addEventListener("pointerleave", () => set(0, 0));
    }
  }

  // 3D carousel: "New in" becomes a rotating ring on computers
  const rail = document.querySelector("[data-rail]");
  if (on("ring") && rail && innerWidth >= 1024) {
    const items = [...rail.querySelectorAll(".rail-item:not(.rail-more)")];
    if (items.length >= 5) {
      const n = Math.min(items.length, 12), step = 360 / n, w = 250;
      const radius = Math.round(w / 2 / Math.tan(Math.PI / n) + 70);
      const spin = document.createElement("div"); spin.className = "ring-spin";
      items.slice(0, n).forEach((it, i) => { it.style.setProperty("--ra", `${i * step}deg`); it.style.setProperty("--rz", `${radius}px`); spin.appendChild(it); });
      items.slice(n).forEach((it) => it.remove());
      spin.style.setProperty("--rz-front", `${radius}px`);
      rail.prepend(spin); rail.classList.add("is-ring");
      let angle = 0, paused = false, last = performance.now();
      const draw = () => spin.style.setProperty("--a", `${angle}deg`);
      const front = () => ((Math.round(-angle / step) % n) + n) % n;
      const tick = (t) => { if (!paused && !document.hidden) { angle -= (t - last) * 0.006 * (rtl ? -1 : 1); draw(); } last = t; requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      rail.addEventListener("pointerenter", () => (paused = true)); rail.addEventListener("pointerleave", () => (paused = false));
      rail.addEventListener("focusin", (e) => { paused = true; const i = items.indexOf(e.target.closest(".rail-item")); if (i >= 0) { angle = -i * step; spin.classList.add("ring-jump"); draw(); } });
      rail.addEventListener("focusout", () => (paused = false));
      const go = (d) => { paused = true; spin.classList.add("ring-jump"); angle = -(front() + d) * step; draw(); setTimeout(() => { spin.classList.remove("ring-jump"); paused = rail.matches(":hover"); }, 900); };
      // the section's arrows turn the ring instead of scrolling
      document.querySelector("[data-rail-next]")?.addEventListener("click", (e) => { e.stopImmediatePropagation(); go(1); }, true);
      document.querySelector("[data-rail-prev]")?.addEventListener("click", (e) => { e.stopImmediatePropagation(); go(-1); }, true);
      spin.addEventListener("transitionend", () => spin.classList.remove("ring-jump"));
    }
  }
})();
