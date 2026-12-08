import "server-only";
import { cache } from "react";
import { db } from "@/db";
import { settings } from "@/db/schema";

/** One day of the week in the salon's opening hours (index 0 = Sunday). */
export type DayHours = { open: number; close: number; closed: boolean };
/** A date on which the salon works whatever the usual week says. */
export type OpenDay = { day: string; open: number; close: number };
export type Settings = {
  salon: { name: string; tagline: string; address: string; phone: string; whatsapp: string; receiptFooter: string; mapUrl: string };
  hours: DayHours[];
  openDays: OpenDay[];
  payments: { methods: ("cash" | "card" | "transfer")[] };
  discountLimitPct: number;
  loyalty: { enabled: boolean; pointsPer10Mad: number; pointValueCents: number; minRedeem: number };
  // `masters`: may a master add appointments in her own column — straight away, as a request the desk confirms, or not at all.
  booking: { enabled: boolean; leadMinutes: number; daysAhead: number; needsConfirmation: boolean; masters: "direct" | "approval" | "off" };
  // Dirham centimes given for one unit of each foreign currency; 0 means the currency is not accepted.
  currencies: { EUR: number; USD: number; GBP: number };
  security: { salonCodeHash: string | null };
  backup: { lastAt: string | null; lastFile: string | null; lastBytes: number };
};
const day = (closed = false): DayHours => ({ open: 600, close: 1320, closed });
export const DEFAULTS: Settings = {
  salon: { name: "VELOURS DE MOSCOU", tagline: "Nails & Lashes", address: "", phone: "", whatsapp: "", receiptFooter: "Merci de votre visite", mapUrl: "https://maps.app.goo.gl/AX5oKx233gW5e6yr9" },
  hours: [day(), day(), day(), day(), day(), day(), day()],
  openDays: [],
  payments: { methods: ["cash"] },
  discountLimitPct: 10,
  loyalty: { enabled: false, pointsPer10Mad: 1, pointValueCents: 100, minRedeem: 50 },
  booking: { enabled: false, leadMinutes: 120, daysAhead: 30, needsConfirmation: true, masters: "direct" },
  // About 2 % under the Bank Al-Maghrib reference of late November 2026, so changing the notes costs the salon nothing.
  currencies: { EUR: 1070, USD: 975, GBP: 1275 },
  security: { salonCodeHash: null },
  backup: { lastAt: null, lastFile: null, lastBytes: 0 },
};

/** Stored values over the defaults, section by section, so a new option never breaks an older database. */
export const getSettings = cache(async (): Promise<Settings> => {
  const rows = await db.select().from(settings);
  const out = structuredClone(DEFAULTS) as Record<string, unknown>;
  for (const r of rows) {
    if (!(r.key in out)) continue;
    const base = out[r.key];
    out[r.key] = base && typeof base === "object" && !Array.isArray(base) ? { ...(base as object), ...(r.value as object) } : r.value;
  }
  return out as Settings;
});
export async function saveSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  await db.insert(settings).values({ key, value, updatedAt: new Date() }).onDuplicateKeyUpdate({ set: { value, updatedAt: new Date() } });
}
/** Agenda bounds: the earliest opening and latest closing of the week. */
export function agendaRange(hours: DayHours[], openDays: OpenDay[] = []) {
  const open = [...hours.filter((h) => !h.closed), ...openDays];
  if (!open.length) return { from: 540, to: 1260 };
  return { from: Math.floor(Math.min(...open.map((h) => h.open)) / 60) * 60, to: Math.ceil(Math.max(...open.map((h) => h.close)) / 60) * 60 };
}
