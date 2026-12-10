import { localInputToIso } from "../catalog/time";
import { lastDays } from "../reports/range";
import { byProduct, salesTotals } from "../reports/sales";
import type { Database } from "bun:sqlite";
import type { Store } from "../types";
import {
  createProduct, updateProduct, getProduct, listProducts, listCategories, createCategory, setStock, applySale, clearSale, addImage, slugify,
  type Product, type ProductInput,
} from "../catalog/products";
import { effectivePrice, isOnSale } from "../catalog/pricing";
import { saveUpload } from "../catalog/images";
import { ORDER_STATUSES, getOrderItems, getOrderByNumber, rowToOrder, type OrderStatus } from "../orders/checkout";
import { withActor } from "../catalog/stock-log";
const AI = { label: "AI assistant", reason: "AI change" };
const aiCreateProduct = (...a: Parameters<typeof createProduct>) => withActor(a[0], AI, () => createProduct(...a));
const aiUpdateProduct = (...a: Parameters<typeof updateProduct>) => withActor(a[0], AI, () => updateProduct(...a));
const aiSetStock = (...a: Parameters<typeof setStock>) => withActor(a[0], AI, () => setStock(...a));
const aiSetOrderStatus = (...a: Parameters<typeof setOrderStatus>) => withActor(a[0], { label: "AI assistant" }, () => setOrderStatus(...a));
import { setOrderStatus } from "../pages/admin/orders";

export class ToolError extends Error {}

type Tool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run: (db: Database, store: Store, args: any) => Promise<unknown> | unknown;
};

const ils = (agorot: number) => Math.round(agorot) / 100;
const toAgorot = (v: unknown, field: string): number => {
  const n = typeof v === "string" ? parseFloat(v) : Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000) throw new ToolError(`${field} must be a positive number in shekels`);
  return Math.round(n * 100);
};

function productOut(p: Product, origin?: string) {
  return {
    id: p.id, name_ar: p.nameAr, name_en: p.nameEn, price_ils: ils(effectivePrice(p)),
    old_price_ils: isOnSale(p) ? ils(p.oldPrice!) : null, on_sale: isOnSale(p), visible: p.visible,
    category: p.categorySlug, description_ar: p.descAr, description_en: p.descEn,
    variants: p.variants.map((v) => ({ size: v.size, color: v.color, stock: v.stock })),
    photos: p.images.length, url: origin ? `${origin}/store/${p.id}` : `/store/${p.id}`,
  };
}

function findCategory(db: Database, storeId: number, name: unknown, create: boolean): number | null {
  if (typeof name !== "string" || !name.trim()) return null;
  const n = name.trim().toLowerCase();
  const c = listCategories(db, storeId).find((c) => [c.slug, c.nameAr.toLowerCase(), c.nameEn.toLowerCase()].includes(n));
  if (c) return c.id;
  if (!create) throw new ToolError(`category "${name}" not found`);
  const isArabic = /[؀-ۿ]/.test(name);
  return createCategory(db, storeId, { nameAr: name.trim(), nameEn: isArabic ? "" : name.trim(), slug: slugify(name) + (isArabic ? `-${Date.now().toString(36)}` : "") });
}

/** Blocks obvious internal addresses so a key can't make the server fetch private network resources. */
export function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".internal") || h.endsWith(".local")) return true;
  if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.)/.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  if (h === "::1" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80")) return h.includes(":");
  return false;
}

async function attachImages(db: Database, store: Store, productId: number, urls: unknown): Promise<number> {
  if (!Array.isArray(urls)) return 0;
  let n = 0;
  for (const u of urls.slice(0, 6)) {
    let url: URL;
    try { url = new URL(String(u)); } catch { continue; }
    if ((url.protocol !== "https:" && url.protocol !== "http:") || isPrivateHost(url.hostname)) continue;
    const res = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: "follow" }).catch(() => null);
    if (!res || !res.ok) continue;
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > 10 * 1024 * 1024) continue;
    try {
      const { pathBase } = await saveUpload(store.id, await res.blob(), { crop45: true });
      addImage(db, store.id, productId, pathBase);
      n++;
    } catch { /* skip images that can't be read */ }
  }
  return n;
}

