import { test, expect } from "bun:test";
import { countryOf } from "../src/reports/geo";
import { browserOf, osOf } from "../src/reports/visit-log";

test("country lookup works for IPv4, IPv6 and bad input", () => {
  expect(countryOf("8.8.8.8")).toBe("US");
  expect(countryOf("213.6.1.1")).toBe("PS");
  expect(countryOf("2a00:1450:4001::1")).toBe("IE");
  expect(countryOf("local")).toBe("");
  expect(countryOf("999.1.1.1")).toBe("");
});

test("browser and system names", () => {
  const ig = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0";
  expect(browserOf(ig)).toBe("Instagram app");
  expect(osOf(ig)).toBe("iPhone · iOS 18");
  const and = "Mozilla/5.0 (Linux; Android 14; SM-A546E Build/UP1A) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
  expect(browserOf(and)).toBe("Chrome 131");
  expect(osOf(and)).toBe("Android 14 · SM-A546E");
});
