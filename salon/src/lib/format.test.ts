import { expect, test } from "vitest";
import { addDays, hhmm, mad, parseMad, salonDay, salonMinutes } from "./format";

test("money", () => {
  expect(mad(55000)).toBe("550");
  expect(mad(100000)).toBe("1 000");
  expect(mad(1250)).toBe("12,50");
  expect(mad(-5000)).toBe("-50");
  expect(parseMad("550")).toBe(55000);
  expect(parseMad("12,5")).toBe(1250);
  expect(parseMad("12.05")).toBe(1205);
  expect(parseMad("1 000")).toBe(100000);
  expect(parseMad("-3")).toBeNull();
  expect(parseMad("abc")).toBeNull();
});
test("days", () => {
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  expect(hhmm(570)).toBe("09:30");
  // Morocco is on GMT all year: late evening UTC is the same day at the salon.
  expect(salonDay(new Date("2026-12-01T23:30:00Z"))).toBe("2026-12-01");
  expect(salonMinutes(new Date("2026-12-01T23:30:00Z"))).toBe(1410);
});
