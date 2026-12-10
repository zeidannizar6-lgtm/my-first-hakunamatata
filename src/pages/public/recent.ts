// "Just bought" notes: real sales from the last week, only what can't point to a person —
// the piece (still on show), the city in the page's language and a rough time. Off unless the owner turns it on.
import { t } from "../../i18n/index";
import { COUNTS } from "../../orders/sale";
import { DEMO_ADDRESS } from "../../seed/demo-activity";
import { imageUrl } from "../../catalog/images";
import { json, type Ctx } from "../context";

export function recentSales(ctx: Ctx): Response {
  const l = ctx.locale;
  if (!ctx.store.settings.proofPopups) return json({ items: [] });
  const rows = ctx.db.query(`SELECT p.id pid, p.name_ar, p.name_en, z.city_ar, z.city_en, o.payment,
      (julianday('now') - julianday(o.created_at)) * 24 hours,
      (SELECT path_base FROM images WHERE product_id = p.id ORDER BY sort, id LIMIT 1) img
    FROM orders o JOIN order_items i ON i.order_id = o.id JOIN products p ON p.id = i.product_id AND p.store_id = o.store_id AND p.visible = 1
    LEFT JOIN delivery_zones z ON z.id = o.zone_id
    WHERE o.store_id = ? AND ${COUNTS("o")} AND o.address != ? AND o.created_at > datetime('now', '-7 days')
    ORDER BY o.id DESC LIMIT 30`).all(ctx.store.id, DEMO_ADDRESS) as any[];
  const seen = new Set<number>();
  const items = [];
  for (const r of rows) {
    if (seen.has(r.pid) || items.length >= 5) continue;
    seen.add(r.pid);
    const when = r.hours < 24 ? t(l, "proof.today") : r.hours < 48 ? t(l, "proof.yesterday") : t(l, "proof.week");
    const city = (l === "en" ? r.city_en || r.city_ar : r.city_ar || r.city_en) || (r.payment === "store" ? t(l, "proof.in_shop") : null);
    items.push({ name: (l === "en" ? r.name_en || r.name_ar : r.name_ar || r.name_en), url: `/store/${r.pid}`, image: r.img ? imageUrl(r.img, 400) : null, city, when });
  }
  return new Response(JSON.stringify({ items }), { headers: { "content-type": "application/json", "cache-control": "private, max-age=120" } });
}
