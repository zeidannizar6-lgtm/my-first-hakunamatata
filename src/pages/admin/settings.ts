import { html, raw } from "../../render/html";
import { ta } from "../../i18n/admin";
import { listZones, replaceZones } from "../../orders/zones";
import { parseShekels } from "../../catalog/pricing";
import { hashPassword } from "../../auth/password";
import { safeUrl } from "../../render/layout";
import { redirect } from "../context";
import { adminLayout, csrfField, fall, fstr, owner } from "./shared";
import type { StoreSettings } from "../../types";
import { findTelegramChat, sendOrderAlerts } from "../../orders/alerts";
import { icons } from "../../render/icons";

/** "Pickup from the shop" is a free delivery option shoppers can pick at checkout. */
const PICKUP = { cityAr: "استلام من المحل", cityEn: "Pickup from the shop", fee: 0 };

export const settingsAdmin = owner((ctx) => {
  const l = ctx.locale;
  const s = ctx.store.settings;
  const zones = listZones(ctx.db, ctx.store.id);
  const err = ctx.url.searchParams.get("err");
  const alert = ctx.url.searchParams.get("alert");
  const field = (name: keyof StoreSettings | "name", label: string, value: string, extra: { dir?: string; help?: string; type?: string } = {}) =>
    html`<label class="a-field"><span>${label}</span><input name="${name}" value="${value}" type="${extra.type ?? "text"}" ${extra.dir ? raw(`dir="${extra.dir}"`) : ""}>${extra.help ? html`<small>${extra.help}</small>` : ""}</label>`;
  const zoneRow = (z: { cityAr: string; cityEn: string; fee: number }) => z.cityEn === PICKUP.cityEn && z.fee === 0 ? html`` : html`<div class="a-vrow">
      <input name="zone_ar" value="${z.cityAr}" placeholder="${ta(l, "a.st.city_ar")}" aria-label="${ta(l, "a.st.city_ar")}" dir="rtl">
      <input name="zone_en" value="${z.cityEn}" placeholder="${ta(l, "a.st.city_en")}" aria-label="${ta(l, "a.st.city_en")}" dir="ltr">
      <input name="zone_fee" value="${z.fee ? z.fee / 100 : ""}" inputmode="decimal" placeholder="${ta(l, "a.st.fee")}" aria-label="${ta(l, "a.st.fee")}" dir="ltr">
      <button type="button" class="a-icon" data-remove-row aria-label="${ta(l, "a.delete")}">×</button></div>`;
  const body = html`
  ${err === "password" ? html`<p class="a-error" role="alert">${ta(l, "a.st.err_password")}</p>` : ""}
  <form method="post" action="/admin/settings" class="a-form">
    ${csrfField(ctx)}
    <section class="a-card"><h2>${ta(l, "a.st.store")}</h2><div class="a-grid2">
      ${field("name", ta(l, "a.st.name"), ctx.store.name)}
      ${field("whatsapp", ta(l, "a.st.whatsapp"), s.whatsapp, { dir: "ltr", help: ta(l, "a.st.whatsapp_help"), type: "tel" })}
      ${field("phone", ta(l, "a.st.phone"), s.phone, { dir: "ltr", type: "tel" })}
      ${field("instagram", ta(l, "a.st.instagram"), s.instagram, { dir: "ltr" })}
      ${field("facebook", ta(l, "a.st.facebook"), s.facebook ?? "", { dir: "ltr", help: ta(l, "a.st.social_help") })}
      ${field("tiktok", ta(l, "a.st.tiktok"), s.tiktok ?? "", { dir: "ltr" })}
      ${field("snapchat", ta(l, "a.st.snapchat"), s.snapchat ?? "", { dir: "ltr" })}
      ${field("addressAr", ta(l, "a.st.address_ar"), s.addressAr, { dir: "rtl" })}
      ${field("addressEn", ta(l, "a.st.address_en"), s.addressEn, { dir: "ltr" })}
      <label class="a-field"><span>${ta(l, "a.st.hours_ar")}</span><textarea name="hoursAr" rows="3" dir="rtl">${s.hoursAr}</textarea></label>
      <label class="a-field"><span>${ta(l, "a.st.hours_en")}</span><textarea name="hoursEn" rows="3" dir="ltr">${s.hoursEn}</textarea></label>
      ${field("mapUrl", ta(l, "a.st.map"), s.mapUrl, { dir: "ltr", type: "url" })}
      ${field("mapQuery", ta(l, "a.st.map_query"), s.mapQuery, { dir: "ltr" })}
      <label class="a-field"><span>${ta(l, "a.st.locale")}</span><select name="defaultLocale">
        <option value="ar" ${ctx.store.defaultLocale === "ar" ? raw("selected") : ""}>العربية</option>
        <option value="en" ${ctx.store.defaultLocale === "en" ? raw("selected") : ""}>English</option></select></label>
    </div></section>
    <section class="a-card"><h2>${ta(l, "a.st.zones")}</h2><small>${ta(l, "a.st.zones_help")}</small>
      <div data-rows>${(zones.length ? zones : [{ cityAr: "", cityEn: "", fee: 0 }]).map(zoneRow)}</div>
      <template data-row-template>${zoneRow({ cityAr: "", cityEn: "", fee: 0 })}</template>
      <button type="button" class="a-btn a-ghost" data-add-row>${ta(l, "a.p.add_row")}</button>
      <label class="a-check"><input type="checkbox" name="pickup" value="1" ${zones.some((z) => z.fee === 0 && z.cityEn === PICKUP.cityEn) ? raw("checked") : ""}> ${ta(l, "a.st.pickup")}</label>
    </section>
    <section class="a-card"><h2>${ta(l, "a.st.password")}</h2>
      <label class="a-field"><span>${ta(l, "a.st.new_password")}</span><input name="newPassword" type="password" autocomplete="new-password" dir="ltr"></label>
    </section>
    <div class="a-actions a-sticky"><button class="a-btn" type="submit">${ta(l, "a.save")}</button></div>
  </form>
  <section class="a-card" id="alerts">
    <h2>${ta(l, "a.al.title")}</h2>
    <p class="a-lead">${ta(l, "a.al.help")}</p>
    ${alert === "sent" ? html`<p class="a-flash">${icons.check(18)} ${ta(l, "a.al.sent")}</p>` : alert === "none" ? html`<p class="a-error">${ta(l, "a.al.none")}</p>` : alert === "failed" ? html`<p class="a-error">${ta(l, "a.al.failed")}</p>` : ""}
    <div class="a-alert-browser"><button type="button" class="a-btn a-ghost" data-enable-alerts>${icons.spark(18)} ${ta(l, "a.al.browser")}</button><small>${ta(l, "a.al.browser_help")}</small></div>
    <form method="post" action="/admin/settings/alerts" class="a-form">
      ${csrfField(ctx)}
      <fieldset class="a-fieldset"><legend>Telegram</legend><small>${ta(l, "a.al.tg_help")}</small><div class="a-grid2">
        ${field("alertTelegramToken" as any, ta(l, "a.al.tg_token"), s.alertTelegramToken ?? "", { dir: "ltr" })}
        ${field("alertTelegramChat" as any, ta(l, "a.al.tg_chat"), s.alertTelegramChat ?? "", { dir: "ltr" })}</div></fieldset>
      <fieldset class="a-fieldset"><legend>WhatsApp</legend><small>${ta(l, "a.al.wa_help")} <a class="a-link" href="https://www.callmebot.com/blog/free-api-whatsapp-messages/" target="_blank" rel="noopener">callmebot.com</a></small><div class="a-grid2">
        ${field("alertWhatsappPhone" as any, ta(l, "a.al.wa_phone"), s.alertWhatsappPhone ?? "", { dir: "ltr", type: "tel" })}
        ${field("alertWhatsappKey" as any, ta(l, "a.al.wa_key"), s.alertWhatsappKey ?? "", { dir: "ltr" })}</div></fieldset>
      <fieldset class="a-fieldset"><legend>${ta(l, "a.al.hook")}</legend><small>${ta(l, "a.al.hook_help")}</small>
        ${field("alertWebhook" as any, "URL", s.alertWebhook ?? "", { dir: "ltr", type: "url" })}</fieldset>
      <div class="a-actions"><button class="a-btn" type="submit">${ta(l, "a.save")}</button>
        <button class="a-btn a-ghost" type="submit" formaction="/admin/settings/test-alert">${ta(l, "a.al.test")}</button></div>
    </form>
  </section>`;
  return adminLayout(ctx, { title: ta(l, "a.st.title"), body, active: "/admin/settings", flash: ctx.url.searchParams.get("ok") ? ta(l, "a.saved") : null });
});

