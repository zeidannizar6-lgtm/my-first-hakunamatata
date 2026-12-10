import { makeTestDb, makeStore, request } from "./helpers";
import { createApp } from "../src/server";
import { createUser, createSession, sessionCookie } from "../src/auth/session";
import { createZone } from "../src/orders/zones";
import type { ProductInput } from "../src/catalog/products";

export const input = (over: Partial<ProductInput> = {}): ProductInput => ({ categoryId: null, nameAr: "فستان", nameEn: "Dress", descAr: "", descEn: "", price: 10000, oldPrice: null, saleEndsAt: null, visible: true, variants: [{ size: "M", color: "", stock: 5 }], ...over });

export async function setup(rules: Record<string, unknown> = {}) {
  const db = makeTestDb();
  const store = makeStore(db, { slug: "alpha", name: "Alpha" });
  db.query("UPDATE stores SET settings_json = json_patch(settings_json, ?) WHERE id = ?").run(JSON.stringify(rules), store.id);
  const ownerId = await createUser(db, { storeId: store.id, email: "owner@alpha.ps", password: "correct-horse", role: "owner" });
  const s = createSession(db, ownerId);
  const zone = createZone(db, store.id, { cityAr: "الخليل", cityEn: "Hebron", fee: 2000 });
  return { db, store, zone, app: createApp(db), owner: { cookie: sessionCookie(s.id).split(";")[0], csrf: s.csrf } };
}
export type Env = Awaited<ReturnType<typeof setup>>;
export const shop = async (env: Env, path: string) => (await request(env.app, /[?&]lang=/.test(path) ? path : `${path}${path.includes("?") ? "&" : "?"}lang=en`, {}, "alpha.localhost")).text();
export const owner = (env: Env, path: string) => request(env.app, path, { headers: { cookie: env.owner.cookie } }, "alpha.localhost");
export function post(env: Env, path: string, fields: Record<string, string | string[]>, asOwner = true) {
  const fd = new FormData(); if (asOwner) fd.set("_csrf", env.owner.csrf);
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) fd.append(k, x);
  return request(env.app, path, { method: "POST", body: fd, headers: asOwner ? { cookie: env.owner.cookie } : {} }, "alpha.localhost");
}

