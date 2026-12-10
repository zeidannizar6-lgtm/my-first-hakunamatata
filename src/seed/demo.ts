import { withActor } from "../catalog/stock-log";
// Seeds a fully filled-in demo store ("Maison Layla", fictional) so the platform can be shown before a real store's content is loaded.
// Usage: bun src/seed/demo.ts            (uses data/store.db)
import type { Database } from "bun:sqlite";
import sharp from "sharp";
import { join, dirname } from "node:path";
import { mkdirSync } from "node:fs";
import { openDb } from "../db/index";
import { createProduct, createCategory, addImage, type ProductInput } from "../catalog/products";
import { saveUpload } from "../catalog/images";
import { setPageContent } from "../catalog/content";
import { createZone, DEFAULT_ZONES } from "../orders/zones";
import { hashPassword } from "../auth/password";
import { randomToken } from "../auth/session";
import { DEFAULT_THEME } from "../types";
import { garmentSvg, type Garment } from "./garments";

type Seed = { cat: string; ar: string; en: string; descAr: string; descEn: string; price: number; old?: number; kind: Garment; color: string; bg: string; sizes: string[]; colors: string[]; stock?: number };

const CATS = [
  { slug: "women", ar: "نسائي", en: "Women" },
  { slug: "abayas", ar: "عبايات", en: "Abayas" },
  { slug: "men", ar: "رجالي", en: "Men" },
  { slug: "accessories", ar: "إكسسوارات", en: "Accessories" },
];

