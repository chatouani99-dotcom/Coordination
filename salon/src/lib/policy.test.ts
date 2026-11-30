import { expect, test } from "vitest";
import { discountNeedsApproval, overlaps } from "./policy";

test("cashier discount limit", () => {
  expect(discountNeedsApproval("cashier", 40000, 4000)).toBe(false);
  expect(discountNeedsApproval("cashier", 40000, 4100)).toBe(true);
  expect(discountNeedsApproval("manager", 40000, 40000)).toBe(false);
});
test("overlap", () => {
  expect(overlaps(600, 60, 660, 60)).toBe(false);
  expect(overlaps(600, 90, 660, 60)).toBe(true);
  expect(overlaps(660, 60, 600, 90)).toBe(true);
});