export const settingsSubmit = owner(async (ctx) => {
  const f = ctx.form;
  const map = fstr(f, "mapUrl", 500);
  const settings: StoreSettings = {
    ...ctx.store.settings,
    whatsapp: fstr(f, "whatsapp", 30), phone: fstr(f, "phone", 30), instagram: fstr(f, "instagram", 100),
    facebook: fstr(f, "facebook", 200), tiktok: fstr(f, "tiktok", 200), snapchat: fstr(f, "snapchat", 200),
    addressAr: fstr(f, "addressAr", 200), addressEn: fstr(f, "addressEn", 200),
    hoursAr: fstr(f, "hoursAr", 300), hoursEn: fstr(f, "hoursEn", 300),
    mapUrl: map && safeUrl(map) ? map : "",
    mapQuery: fstr(f, "mapQuery", 150),
  };
  const name = fstr(f, "name", 80) || ctx.store.name;
  const locale = fstr(f, "defaultLocale") === "en" ? "en" : "ar";
  const newPassword = fstr(f, "newPassword", 200);
  if (newPassword && newPassword.length < 8) return redirect("/admin/settings?err=password");

  const ar = fall(f, "zone_ar"), en = fall(f, "zone_en"), fees = fall(f, "zone_fee");
  const zones = ar.map((a, i) => ({ cityAr: a.slice(0, 60), cityEn: (en[i] ?? "").slice(0, 60), fee: parseShekels(fees[i] ?? "0") ?? 0 }))
    .filter((z) => !(z.cityEn === PICKUP.cityEn && z.fee === 0));
  if (fstr(f, "pickup") === "1") zones.push({ ...PICKUP });

  ctx.db.transaction(() => {
    ctx.db.query("UPDATE stores SET name = ?, default_locale = ?, settings_json = ? WHERE id = ?").run(name, locale, JSON.stringify(settings), ctx.store.id);
    if (zones.length) replaceZones(ctx.db, ctx.store.id, zones);
  })();
  if (newPassword && ctx.session.user.role === "owner") {
    ctx.db.query("UPDATE users SET password_hash = ? WHERE id = ?").run(await hashPassword(newPassword), ctx.session.user.id);
    ctx.db.query("DELETE FROM sessions WHERE user_id = ? AND id != ?").run(ctx.session.user.id, ctx.session.id);
  }
  return redirect("/admin/settings?ok=saved");
});

