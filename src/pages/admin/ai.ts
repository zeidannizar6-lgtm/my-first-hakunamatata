import { html } from "../../render/html";
import type { Locale } from "../../types";
import { createKey, listKeys, revokeKey } from "../../mcp/keys";
import { redirect } from "../context";
import { adminLayout, csrfField, fmtDate, fstr, owner } from "./shared";

const T = {
  en: {
    title: "AI connection",
    intro: "Connect an AI app (like Claude or ChatGPT) to your store. Then you can say things like “Add this black coat for ₪180 in sizes S to XL” or “What sold most this week?” and it does it for you.",
    on: "AI connection is on", off: "AI connection is off", turn_on: "Turn on", turn_off: "Turn off",
    create: "Create a new key", keys: "Your keys", none: "No keys yet.", revoke: "Revoke", revoked: "Revoked",
    new_key: "Your new key. Copy it now; it won't be shown again.", url: "Connection address (paste this into your AI app):",
    how: "How to connect", claude: "Claude: Settings → Connectors → Add custom connector → paste the connection address.",
    chatgpt: "ChatGPT: Settings → Connectors (developer mode) → Create → paste the connection address.",
    other: "Other apps: use the address",
    connect: "Connect an AI app", connect_help: "One click turns the connection on and makes your private connection address.",
    copy: "Copy", copied: "Copied",
    online: "The AI app reaches your shop over the internet, so this works once the shop is online on its domain. On the laptop (localhost) the AI app can't reach it.",
    try_title: "Things you can ask", tries: ["Add a black abaya, ₪220, sizes S, M, L, 3 of each", "Put all dresses on sale 20% until Friday", "What sold most this week?", "Show me today's new orders", "Which pieces are almost out of stock?"],
    steps_claude: ["Open Claude (website, phone or desktop app) → Settings → Connectors.", "Press Add custom connector. Name it after your shop and paste the connection address.", "In a chat, open the tools menu and switch your shop's connector on. Then just ask."],
    steps_chatgpt: ["Open ChatGPT → Settings → Apps and connectors → Advanced, and turn on developer mode.", "Create a connector, paste the connection address, and choose no authentication.", "In a chat, pick your shop's connector from the tools. Then just ask."],
    safety: "Anyone with this key can change your products and orders. Keep it private. If it leaks, revoke it and create a new one.",
  },
  ar: {
    title: "ربط الذكاء الاصطناعي",
    intro: "اربط تطبيق ذكاء اصطناعي (مثل Claude أو ChatGPT) بمتجرك. بعدها يمكنك أن تقول مثلاً: «أضف هذا المعطف الأسود بسعر 180 شيكل بالمقاسات من S إلى XL» أو «ما الأكثر مبيعاً هذا الأسبوع؟» وسيقوم بذلك عنك.",
    on: "الربط مفعّل", off: "الربط غير مفعّل", turn_on: "تفعيل", turn_off: "إيقاف",
    create: "إنشاء مفتاح جديد", keys: "مفاتيحك", none: "لا توجد مفاتيح بعد.", revoke: "إلغاء", revoked: "ملغى",
    new_key: "هذا مفتاحك الجديد. انسخه الآن، فلن يظهر مرة أخرى.", url: "عنوان الربط (الصقه في تطبيق الذكاء الاصطناعي):",
    how: "طريقة الربط", claude: "Claude: الإعدادات ← Connectors ← Add custom connector ← الصق عنوان الربط.",
    chatgpt: "ChatGPT: الإعدادات ← Connectors (وضع المطوّر) ← Create ← الصق عنوان الربط.",
    other: "تطبيقات أخرى: استخدم العنوان",
    connect: "ربط تطبيق ذكاء اصطناعي", connect_help: "ضغطة واحدة تفعّل الربط وتنشئ عنوان الربط الخاص بك.",
    copy: "نسخ", copied: "تم النسخ",
    online: "يصل تطبيق الذكاء الاصطناعي إلى متجرك عبر الإنترنت، لذلك يعمل هذا عندما يكون المتجر على نطاقه أونلاين. على الحاسوب المحلي (localhost) لا يستطيع الوصول إليه.",
    try_title: "أمثلة لما يمكنك طلبه", tries: ["أضف عباية سوداء بسعر 220 شيكل بالمقاسات S وM وL، 3 من كل مقاس", "ضع كل الفساتين بخصم 20% حتى الجمعة", "ما الأكثر مبيعاً هذا الأسبوع؟", "اعرض طلبات اليوم الجديدة", "ما القطع التي أوشكت على النفاد؟"],
    steps_claude: ["افتح Claude (الموقع أو تطبيق الهاتف أو الحاسوب) ← الإعدادات ← Connectors.", "اضغط Add custom connector، سمّه باسم متجرك والصق عنوان الربط.", "في المحادثة افتح قائمة الأدوات وفعّل موصل متجرك، ثم اطلب ما تريد."],
    steps_chatgpt: ["افتح ChatGPT ← الإعدادات ← Apps and connectors ← Advanced وفعّل وضع المطوّر.", "أنشئ موصلاً والصق عنوان الربط واختر بدون مصادقة (No authentication).", "في المحادثة اختر موصل متجرك من الأدوات، ثم اطلب ما تريد."],
    safety: "أي شخص يملك هذا المفتاح يستطيع تعديل منتجاتك وطلباتك. احتفظ به سراً. إذا تسرّب، ألغِه وأنشئ مفتاحاً جديداً.",
  },
};
const tx = (l: Locale) => T[l];

