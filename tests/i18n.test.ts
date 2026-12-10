import { test, expect } from "bun:test";
import { t } from "../src/i18n/index";

test("piece counts read naturally in English and Arabic", () => {
  expect(t("en", "store.count", { n: 1 })).toBe("1 piece");
  expect(t("en", "store.count", { n: 5 })).toBe("5 pieces");
  expect(t("ar", "store.count", { n: 1 })).toBe("قطعة واحدة");
  expect(t("ar", "store.count", { n: 2 })).toBe("قطعتان");
  expect(t("ar", "store.count", { n: 3 })).toBe("3 قطع");
  expect(t("ar", "store.count", { n: 11 })).toBe("11 قطعة");
  expect(t("en", "home.cat_count", { n: 1 })).toBe("1 piece");
  expect(t("en", "sales.subtitle", { n: 1, pct: 20 })).toBe("1 piece reduced, up to 20% off");
  expect(t("en", "cart.items", { n: 1 })).toBe("1 item");
});
