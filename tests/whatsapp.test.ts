import { test, expect } from "bun:test";
import { normalizePhone, waLink } from "../src/orders/whatsapp";

test("normalizePhone handles local Palestinian and Israeli formats", () => {
  expect(normalizePhone("059 123 4567")).toBe("970591234567");
  expect(normalizePhone("0591234567")).toBe("970591234567");
  expect(normalizePhone("+970591234567")).toBe("970591234567");
  expect(normalizePhone("00970 59-123-4567")).toBe("970591234567");
  expect(normalizePhone("+972 52-123-4567")).toBe("972521234567");
  expect(normalizePhone("(056) 123 4567")).toBe("970561234567");
});

test("normalizePhone rejects junk", () => {
  expect(normalizePhone("123")).toBeNull();
  expect(normalizePhone("")).toBeNull();
  expect(normalizePhone("call me")).toBeNull();
  expect(normalizePhone("05912345678901234")).toBeNull();
});

test("normalizePhone accepts Arabic-Indic digits", () => {
  expect(normalizePhone("٠٥٩١٢٣٤٥٦٧")).toBe("970591234567");
});

test("waLink encodes Arabic text", () => {
  const link = waLink("0591234567", "مرحباً\nفستان");
  expect(link.startsWith("https://wa.me/970591234567?text=")).toBe(true);
  expect(decodeURIComponent(link.split("text=")[1])).toBe("مرحباً\nفستان");
});

test("waLink with invalid phone returns null", () => {
  expect(waLink("12", "x")).toBeNull();
});
