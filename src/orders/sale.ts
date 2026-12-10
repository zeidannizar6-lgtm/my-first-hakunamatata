// What counts as a sale, in one place. Cancelled orders, card orders still waiting for payment, and
// reservations that haven't been bought yet are not sales: they stay out of best sellers, reports,
// customer lists, "Verified buyer" and earned credits.
/** SQL condition on an orders row; `a` is its alias (or the table name when it has none). */
export const COUNTS = (a = "o") => `(${a}.status != 'cancelled' AND ${a}.pay_state NOT IN ('pending', 'failed') AND (${a}.kind != 'reserve' OR ${a}.status = 'delivered'))`;