async function readAlerts(ctx: { form: FormData | null }) {
  const f = ctx.form;
  const hook = fstr(f, "alertWebhook", 500);
  const token = fstr(f, "alertTelegramToken", 120);
  let chat = fstr(f, "alertTelegramChat", 40);
  if (token && !chat) chat = (await findTelegramChat(token)) ?? "";
  return {
    alertTelegramToken: token, alertTelegramChat: chat,
    alertWhatsappPhone: fstr(f, "alertWhatsappPhone", 30), alertWhatsappKey: fstr(f, "alertWhatsappKey", 60),
    alertWebhook: hook.startsWith("https://") ? hook : "",
  };
}

export const alertsSubmit = owner(async (ctx) => {
  const settings = { ...ctx.store.settings, ...(await readAlerts(ctx)) };
  ctx.db.query("UPDATE stores SET settings_json = ? WHERE id = ?").run(JSON.stringify(settings), ctx.store.id);
  return redirect("/admin/settings?ok=saved#alerts");
});

/** Saves what's in the form, then sends a test message to every channel that's set up. */
export const alertsTest = owner(async (ctx) => {
  const settings = { ...ctx.store.settings, ...(ctx.form?.has("alertTelegramToken") ? await readAlerts(ctx) : {}) };
  ctx.db.query("UPDATE stores SET settings_json = ? WHERE id = ?").run(JSON.stringify(settings), ctx.store.id);
  const r = await sendOrderAlerts({ ...ctx.store, settings }, `✅ ${ctx.store.name}: order alerts are working.`);
  const state = r.sent.length ? "sent" : r.failed.length ? "failed" : "none";
  return redirect(`/admin/settings?alert=${state}#alerts`);
});
