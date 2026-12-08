import { expect, test } from "vitest";
import { blocksOn, freeStarts, hoursOn, placementProblem, weekdayOf, workWindow, type DayHours } from "./availability";

const salon: DayHours[] = Array.from({ length: 7 }, (_, i) => ({ open: 600, close: 1320, closed: i === 0 })); // closed on Sunday
const TUE = "2026-12-01", SUN = "2026-12-06", WED = "2026-12-02";

test("weekday of a calendar day", () => { expect(weekdayOf(TUE)).toBe(2); expect(weekdayOf(SUN)).toBe(0); });

test("a master without a schedule follows the salon; with one, missing days are days off", () => {
  expect(workWindow(TUE, salon, [], "lisa")).toEqual({ from: 600, to: 1320 });
  expect(workWindow(SUN, salon, [], "lisa")).toBeNull();
  const hours = [{ staffId: "lisa", weekday: 2, startMin: 660, endMin: 1500 }];
  expect(workWindow(TUE, salon, hours, "lisa")).toEqual({ from: 660, to: 1320 }); // never later than the salon closes
  expect(workWindow(WED, salon, hours, "lisa")).toBeNull();
  expect(workWindow(WED, salon, hours, "anastasia")).toEqual({ from: 600, to: 1320 });
});

test("weekly breaks and one-off absences", () => {
  const breaks = [
    { staffId: "lisa", weekday: 2, day: null, startMin: 780, endMin: 840, label: "Déjeuner" },
    { staffId: "lisa", weekday: null, day: WED, startMin: 600, endMin: 1320, label: "Congé" },
  ];
  expect(blocksOn(TUE, breaks, "lisa")).toEqual([{ from: 780, to: 840, label: "Déjeuner" }]);
  expect(blocksOn(WED, breaks, "lisa")).toHaveLength(1);
  expect(blocksOn(TUE, breaks, "anastasia")).toEqual([]);
});

test("placement and free starts", () => {
  const w = { from: 600, to: 720 }, lunch = [{ from: 660, to: 690 }];
  expect(placementProblem(600, 60, null, [], [])).toBe("off");
  expect(placementProblem(690, 60, w, [], [])).toBe("hours");
  expect(placementProblem(630, 60, w, lunch, [])).toBe("break");
  expect(placementProblem(600, 60, w, [], [{ from: 630, to: 700 }])).toBe("busy");
  expect(placementProblem(600, 60, w, lunch, [])).toBeNull(); // ends exactly when the break starts
  expect(freeStarts(30, w, lunch, [{ from: 600, to: 630 }])).toEqual([630, 690]);
  expect(freeStarts(30, w, [], [], 30, 650)).toEqual([660, 690]);
  expect(freeStarts(30, null, [], [])).toEqual([]);
});

test("an exceptional opening day opens a closed weekday for the whole team, on that date only", () => {
  const open = [{ day: SUN, open: 660, close: 1080 }];
  expect(hoursOn(SUN, salon, open)).toEqual({ open: 660, close: 1080, closed: false });
  expect(hoursOn("2026-12-13", salon, open).closed).toBe(true);
  expect(workWindow(SUN, salon, [], "lisa")).toBeNull();
  expect(workWindow(SUN, salon, [], "lisa", open)).toEqual({ from: 660, to: 1080 });
  // A master with her own week (Tuesday only) is still bookable on the exceptional Sunday, and her Tuesday is untouched.
  const own = [{ staffId: "ana", weekday: 2, startMin: 720, endMin: 1080 }];
  expect(workWindow(SUN, salon, own, "ana", open)).toEqual({ from: 660, to: 1080 });
  expect(workWindow(TUE, salon, own, "ana", open)).toEqual({ from: 720, to: 1080 });
  expect(workWindow("2026-12-13", salon, own, "ana", open)).toBeNull();
  // A day off on that date still blocks her.
  const off = blocksOn(SUN, [{ staffId: "ana", weekday: null, day: SUN, startMin: 0, endMin: 1439, label: null }], "ana");
  expect(freeStarts(60, workWindow(SUN, salon, own, "ana", open), off, [])).toEqual([]);
  expect(freeStarts(60, workWindow(SUN, salon, [], "lisa", open), [], []).length).toBeGreaterThan(0);
});
