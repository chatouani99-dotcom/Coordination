// Morocco has kept GMT all year since 20 September 2026. The offset is fixed here rather than read from the
// server's time-zone database, which on shared hosting may still carry the old GMT+1 rule.
const OFFSET_MIN = Number(process.env.NEXT_PUBLIC_SALON_UTC_OFFSET_MIN ?? 0) || 0;
export const OPEN_MIN = 9 * 60;
export const CLOSE_MIN = 21 * 60;
export const SLOT_MIN = 30;

const local = (d: Date) => new Date(d.getTime() + OFFSET_MIN * 60000);
/** Salon-local calendar day (YYYY-MM-DD) for an instant. */
export const salonDay = (d = new Date()): string => local(d).toISOString().slice(0, 10);
/** Minutes since salon-local midnight. */
export const salonMinutes = (d = new Date()): number => { const l = local(d); return l.getUTCHours() * 60 + l.getUTCMinutes(); };
export const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
export function dayLabel(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${day}T12:00:00Z`));
}
export const timeLabel = (d: Date): string => hhmm(salonMinutes(d));
/** 55000 -> "550", 1250 -> "12,50". Amounts are stored in centimes. */
export function mad(cents: number): string {
  const neg = cents < 0, a = Math.abs(cents);
  const whole = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const c = a % 100;
  return `${neg ? "-" : ""}${whole}${c ? "," + String(c).padStart(2, "0") : ""}`;
}
/** "550", "12,5", "12.50" -> centimes; null if not a valid non-negative amount. */
export function parseMad(s: string): number | null {
  const m = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(s.trim().replace(/\s/g, ""));
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}
