import { expect, test } from "vitest";
import { overlaps } from "./policy";

test("overlap", () => {
  expect(overlaps(600, 60, 660, 60)).toBe(false);
  expect(overlaps(600, 90, 660, 60)).toBe(true);
  expect(overlaps(660, 60, 600, 90)).toBe(true);
});
