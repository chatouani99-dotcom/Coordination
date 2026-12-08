// When a master can be booked. Pure functions: the agenda, the desk and the public booking page all ask here.
export type Span = { from: number; to: number };
export type HoursRow = { staffId: string; weekday: number; startMin: number; endMin: number };
export type BreakRow = { staffId: string; weekday: number | null; day: string | null; startMin: number; endMin: number; label: string | null };
export type DayHours = { open: number; close: number; closed: boolean };
/** One date on which the salon works whatever the usual week says: a Monday it is normally closed, or longer hours before a holiday. */
export type OpenDay = { day: string; open: number; close: number };

/** The salon's hours on a calendar day: the exceptional opening for that date when there is one, else the usual week. */
export function hoursOn(day: string, salon: DayHours[], openDays: OpenDay[] = []): DayHours {
  const x = openDays.find((o) => o.day === day);
  return x ? { open: x.open, close: x.close, closed: false } : salon[weekdayOf(day)] ?? { open: 0, close: 0, closed: true };
}

/** 0 = Sunday … 6 = Saturday, for a salon-local calendar day. */
export const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();

/**
 * The hours a master works on a given day, or null for a day off.
 * A master with no schedule at all follows the salon's opening hours; once she has one, a missing weekday is a day off.
 * On an exceptional opening day everybody works the salon's hours for that date: her usual week has no say, a day off still does.
 */
export function workWindow(day: string, salon: DayHours[], hours: HoursRow[], staffId: string, openDays: OpenDay[] = []): Span | null {
  const wd = weekdayOf(day), s = hoursOn(day, salon, openDays);
  if (s.closed) return null;
  if (openDays.some((o) => o.day === day)) return s.open < s.close ? { from: s.open, to: s.close } : null;
  const mine = hours.filter((h) => h.staffId === staffId);
  if (!mine.length) return { from: s.open, to: s.close };
  const h = mine.find((x) => x.weekday === wd);
  if (!h) return null;
  const from = Math.max(h.startMin, s.open), to = Math.min(h.endMin, s.close);
  return from < to ? { from, to } : null;
}

/** Breaks and absences that apply to this master on this day. */
export function blocksOn(day: string, breaks: BreakRow[], staffId: string): (Span & { label: string | null })[] {
  const wd = weekdayOf(day);
  return breaks.filter((b) => b.staffId === staffId && (b.day ? b.day === day : b.weekday === wd)).map((b) => ({ from: b.startMin, to: b.endMin, label: b.label }));
}

const hits = (a: Span, b: Span) => a.from < b.to && b.from < a.to;

/** True when the booking would overlap another client: the one thing nobody may override. */
export const overlapsBusy = (start: number, duration: number, busy: Span[]) => busy.some((b) => hits({ from: start, to: start + duration }, b));

/** Why a booking cannot go there, or null when it can. `busy` are the master's other appointments that day. */
export function placementProblem(start: number, duration: number, window: Span | null, blocks: Span[], busy: Span[]): "off" | "hours" | "break" | "busy" | null {
  if (!window) return "off";
  const span = { from: start, to: start + duration };
  if (span.from < window.from || span.to > window.to) return "hours";
  if (busy.some((b) => hits(span, b))) return "busy";
  if (blocks.some((b) => hits(span, b))) return "break";
  return null;
}

/** Every start time, on a `step`-minute grid, where a booking of `duration` fits. */
export function freeStarts(duration: number, window: Span | null, blocks: Span[], busy: Span[], step = 30, notBefore = 0): number[] {
  if (!window) return [];
  const out: number[] = [];
  for (let t = Math.ceil(Math.max(window.from, notBefore) / step) * step; t + duration <= window.to; t += step)
    if (!placementProblem(t, duration, window, blocks, busy)) out.push(t);
  return out;
}
