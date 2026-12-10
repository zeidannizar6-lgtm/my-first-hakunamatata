// The demo bank: a clearly made-up test payment page so a client can see how paying by card online works.
// It never asks for card details and no money moves. A real provider (Lahza, PalPay, the client's bank)
// replaces it per client later, behind the same PaymentMethod interface.
import { html, raw } from "../../render/html";
import { t } from "../../i18n/index";
import { formatMoney } from "../../catalog/pricing";
import { checkOrderToken, getOrderByNumber, getOrderItems, orderToken } from "../../orders/checkout";
import { setOrderStatus } from "../../orders/status";
import { withActor } from "../../catalog/stock-log";
import { notifyNewOrder } from "../../orders/alerts";
import { readForm, redirect, str, type Ctx } from "../context";
import { notFound } from "./common";

function find(ctx: Ctx, token: string) {
  const n = Number(ctx.params.number);
  const o = Number.isInteger(n) ? getOrderByNumber(ctx.db, ctx.store.id, n) : null;
  return o && o.payment === "card" && checkOrderToken(o.id, token) ? o : null;
}

export function demoBankPage(ctx: Ctx): Response {
  const l = ctx.locale;
  const token = ctx.url.searchParams.get("t") ?? "";
  const o = find(ctx, token);
  if (!o) return notFound(ctx);
  if (o.payState !== "pending") return redirect(o.payState === "paid_demo" ? `/order/${o.number}?t=${token}` : "/checkout?pay=failed");
  return bankPage(ctx, { amount: o.total, to: t(l, "bank.to", { shop: ctx.store.name, number: o.number }), action: `/pay/demo/${o.number}`, token });
}

/** The made-up bank's page: amount, who it's for, Approve / Decline. Never asks for card details. */
export function bankPage(ctx: Ctx, p: { amount: number; to: string; action: string; token: string }): Response {
  const l = ctx.locale;
  const dir = l === "ar" ? "rtl" : "ltr";
  const body = html`<!doctype html><html lang="${l}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${t(l, "bank.title")}</title>
<style>
  :root { color-scheme: light; font-family: system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif; }
  body { margin: 0; min-height: 100vh; background: repeating-linear-gradient(135deg, #f4f1fb 0 22px, #ece7f8 22px 44px); color: #1f1a2e; display: grid; place-items: center; padding: 1rem; }
  .test { position: fixed; inset-inline: 0; top: 0; background: #ffd84d; color: #3a2c00; text-align: center; font-weight: 700; padding: .6rem 1rem; font-size: .95rem; }
  main { background: #fff; width: min(100%, 440px); border-radius: 20px; padding: 2rem 1.6rem 1.6rem; box-shadow: 0 20px 60px rgb(40 20 90 / .15); margin-top: 3rem; }
  .brand { margin: 0; display: flex; align-items: center; gap: .6rem; font-weight: 800; font-size: 1.2rem; letter-spacing: .02em; }
  .brand i { width: 34px; height: 34px; border-radius: 10px; background: #5b3fd1; display: grid; place-items: center; color: #fff; font-style: normal; }
  .amount { font-size: 2.4rem; font-weight: 800; margin: 1.4rem 0 .2rem; direction: ltr; text-align: start; }
  :dir(rtl) .amount { text-align: end; }
  .to { color: #5d5670; margin: 0 0 1.4rem; }
  .note { background: #f4f1fb; border-radius: 12px; padding: .8rem 1rem; font-size: .92rem; line-height: 1.6; margin-bottom: 1.4rem; }
  form { display: grid; gap: .7rem; }
  button { font: inherit; font-weight: 700; border-radius: 999px; min-height: 52px; border: 2px solid #5b3fd1; cursor: pointer; }
  .yes { background: #5b3fd1; color: #fff; } .no { background: #fff; color: #5b3fd1; }
  button:focus-visible { outline: 3px solid #1f1a2e; outline-offset: 2px; }
</style></head><body>
<p class="test" role="note">${t(l, "bank.banner")}</p>
<main>
  <h1 class="brand"><i aria-hidden="true">D</i> ${t(l, "bank.name")}</h1>
  <p class="amount">${formatMoney(p.amount, l)}</p>
  <p class="to">${p.to}</p>
  <p class="note">${t(l, "bank.explain")}</p>
  <form method="post" action="${p.action}">
    <input type="hidden" name="t" value="${p.token}">
    <button class="yes" name="result" value="approve" type="submit">${t(l, "bank.approve")}</button>
    <button class="no" name="result" value="decline" type="submit">${t(l, "bank.decline")}</button>
  </form>
</main></body></html>`;
  return new Response(String(body), { headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex", "cache-control": "no-store" } });
}

/** The bank's answer. Only a pending payment changes; asking twice does nothing new. */
export async function demoBankAnswer(ctx: Ctx): Promise<Response> {
  const form = await readForm(ctx.req);
  const token = form ? str(form, "t", 40) : "";
  const o = find(ctx, token);
  if (!o) return notFound(ctx);
  const result = form ? str(form, "result", 10) : "";
  if (o.payState === "pending" && o.status !== "cancelled") {
    if (result === "approve") {
      ctx.db.query("UPDATE orders SET pay_state = 'paid_demo' WHERE id = ? AND pay_state = 'pending'").run(o.id);
      notifyNewOrder(ctx.store, { ...o, payState: "paid_demo" }, getOrderItems(ctx.db, o.id), ctx.origin);
    } else if (result === "decline") {
      withActor(ctx.db, { label: `Shopper: ${o.customerName}` }, () => {
        ctx.db.query("UPDATE orders SET pay_state = 'failed' WHERE id = ? AND pay_state = 'pending'").run(o.id);
        setOrderStatus(ctx.db, ctx.store.id, o.id, "cancelled", `Order #${o.number}: card declined (demo)`);
      });
    }
  }
  const now = getOrderByNumber(ctx.db, ctx.store.id, o.number)!;
  return redirect(now.payState === "paid_demo" ? `/order/${o.number}?t=${orderToken(o.id)}` : now.payState === "failed" ? "/checkout?pay=failed" : `/pay/demo/${o.number}?t=${token}`);
}
void raw;
