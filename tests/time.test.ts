import { test, expect } from "bun:test";
import { localInputToIso, isoToLocalInput } from "../src/catalog/time";
test("shop clock (Palestine) round-trips through UTC, in winter and summer", () => {
  expect(localInputToIso("2026-12-24T18:00")).toBe("2026-12-24T16:00:00.000Z");
  expect(localInputToIso("2026-07-01T18:00")).toBe("2026-07-01T15:00:00.000Z");
  expect(isoToLocalInput("2026-12-24T16:00:00.000Z")).toBe("2026-12-24T18:00");
  expect(localInputToIso("nope")).toBeNull();
});
