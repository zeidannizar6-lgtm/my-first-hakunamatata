// 3D gift card: tilt toward the pointer, flip, and (on the buy page) follow the form as it's filled in.
(() => {
  if (window.__g3d) return; window.__g3d = true;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches || document.body.classList.contains("motion-off");
  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const fmt = (n) => `₪${Number(n).toLocaleString("en", { maximumFractionDigits: 2 })}`;
  const init = () => document.querySelectorAll("[data-gift3d]").forEach((g) => {
    if (g.dataset.ready) return; g.dataset.ready = "1";
    const card = g.querySelector("[data-g3d-card]");
    const back = g.querySelector(".g3d-back"), flipBtn = g.querySelector("[data-g3d-flip]");
    const setFlip = (on) => { g.classList.toggle("flipped", on); flipBtn?.setAttribute("aria-pressed", String(on)); back?.setAttribute("aria-hidden", String(!on)); };
    flipBtn?.addEventListener("click", () => setFlip(!g.classList.contains("flipped")));
    if (back) card.addEventListener("click", () => { if (!fine) setFlip(!g.classList.contains("flipped")); });
    if (!calm && fine) {
      card.addEventListener("pointermove", (e) => {
        const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        g.classList.add("tilting");
        g.style.setProperty("--ry", `${(x - .5) * 24}deg`); g.style.setProperty("--rx", `${(.5 - y) * 16}deg`);
        g.style.setProperty("--mx", `${x * 100}%`); g.style.setProperty("--my", `${y * 100}%`);
      });
      card.addEventListener("pointerleave", () => { g.classList.remove("tilting"); g.style.setProperty("--ry", "0deg"); g.style.setProperty("--rx", "0deg"); });
    }
    if (!g.hasAttribute("data-gift-live")) return;
    const form = document.querySelector(".gift-form");
    if (!form) return;
    const amountEl = g.querySelector("[data-g-amount]");
    const syncAmount = () => {
      const pick = form.querySelector("[data-g-amount-pick]:checked");
      if (!pick) return;
      const custom = form.querySelector("[data-g-custom]");
      if (custom) custom.closest(".gift-custom").hidden = pick.value !== "custom";
      amountEl.textContent = pick.value === "custom" ? (custom?.value ? fmt(custom.value) : "") : pick.dataset.text;
    };
    form.querySelectorAll("[data-g-amount-pick]").forEach((r) => r.addEventListener("change", () => { setFlip(false); syncAmount(); }));
    form.querySelector("[data-g-custom]")?.addEventListener("input", syncAmount);
    form.querySelectorAll("[data-g-design]").forEach((r) => r.addEventListener("change", () => { g.dataset.design = r.value; }));
    const map = { to: "[data-g-to]", from: "[data-g-from]", msg: "[data-g-msg]" };
    form.querySelectorAll("[data-g-input]").forEach((el) => {
      const target = g.querySelector(map[el.dataset.gInput]);
      el.addEventListener("input", () => { target.textContent = el.value; });
      el.addEventListener("focus", () => setFlip(true));
    });
    syncAmount();
  });
  // balance check
  const initBalance = () => document.querySelectorAll("[data-gift-balance]").forEach((f) => {
    if (f.dataset.ready) return; f.dataset.ready = "1";
    const out = f.parentElement.querySelector("[data-balance-out]");
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const code = f.querySelector("[name=code]").value;
      try {
        const r = await fetch("/gift-cards/balance", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
        const d = await r.json();
        out.textContent = r.status === 429 ? f.dataset.slow : d.ok ? f.dataset.left.replace("{amount}", d.balanceText) : f.dataset.bad;
      } catch { out.textContent = f.dataset.bad; }
    });
  });
  const go = () => { init(); initBalance(); };
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", go) : go();
})();
