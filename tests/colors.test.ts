import { test, expect } from "bun:test";
import { colorLabel } from "../src/catalog/colors";

test("common Arabic colour names show in English on the English site, and the other way round", () => {
  expect(colorLabel("أسود", "en")).toBe("Black");
  expect(colorLabel("بني غامق", "en")).toBe("Dark brown");
  expect(colorLabel("Navy", "ar")).toBe("كحلي");
  expect(colorLabel("أسود", "ar")).toBe("أسود");
});

test("owners can write both names with a bar, and unknown names stay as typed", () => {
  expect(colorLabel("زهري فاتح | Blush", "en")).toBe("Blush");
  expect(colorLabel("زهري فاتح | Blush", "ar")).toBe("زهري فاتح");
  expect(colorLabel("Blush | زهري فاتح", "ar")).toBe("زهري فاتح");
  expect(colorLabel("Pistachio", "ar")).toBe("Pistachio");
  expect(colorLabel("", "en")).toBe("");
});

test("every colour used by the demo store has an English name", () => {
  for (const c of ["سكري", "خمري", "كحلي", "مرجاني", "أخضر", "أخضر زيتي", "بيج", "بني", "أصفر", "أبيض", "رمادي", "أسود", "بني غامق", "بني فاتح"]) expect(colorLabel(c, "en")).not.toBe(c);
});