export const aiAdmin = owner((ctx) => {
  const l = ctx.locale;
  const s = tx(l);
  const on = ctx.store.settings.aiEnabled;
  const keys = listKeys(ctx.db, ctx.store.id);
  // A just-created key travels once in a short-lived cookie, never in the URL.
  const fresh = ctx.req.headers.get("cookie")?.match(/(?:^|;\s*)newkey=([^;]+)/)?.[1];
  const freshKey = fresh ? decodeURIComponent(fresh) : null;
  const active = keys.filter((k) => !k.revokedAt);
  const body = html`
  <p class="a-card">${s.intro}</p>
  ${freshKey ? html`<section class="a-card ai-fresh"><h2>${s.new_key}</h2>
      <p>${s.url}</p>
      <div class="ai-copy"><code class="a-key" id="ai-url">${ctx.origin}/mcp/${freshKey}</code><button class="a-btn" type="button" data-copy-target="ai-url" data-done="${s.copied}">${s.copy}</button></div>
      <p class="a-muted">${s.other} <span dir="ltr">${ctx.origin}/mcp</span> + <span dir="ltr">Authorization: Bearer ${freshKey}</span></p></section>` : ""}
  ${!on || !active.length ? html`<section class="a-card"><h2>${s.connect}</h2><p class="a-muted">${s.connect_help}</p>
      <form method="post" action="/admin/ai">${csrfField(ctx)}<input type="hidden" name="action" value="connect"><button class="a-btn" type="submit">${s.connect}</button></form></section>` : ""}
  <section class="a-card"><h2>${s.how}</h2>
    <p class="ai-online">${s.online}</p>
    <div class="ai-steps"><div><h3>Claude</h3><ol class="a-steps">${s.steps_claude.map((x) => html`<li>${x}</li>`)}</ol></div>
    <div><h3>ChatGPT</h3><ol class="a-steps">${s.steps_chatgpt.map((x) => html`<li>${x}</li>`)}</ol></div></div>
  </section>
  <section class="a-card"><h2>${s.try_title}</h2><ul class="ai-tries">${s.tries.map((x) => html`<li>“${x}”</li>`)}</ul></section>
  ${on ? html`<section class="a-card"><h2>${s.keys}</h2>
    ${keys.length ? html`<ul class="a-list">${keys.map((k) => html`<li class="a-row"><span dir="ltr">${k.prefix}…</span><span class="a-muted">${fmtDate(k.createdAt, l)}</span>
        ${k.revokedAt ? html`<span class="a-pill">${s.revoked}</span>` : html`<form method="post" action="/admin/ai">${csrfField(ctx)}<input type="hidden" name="action" value="revoke"><input type="hidden" name="key" value="${k.id}"><button class="a-linkbtn a-red-text" type="submit">${s.revoke}</button></form>`}</li>`)}</ul>`
      : html`<p class="a-muted">${s.none}</p>`}
    <div class="a-actions"><form method="post" action="/admin/ai">${csrfField(ctx)}<input type="hidden" name="action" value="create"><button class="a-btn a-ghost" type="submit">${s.create}</button></form>
    <form method="post" action="/admin/ai">${csrfField(ctx)}<input type="hidden" name="action" value="off"><button class="a-btn a-ghost" type="submit">${s.turn_off}</button></form></div>
    <p class="a-muted">${s.safety}</p>
  </section>` : ""}`;
  const res = adminLayout(ctx, { title: s.title, body, active: "/admin/ai" });
  if (freshKey) res.headers.append("set-cookie", "newkey=; Path=/admin/ai; Max-Age=0; HttpOnly; SameSite=Strict");
  return res;
});

export const aiSubmit = owner((ctx) => {
  const action = fstr(ctx.form, "action", 20);
  if (action === "on" || action === "off") {
    const settings = { ...ctx.store.settings, aiEnabled: action === "on" };
    ctx.db.query("UPDATE stores SET settings_json = ? WHERE id = ?").run(JSON.stringify(settings), ctx.store.id);
  }
  if (action === "revoke") revokeKey(ctx.db, ctx.store.id, Number(fstr(ctx.form, "key", 12)));
  if (action === "connect" && !ctx.store.settings.aiEnabled) {
    ctx.db.query("UPDATE stores SET settings_json = ? WHERE id = ?").run(JSON.stringify({ ...ctx.store.settings, aiEnabled: true }), ctx.store.id);
  }
  if ((action === "create" && ctx.store.settings.aiEnabled) || action === "connect") {
    const key = createKey(ctx.db, ctx.store.id);
    return redirect("/admin/ai", 303, { "set-cookie": `newkey=${encodeURIComponent(key)}; Path=/admin/ai; Max-Age=120; HttpOnly; SameSite=Strict${process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test" ? "" : "; Secure"}` });
  }
  return redirect("/admin/ai");
});
