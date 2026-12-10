import type { Locale, Store } from "../types";
import { t } from "../i18n/index";
import { orderToken, type Order } from "./checkout";

/** A way to pay. Real card gateways are added here later; checkout only talks to this interface. */
export interface PaymentMethod {
  id: "cod" | "card" | "reserve";
  label(locale: Locale): string;
  help(locale: Locale): string;
  /** Called after the order is saved. A gateway returns a redirect to its payment page. */
  start(order: Order): Promise<{ redirect?: string }>;
}

export const cod: PaymentMethod = {
  id: "cod",
  label: (l) => t(l, "payment.cod"),
  help: (l) => t(l, "payment.cod_help"),
  start: async () => ({}),
};

/** The made-up demo bank: shows a client how paying by card online will feel. No card details, no money. */
export const demoCard: PaymentMethod = {
  id: "card",
  label: (l) => t(l, "payment.card"),
  help: (l) => t(l, "payment.card_help"),
  start: async (o) => ({ redirect: `/pay/demo/${o.number}?t=${orderToken(o.id)}` }),
};

export const reserve: PaymentMethod = {
  id: "reserve",
  label: (l) => t(l, "payment.reserve"),
  help: (l) => t(l, "payment.reserve_help"),
  start: async () => ({}),
};

/** What this shop offers at checkout. Cash on delivery is always there. */
export function paymentMethods(store: Store): PaymentMethod[] {
  const s = store.settings;
  return [cod, ...(s.cardDemo ? [demoCard] : []), ...(s.reserveOn && s.reserveDays?.length ? [reserve] : [])];
}

export function getPaymentMethod(store: Store, id: string): PaymentMethod | null {
  return paymentMethods(store).find((m) => m.id === id) ?? null;
}