const W = ["S", "M", "L", "XL"];
const PRODUCTS: Seed[] = [
  { cat: "abayas", ar: "عباية كريب سوداء بأكمام واسعة", en: "Black crepe abaya, wide sleeves", descAr: "كريب ناعم لا يتجعد، بأكمام واسعة وحواف مزينة بخيط ذهبي خفيف.", descEn: "Soft crepe that doesn't crease, with wide sleeves and a fine gold-thread trim.", price: 26000, kind: "abaya", color: "#1f1c22", bg: "#e7e1ea", sizes: ["52", "54", "56", "58"], colors: ["أسود"] },
  { cat: "women", ar: "فستان سهرة بلون الزيتون", en: "Olive evening dress", descAr: "قصّة منسدلة بخصر محدد، مناسب للسهرات والمناسبات.", descEn: "Flowing cut with a defined waist, made for evenings and occasions.", price: 22000, old: 29000, kind: "dress", color: "#5b6b3a", bg: "#ece9df", sizes: W, colors: ["زيتي"] },
  { cat: "women", ar: "معطف صوف طويل بلون الجمل", en: "Long camel wool coat", descAr: "صوف مخلوط دافئ، بطانة كاملة وأزرار أمامية.", descEn: "Warm wool blend, fully lined, front buttons.", price: 38000, kind: "coat", color: "#b58550", bg: "#efe7dc", sizes: W, colors: ["جملي"] },
  { cat: "abayas", ar: "عباية مطرزة بلون الكحلي", en: "Embroidered navy abaya", descAr: "تطريز يدوي على الأكمام، قماش خفيف مناسب لكل المواسم.", descEn: "Hand embroidery on the sleeves, light fabric for every season.", price: 31000, old: 36000, kind: "abaya", color: "#22304f", bg: "#e3e6ee", sizes: ["52", "54", "56", "58"], colors: ["كحلي"] },
  { cat: "men", ar: "قميص قطن أبيض كلاسيكي", en: "Classic white cotton shirt", descAr: "قطن 100% بياقة كلاسيكية، مريح طوال اليوم.", descEn: "100% cotton with a classic collar, comfortable all day.", price: 9000, kind: "shirt", color: "#f4f2ee", bg: "#dfe4e6", sizes: W, colors: ["أبيض", "سماوي"] },
  { cat: "women", ar: "كنزة تريكو بلون التوت", en: "Mulberry knit sweater", descAr: "تريكو ناعم وسميك، قصّة واسعة قليلاً.", descEn: "Soft, chunky knit with a slightly relaxed fit.", price: 12000, old: 15000, kind: "sweater", color: "#8e3b5c", bg: "#efe4ea", sizes: ["S", "M", "L"], colors: ["توتي"] },
  { cat: "men", ar: "جاكيت جينز داكن", en: "Dark denim jacket", descAr: "جينز متين بغسلة داكنة وجيوب أمامية.", descEn: "Sturdy dark-wash denim with front pockets.", price: 17000, kind: "jacket", color: "#2f4766", bg: "#e4e7ec", sizes: W, colors: ["أزرق"] },
  { cat: "accessories", ar: "شال حرير بلون الرمل", en: "Sand silk scarf", descAr: "حرير خفيف بأطراف مهدبة، يناسب الحجاب أو الرقبة.", descEn: "Light silk with fringed ends, for hijab or neck.", price: 6500, kind: "scarf", color: "#d6bf95", bg: "#f1ece4", sizes: [], colors: ["رملي", "وردي"] },
  { cat: "men", ar: "بنطال قماش رمادي", en: "Grey tailored trousers", descAr: "قماش ناعم بقصّة مستقيمة، مناسب للعمل والمناسبات.", descEn: "Smooth fabric, straight cut, for work and occasions.", price: 11000, kind: "trousers", color: "#6d6f73", bg: "#e7e7e5", sizes: ["30", "32", "34", "36"], colors: ["رمادي"] },
  { cat: "accessories", ar: "حقيبة جلد بنية", en: "Brown leather tote", descAr: "جلد طبيعي بمقابض متينة وجيب داخلي بسحاب.", descEn: "Genuine leather, sturdy handles, inner zip pocket.", price: 19000, old: 24000, kind: "bag", color: "#7a4a2c", bg: "#efe6de", sizes: [], colors: ["بني"] },
  { cat: "women", ar: "فستان قطن مزهر بلون السماء", en: "Sky-blue cotton day dress", descAr: "قطن خفيف للنهار، بأكمام قصيرة وخصر مطاطي.", descEn: "Light cotton for daytime, short sleeves, elastic waist.", price: 14000, kind: "dress", color: "#8fb3cf", bg: "#e6edf2", sizes: W, colors: ["سماوي"] },
  { cat: "men", ar: "تيشيرت قطن بلون الزيتون", en: "Olive cotton T-shirt", descAr: "قطن ثقيل بقصّة مريحة.", descEn: "Heavyweight cotton, relaxed fit.", price: 5500, kind: "tshirt", color: "#5e6b45", bg: "#e8eae2", sizes: W, colors: ["زيتي", "أسود"] },
  { cat: "abayas", ar: "عباية كتان بيج", en: "Beige linen abaya", descAr: "كتان طبيعي يتنفس، مثالي للصيف.", descEn: "Breathable natural linen, ideal for summer.", price: 24000, kind: "abaya", color: "#cdb89a", bg: "#f0ebe3", sizes: ["52", "54", "56"], colors: ["بيج"] },
  { cat: "women", ar: "جاكيت قصير بلون العاجي", en: "Ivory cropped jacket", descAr: "قصّة قصيرة أنيقة تنسق مع الفساتين والجينز.", descEn: "A neat cropped cut that pairs with dresses and denim.", price: 16000, kind: "jacket", color: "#ece4d4", bg: "#e2dde6", sizes: ["S", "M", "L"], colors: ["عاجي"] },
  { cat: "men", ar: "معطف رجالي كحلي", en: "Men's navy overcoat", descAr: "صوف مخلوط بقصّة طويلة كلاسيكية.", descEn: "Wool blend in a classic long cut.", price: 42000, old: 52000, kind: "coat", color: "#1f2a44", bg: "#e3e5ea", sizes: W, colors: ["كحلي"] },
  { cat: "accessories", ar: "شال صوف بلون الخمري", en: "Burgundy wool shawl", descAr: "صوف دافئ وناعم، مقاس كبير.", descEn: "Warm, soft wool in a generous size.", price: 7500, kind: "scarf", color: "#6e2335", bg: "#efe3e6", sizes: [], colors: ["خمري"], stock: 1 },
];

async function image(storeId: number, kind: Garment, color: string, bg: string, variant: number, width: number): Promise<string> {
  const png = await sharp(Buffer.from(garmentSvg(kind, color, bg, variant))).resize({ width }).png().toBuffer();
  const { pathBase } = await saveUpload(storeId, new Blob([png]));
  return pathBase;
}