function variantsFrom(args: any, fallbackStock = 1) {
  const sizes: string[] = Array.isArray(args.sizes) && args.sizes.length ? args.sizes.map(String) : [""];
  const colors: string[] = Array.isArray(args.colors) && args.colors.length ? args.colors.map(String) : [""];
  const stock = args.stock == null ? fallbackStock : Math.max(0, Math.floor(Number(args.stock) || 0));
  return sizes.flatMap((size) => colors.map((color) => ({ size, color, stock })));
}

export const TOOLS: Tool[] = [
  {
    name: "list_products",
    description: "List the store's products with prices (in shekels), sale status and stock per size/color. Optional filters.",
    inputSchema: { type: "object", properties: { query: { type: "string", description: "Search in product names" }, category: { type: "string" }, on_sale: { type: "boolean" } } },
    run: (db, store, a) => ({ products: listProducts(db, store.id, { query: a.query || undefined, category: a.category || undefined, onSale: a.on_sale || undefined }).map((p) => productOut(p)) }),
  },
  {
    name: "get_product",
    description: "Get one product by id.",
    inputSchema: { type: "object", properties: { id: { type: "integer" } }, required: ["id"] },
    run: (db, store, a) => {
      const p = getProduct(db, store.id, Number(a.id));
      if (!p) throw new ToolError("product not found");
      return productOut(p);
    },
  },
  {
    name: "add_product",
    description: "Add a new product. Price in shekels (₪). Creates one stock row for every size × color combination. Photos can be given as public image URLs.",
    inputSchema: {
      type: "object",
      properties: {
        name_ar: { type: "string", description: "Arabic name" }, name_en: { type: "string" },
        price_ils: { type: "number", description: "Price in shekels, e.g. 149.9" },
        category: { type: "string", description: "Category name; created if it doesn't exist" },
        sizes: { type: "array", items: { type: "string" } }, colors: { type: "array", items: { type: "string" } },
        stock: { type: "integer", description: "Stock for each size/color (default 1)" },
        description_ar: { type: "string" }, description_en: { type: "string" },
        image_urls: { type: "array", items: { type: "string" }, description: "Up to 6 public image URLs" },
        visible: { type: "boolean", description: "Show on the website (default true)" },
      },
      required: ["name_ar", "price_ils"],
    },
    run: async (db, store, a) => {
      const nameAr = String(a.name_ar ?? "").trim().slice(0, 120), nameEn = String(a.name_en ?? "").trim().slice(0, 120);
      if (!nameAr && !nameEn) throw new ToolError("name_ar is required");
      const input: ProductInput = {
        nameAr: nameAr || nameEn, nameEn, descAr: String(a.description_ar ?? ""), descEn: String(a.description_en ?? ""),
        price: toAgorot(a.price_ils, "price_ils"), oldPrice: null, saleEndsAt: null,
        categoryId: findCategory(db, store.id, a.category, true), visible: a.visible !== false, variants: variantsFrom(a),
      };
      const id = aiCreateProduct(db, store.id, input);
      const photos = await attachImages(db, store, id, a.image_urls);
      return { ...productOut(getProduct(db, store.id, id)!), photos_added: photos };
    },
  },
  {
    name: "update_product",
    description: "Change a product's name, price, description, category, visibility or add photos. Only the fields you pass change.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "integer" }, name_ar: { type: "string" }, name_en: { type: "string" }, price_ils: { type: "number" },
        description_ar: { type: "string" }, description_en: { type: "string" }, category: { type: "string" }, visible: { type: "boolean" },
        image_urls: { type: "array", items: { type: "string" } },
      },
      required: ["id"],
    },
    run: async (db, store, a) => {
      const p = getProduct(db, store.id, Number(a.id));
      if (!p) throw new ToolError("product not found");
      const price = a.price_ils != null ? toAgorot(a.price_ils, "price_ils") : p.price;
      aiUpdateProduct(db, store.id, p.id, {
        nameAr: a.name_ar ?? p.nameAr, nameEn: a.name_en ?? p.nameEn, descAr: a.description_ar ?? p.descAr, descEn: a.description_en ?? p.descEn,
        price, oldPrice: a.price_ils != null ? null : p.oldPrice, saleEndsAt: a.price_ils != null ? null : p.saleEndsAt,
        categoryId: a.category != null ? findCategory(db, store.id, a.category, true) : p.categoryId,
        visible: a.visible ?? p.visible, variants: p.variants,
      });
      const photos = await attachImages(db, store, p.id, a.image_urls);
      return { ...productOut(getProduct(db, store.id, p.id)!), photos_added: photos };
    },
  },
  {
    name: "set_stock",
    description: "Set the stock for a product's size/color. Adds the size/color if it doesn't exist. Use stock 0 to mark sold out.",
    inputSchema: { type: "object", properties: { product_id: { type: "integer" }, size: { type: "string" }, color: { type: "string" }, stock: { type: "integer" } }, required: ["product_id", "stock"] },
    run: (db, store, a) => {
      const p = getProduct(db, store.id, Number(a.product_id));
      if (!p) throw new ToolError("product not found");
      const size = String(a.size ?? ""), color = String(a.color ?? "");
      const stock = Math.max(0, Math.floor(Number(a.stock) || 0));
      const v = p.variants.find((v) => v.size === size && v.color === color) ?? (p.variants.length === 1 && !size && !color ? p.variants[0] : null);
      if (v) aiSetStock(db, store.id, v.id, stock);
      else aiUpdateProduct(db, store.id, p.id, { ...p, variants: [...p.variants, { size, color, stock }] });
      return productOut(getProduct(db, store.id, p.id)!);
    },
  },
  {
    name: "set_sale",
    description: "Put products (by id) or a whole category on sale by a percentage, or end a sale with percent 0.",
    inputSchema: { type: "object", properties: { product_ids: { type: "array", items: { type: "integer" } }, category: { type: "string" }, percent: { type: "number", description: "1-90, or 0 to end the sale" }, ends_at: { type: "string", description: "Optional end date, YYYY-MM-DD" } }, required: ["percent"] },
    run: (db, store, a) => {
      const ids: number[] = Array.isArray(a.product_ids) ? a.product_ids.map(Number).filter(Number.isInteger) : [];
      const catId = a.category ? findCategory(db, store.id, a.category, false) : null;
      if (!ids.length && catId == null) throw new ToolError("give product_ids or category");
      const pct = Number(a.percent);
      if (pct === 0) {
        const targets = ids.length ? ids : listProducts(db, store.id, { category: a.category }).map((p) => p.id);
        return { ended: clearSale(db, store.id, targets) };
      }
      if (!(pct >= 1 && pct <= 90)) throw new ToolError("percent must be between 1 and 90");
      const endsAt = typeof a.ends_at === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.ends_at) ? localInputToIso(`${a.ends_at}T23:59`) : null;
      return { updated: applySale(db, store.id, ids.length ? { productIds: ids, percent: pct, endsAt } : { categoryId: catId!, percent: pct, endsAt }) };
    },
  },
  {
    name: "list_orders",
    description: "List orders, newest first. Amounts in shekels.",
    inputSchema: { type: "object", properties: { status: { type: "string", enum: ORDER_STATUSES }, since: { type: "string", description: "YYYY-MM-DD" }, limit: { type: "integer" } } },
    run: (db, store, a) => {
      const where = ["store_id = ?"]; const args: any[] = [store.id];
      if (a.status) { if (!ORDER_STATUSES.includes(a.status)) throw new ToolError("invalid status"); where.push("status = ?"); args.push(a.status); }
      if (typeof a.since === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.since)) { where.push("created_at >= ?"); args.push(a.since); }
      const limit = Math.min(100, Math.max(1, Number(a.limit) || 30));
      const rows = (db.query(`SELECT * FROM orders WHERE ${where.join(" AND ")} ORDER BY id DESC LIMIT ${limit}`).all(...args) as any[]).map(rowToOrder);
      return {
        orders: rows.map((o) => ({
          number: o.number, status: o.status, customer: o.customerName, phone: `+${o.phone}`, city: o.zoneName, address: o.address, notes: o.notes,
          total_ils: ils(o.total), delivery_ils: ils(o.deliveryFee), created_at: o.createdAt,
          items: getOrderItems(db, o.id).map((i) => ({ name: i.name, size: i.size, color: i.color, qty: i.qty, price_ils: ils(i.unitPrice) })),
        })),
      };
    },
  },
  {
    name: "update_order_status",
    description: "Change an order's status by its order number. Cancelling returns items to stock and can't be undone.",
    inputSchema: { type: "object", properties: { number: { type: "integer" }, status: { type: "string", enum: ORDER_STATUSES } }, required: ["number", "status"] },
    run: (db, store, a) => {
      if (!ORDER_STATUSES.includes(a.status)) throw new ToolError(`status must be one of ${ORDER_STATUSES.join(", ")}`);
      const o = getOrderByNumber(db, store.id, Number(a.number));
      if (!o) throw new ToolError("order not found");
      const r = aiSetOrderStatus(db, store.id, o.id, a.status as OrderStatus);
      if (r === "final") throw new ToolError("this order is cancelled and can't be changed");
      if (r === "not_allowed") throw new ToolError("not now: a card payment still waiting can only be cancelled, and a reservation is finished in the panel (Tried in the shop)");
      return { number: o.number, status: a.status };
    },
  },
  {
    name: "sales_summary",
    description: "Sales for the last N days (today included, shop's calendar), the same figures as the Reports page: orders, revenue in shekels (what customers paid: products minus discounts plus delivery; cancelled orders excluded), and best-selling products.",
    inputSchema: { type: "object", properties: { days: { type: "integer", description: "Default 7" } } },
    run: (db, store, a) => {
      const days = Math.min(365, Math.max(1, Number(a.days) || 7));
      const range = lastDays(days);
      const t = salesTotals(db, store.id, range);
      const top = byProduct(db, store.id, range, "ar", 1000).sort((x, y) => y.qty - x.qty).slice(0, 5).map((x) => ({ name: x.name, qty: x.qty }));
      return {
        days, from: range.from, to: range.to, orders: t.orders, revenue_ils: ils(t.sales),
        products_ils: ils(t.products), discounts_ils: ils(t.discounts), delivery_ils: ils(t.delivery), cancelled_orders: t.cancelled, best_sellers: top,
      };
    },
  },
  {
    name: "update_store_info",
    description: "Update the store's WhatsApp number, phone, Instagram, address or opening hours.",
    inputSchema: { type: "object", properties: { whatsapp: { type: "string" }, phone: { type: "string" }, instagram: { type: "string" }, address_ar: { type: "string" }, address_en: { type: "string" }, hours_ar: { type: "string" }, hours_en: { type: "string" } } },
    run: (db, store, a) => {
      const s = { ...store.settings };
      const set = (k: keyof typeof s, v: unknown) => { if (typeof v === "string") (s as any)[k] = v.trim().slice(0, 200); };
      set("whatsapp", a.whatsapp); set("phone", a.phone); set("instagram", a.instagram);
      set("addressAr", a.address_ar); set("addressEn", a.address_en); set("hoursAr", a.hours_ar); set("hoursEn", a.hours_en);
      db.query("UPDATE stores SET settings_json = ? WHERE id = ?").run(JSON.stringify(s), store.id);
      return { whatsapp: s.whatsapp, phone: s.phone, instagram: s.instagram, address_ar: s.addressAr, hours_ar: s.hoursAr };
    },
  },
];
