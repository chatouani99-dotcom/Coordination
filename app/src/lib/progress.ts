import { daysBetween } from "./templates";

export const TZ = "Africa/Casablanca";

/** Date du jour au Maroc, au format AAAA-MM-JJ. */
export function today(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

const clamp = (n: number) => Math.max(0, Math.min(100, Number.isFinite(n) ? n : 0));

type T = { lotId: string; weight: number; verified: number; startDate: string | null; endDate: string | null };
type L = { id: string; weight: number };

/** Avancement théorique d'une tâche à une date : linéaire entre son début et sa fin. */
export function plannedPct(t: Pick<T, "startDate" | "endDate">, on = today()): number {
  if (!t.startDate || !t.endDate) return 0;
  if (on < t.startDate) return 0;
  if (on >= t.endDate) return 100;
  return clamp((daysBetween(t.startDate, on) / (daysBetween(t.startDate, t.endDate) || 1)) * 100);
}

/** Moyenne pondérée des tâches d'un lot. Les poids sont normalisés : seul leur rapport compte. */
export function lotStats(tasks: T[], on = today()) {
  let w = 0, v = 0, pl = 0;
  for (const t of tasks) { w += t.weight; v += t.weight * t.verified; pl += t.weight * plannedPct(t, on); }
  return w ? { verified: v / w, planned: pl / w, count: tasks.length } : { verified: 0, planned: 0, count: 0 };
}

/** Moyenne pondérée des lots d'un site. Un lot sans tâche ne compte pas. */
export function projectStats(lots: L[], tasks: T[], on = today()) {
  let W = 0, V = 0, PL = 0;
  const byLot = new Map<string, ReturnType<typeof lotStats>>();
  for (const l of lots) {
    const s = lotStats(tasks.filter((t) => t.lotId === l.id), on);
    byLot.set(l.id, s);
    if (!s.count) continue;
    W += l.weight; V += l.weight * s.verified; PL += l.weight * s.planned;
  }
  const late = tasks.filter((t) => t.endDate && t.endDate < on && t.verified < 100).length;
  return { verified: W ? V / W : 0, planned: W ? PL / W : 0, late, byLot };
}