export async function seedDemo(db: Database, opts: { imageWidth?: number; domains?: string[] } = {}): Promise<{ storeId: number; password: string }> {
  const width = opts.imageWidth ?? 1600;
  const existing = db.query("SELECT id FROM stores WHERE slug = 'demo'").get() as any;
  if (existing) db.query("DELETE FROM stores WHERE id = ?").run(existing.id);
  db.query("DELETE FROM users WHERE email = 'owner@demo.local'").run();

  const theme = { ...DEFAULT_THEME };
  const settings = {
    whatsapp: "0590000000", phone: "", instagram: "maison.layla.demo",
    addressAr: "شارع عين سارة، الخليل", addressEn: "Ein Sara Street, Hebron",
    mapUrl: "https://maps.google.com/?q=Ein+Sara+Street+Hebron",
    hoursAr: "يومياً 10 صباحاً – 10 مساءً، الجمعة من 2 ظهراً", hoursEn: "Daily 10am – 10pm, Fridays from 2pm",
    aiEnabled: false,
  };
  const storeId = (db.query("INSERT INTO stores (slug, name, default_locale, theme_json, settings_json) VALUES ('demo', 'Maison Layla', 'ar', ?, ?) RETURNING id")
    .get(JSON.stringify(theme), JSON.stringify(settings)) as any).id as number;
  for (const d of opts.domains ?? []) db.query("INSERT INTO store_domains (domain, store_id) VALUES (?, ?)").run(d, storeId);
  for (const z of DEFAULT_ZONES) createZone(db, storeId, z);

  const catIds = new Map<string, number>();
  for (const c of CATS) catIds.set(c.slug, createCategory(db, storeId, { nameAr: c.ar, nameEn: c.en, slug: c.slug }));

  // Insert oldest first so the list order matches the array (newest = first item).
  for (let i = PRODUCTS.length - 1; i >= 0; i--) {
    const p = PRODUCTS[i];
    const sizes = p.sizes.length ? p.sizes : [""];
    const input: ProductInput = {
      categoryId: catIds.get(p.cat)!, nameAr: p.ar, nameEn: p.en, descAr: p.descAr, descEn: p.descEn,
      price: p.price, oldPrice: p.old ?? null, saleEndsAt: null, visible: true,
      variants: sizes.flatMap((size, si) => p.colors.map((color, ci) => ({ size, color, stock: p.stock ?? (si + ci === 2 ? 0 : 2 + ((si + i) % 4)) }))),
    };
    const id = withActor(db, { label: "Store setup", reason: "Demo products" }, () => createProduct(db, storeId, input));
    addImage(db, storeId, id, await image(storeId, p.kind, p.color, p.bg, i, width));
    addImage(db, storeId, id, await image(storeId, p.kind, p.color, "#f5f3f0", i + 1, width));
  }

  const hero = await image(storeId, "abaya", "#2a2230", "#d9cfd8", 2, width);
  setPageContent(db, storeId, "hero_image", hero, hero);
  setPageContent(db, storeId, "hero_title", "تشكيلة الشتاء وصلت", "The winter edit is here");
  setPageContent(db, storeId, "hero_subtitle", "عبايات، معاطف وقطع يومية مختارة بعناية من محلنا في الخليل، تصلك إلى باب البيت.", "Abayas, coats and everyday pieces picked in our Hebron shop, delivered to your door.");
  setPageContent(db, storeId, "about_body",
    "بدأت ميزون ليلى كمحل صغير في الخليل عام 2009. اليوم نختار كل قطعة بأنفسنا من مصانع نعرفها ونثق بها.\n\nنؤمن أن الملابس الجيدة لا يجب أن تكون معقدة: قماش مريح، قصّات تدوم، وأسعار عادلة. زورونا في المحل أو اطلبوا أونلاين ونوصل لكل المدن.",
    "Maison Layla started as a small shop in Hebron in 2009. Today we still pick every piece ourselves, from workshops we know and trust.\n\nWe believe good clothes don't need to be complicated: comfortable fabric, cuts that last and fair prices. Visit the shop or order online, and we deliver to every city.");
  const about = await image(storeId, "coat", "#b58550", "#e9e2d8", 4, width);
  setPageContent(db, storeId, "about_image", about, about);

  const password = randomToken(9);
  db.query("INSERT INTO users (store_id, email, password_hash, role) VALUES (?, 'owner@demo.local', ?, 'owner')").run(storeId, await hashPassword(password));
  return { storeId, password };
}

if (import.meta.main) {
  const dbPath = process.env.DB_PATH ?? join(import.meta.dir, "..", "..", "data", "store.db");
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = openDb(dbPath);
  const domains = process.argv.slice(2);
  const { password } = await seedDemo(db, { domains });
  console.log("Demo store ready: http://demo.localhost:3000");
  console.log(`Owner panel: http://demo.localhost:3000/admin  (owner@demo.local / ${password})`);
}
