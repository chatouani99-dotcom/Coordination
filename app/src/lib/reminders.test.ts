import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ db: {} }));
const { dueReminder } = await import("./reminders");

const H = 3600000;
const at = (h: number) => new Date(Date.UTC(2026, 11, 10, 9) + h * H); // h heures autour de la réunion
const meeting = (scheduledHoursBefore: number, sent: { d3?: boolean; h24?: boolean } = {}) => ({
  startsAt: at(0), createdAt: at(-scheduledHoursBefore), reminder3dSentAt: sent.d3 ? at(-72) : null, reminder24hSentAt: sent.h24 ? at(-24) : null,
});

describe("rappels de réunion", () => {
  it("programmée 10 jours avant : rappel à J-3 puis à 24 h", () => {
    expect(dueReminder(meeting(240), at(-100))).toBe(null);
    expect(dueReminder(meeting(240), at(-71))).toBe("3j");
    expect(dueReminder(meeting(240, { d3: true }), at(-50))).toBe(null);
    expect(dueReminder(meeting(240, { d3: true }), at(-23))).toBe("24h");
  });
  it("programmée 2 jours avant : pas de rappel J-3, seulement celui des 24 h", () => {
    expect(dueReminder(meeting(48), at(-40))).toBe(null);
    expect(dueReminder(meeting(48), at(-23))).toBe("24h");
  });
  it("programmée le jour même : aucun rappel, l'invitation suffit", () => {
    expect(dueReminder(meeting(5), at(-4))).toBe(null);
  });
  it("jamais deux fois, jamais après le début", () => {
    expect(dueReminder(meeting(240, { d3: true, h24: true }), at(-10))).toBe(null);
    expect(dueReminder(meeting(240), at(1))).toBe(null);
  });
  it("si la tâche planifiée a manqué la fenêtre J-3, le rappel des 24 h part quand même", () => {
    expect(dueReminder(meeting(240), at(-20))).toBe("24h");
  });
});
