import { TZ } from "./progress";

// Les heures sont saisies et affichées à l'heure du Maroc, stockées en UTC.

/** Décalage (minutes) entre l'heure du Maroc et UTC à un instant donné. */
function offsetMinutes(at: Date): number {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(at).map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** « 2026-12-03 » + « 10:30 » à l'heure du Maroc → instant UTC. */
export function localToUtc(date: string, time: string): Date {
  const guess = new Date(`${date}T${time}:00Z`);
  return new Date(guess.getTime() - offsetMinutes(guess) * 60000);
}

const fmt = (d: Date, o: Intl.DateTimeFormatOptions, locale = "fr-FR") => new Intl.DateTimeFormat(locale, { timeZone: TZ, ...o }).format(d);
export const localDate = (d: Date) => fmt(d, { year: "numeric", month: "2-digit", day: "2-digit" }, "en-CA");
export const localTime = (d: Date) => fmt(d, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** « jeudi 3 décembre 2026 à 10:30 » */
export const longDateTime = (d: Date) =>
  `${fmt(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} à ${localTime(d)}`;
export const shortDateTime = (d: Date) => `${fmt(d, { day: "2-digit", month: "2-digit", year: "numeric" })} ${localTime(d)}`;
