import { describe, expect, it } from "vitest";
import { lotStats, plannedPct, projectStats } from "./progress";

const t = (lotId: string, weight: number, verified: number, startDate = "2026-01-01", endDate = "2026-01-11") =>
  ({ lotId, weight, verified, startDate, endDate });

describe("avancement", () => {
  it("prévu : 0 avant le début, linéaire ensuite, 100 à la fin", () => {
    expect(plannedPct(t("a", 1, 0), "2025-12-31")).toBe(0);
    expect(plannedPct(t("a", 1, 0), "2026-01-06")).toBe(50);
    expect(plannedPct(t("a", 1, 0), "2026-01-11")).toBe(100);
  });
  it("lot : moyenne pondérée des tâches", () => {
    expect(lotStats([t("a", 3, 100), t("a", 1, 0)], "2026-01-01").verified).toBe(75);
  });
  it("site : les poids des lots sont normalisés et un lot vide ne compte pas", () => {
    const lots = [{ id: "a", weight: 20 }, { id: "b", weight: 60 }, { id: "vide", weight: 500 }];
    const s = projectStats(lots, [t("a", 1, 100), t("b", 1, 0)], "2026-01-01");
    expect(s.verified).toBe(25);
  });
  it("compte les tâches hors délai non terminées", () => {
    const s = projectStats([{ id: "a", weight: 1 }], [t("a", 1, 80), t("a", 1, 100)], "2026-02-01");
    expect(s.late).toBe(1);
  });
});
