"use server";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appointments, services, staff, type ApptItem } from "@/db/schema";
import { guarded, phone, refuse, upsertClient, type Result } from "@/lib/action-kit";
import { freeStarts, overlapsBusy, placementProblem } from "@/lib/availability";
import { newId } from "@/lib/crypto";
import { addDays, isDay, salonDay, salonMinutes } from "@/lib/format";
import { dayPicture } from "@/lib/schedule";
import { getSettings } from "@/lib/settings";
import { allowAttempt, clientIp } from "@/lib/throttle";

// Called by anyone on the internet: every input is checked, nothing about other clients is ever returned,
// and one address can only ask so many times.
const STEP = 30;

async function bookable(serviceIds: string[]) {
  const svc = await db.select().from(services).where(and(inArray(services.id, serviceIds), eq(services.active, true)));
  if (!serviceIds.length || svc.length !== new Set(serviceIds).size) refuse("Unknown service.");
  const duration = Math.max(30, Math.ceil(svc.reduce((n, s) => n + s.durationMin, 0) / 15) * 15);
  return { svc, duration };
}
const activeMasters = () => db.select({ id: staff.id, name: staff.name }).from(staff).where(and(eq(staff.role, "master"), eq(staff.active, true))).orderBy(asc(staff.createdAt), asc(staff.name));
/** Earliest minute bookable on `day`: never in the past, and not sooner than the salon's notice period. */
function notBefore(day: string, leadMinutes: number): number | null {
  const today = salonDay();
  if (day < today) return null;
  const at = salonMinutes() + leadMinutes;
  if (day === today) return at;
  return day === addDays(today, 1) ? Math.max(0, at - 1440) : 0;
}

export type Slots = { error?: string; times?: { startMin: number; masterIds: string[] }[] };
/** Free times on one day for these services, with which masters could take each. No names, no bookings. */
export async function publicSlots(day: string, serviceIds: string[], masterId: string | null): Promise<Slots> {
  const s = await getSettings();
  if (!s.booking.enabled) return { error: "Online booking is closed." };
  if (!(await allowAttempt(`slots:${await clientIp()}`, 120, 600, 600))) return { error: "Too many attempts. Try again later." };
  const ids = z.array(z.string().uuid()).min(1).max(8).safeParse(serviceIds);
  if (!isDay(day) || !ids.success || day > addDays(salonDay(), s.booking.daysAhead)) return { error: "Check the fields." };
  const from = notBefore(day, s.booking.leadMinutes);
  if (from === null) return { times: [] };
  try {
    const { duration } = await bookable(ids.data);
    const masters = (await activeMasters()).filter((m) => !masterId || m.id === masterId);
    const pics = await dayPicture(db, day, s.hours, masters.map((m) => m.id), s.openDays);
    const byTime = new Map<number, string[]>();
    for (const m of masters) {
      const p = pics.get(m.id)!;
      for (const t of freeStarts(duration, p.window, p.blocks, p.busy, STEP, from)) byTime.set(t, [...(byTime.get(t) ?? []), m.id]);
    }
    return { times: [...byTime.entries()].sort((a, b) => a[0] - b[0]).map(([startMin, masterIds]) => ({ startMin, masterIds })) };
  } catch { return { error: "Check the fields." }; }
}

const bookInput = z.object({
  day: z.string().refine(isDay), startMin: z.number().int().min(0).max(1439), serviceIds: z.array(z.string().uuid()).min(1).max(8),
  masterId: z.string().uuid().nullable(), name: z.string().trim().min(2).max(80), phone, note: z.string().trim().max(200),
  website: z.string().max(0), // left empty by people, filled by form-filling robots
});
export async function publicBook(input: z.input<typeof bookInput>): Promise<Result & { status?: "booked" | "pending" }> {
  return guarded(async () => {
    const s = await getSettings();
    if (!s.booking.enabled) refuse("Online booking is closed.");
    // Per address, and for the whole site: a flood of fake requests stops by itself, and the desk keeps working.
    if (!(await allowAttempt(`book:${await clientIp()}`, 6, 3600, 3600)) || !(await allowAttempt("book:all", 40, 3600, 1800))) refuse("Too many attempts. Try again later.");
    const v = bookInput.parse(input);
    const tel = v.phone ?? refuse("Your phone number is needed to confirm.");
    if (tel.replace(/\D/g, "").length < 9) refuse("Your phone number is needed to confirm.");
    const from = notBefore(v.day, s.booking.leadMinutes);
    if (from === null || v.startMin < from || v.day > addDays(salonDay(), s.booking.daysAhead)) refuse("This time is no longer available.");
    const { svc, duration } = await bookable(v.serviceIds);
    // The same request sent twice (a retry on a weak connection) is one booking.
    const [twin] = await db.select({ status: appointments.status }).from(appointments)
      .where(and(eq(appointments.clientPhone, tel), eq(appointments.day, v.day), eq(appointments.startMin, v.startMin), inArray(appointments.status, ["booked", "pending"])));
    if (twin) return { ok: true, status: twin.status } as Result;
    // One phone number holds at most three upcoming bookings: enough for a real client, useless for blocking the agenda.
    const upcoming = await db.select({ id: appointments.id }).from(appointments)
      .where(and(eq(appointments.clientPhone, tel), inArray(appointments.status, ["booked", "pending"])));
    if (upcoming.length >= 3) refuse("You already have bookings waiting. Call the salon to change them.");

    const status = s.booking.needsConfirmation ? "pending" as const : "booked" as const;
    await db.transaction(async (tx) => {
      const candidates = (await tx.select({ id: staff.id }).from(staff).where(and(eq(staff.role, "master"), eq(staff.active, true))).orderBy(asc(staff.createdAt), asc(staff.name)).for("update"))
        .filter((m) => !v.masterId || m.id === v.masterId);
      const pics = await dayPicture(tx, v.day, s.hours, candidates.map((m) => m.id), s.openDays);
      // "No preference" goes to the free master with the lightest day.
      const free = candidates.filter((m) => { const p = pics.get(m.id)!; return !overlapsBusy(v.startMin, duration, p.busy) && !placementProblem(v.startMin, duration, p.window, p.blocks, p.busy); })
        .sort((a, b) => pics.get(a.id)!.busy.length - pics.get(b.id)!.busy.length);
      const master = free[0] ?? refuse("This time is no longer available.");
      const items: ApptItem[] = v.serviceIds.map((id) => { const x = svc.find((y) => y.id === id)!; return { serviceId: x.id, name: x.name, priceCents: x.priceCents, durationMin: x.durationMin }; });
      const clientId = await upsertClient(tx, v.name, tel);
      await tx.insert(appointments).values({
        id: newId(), day: v.day, startMin: v.startMin, durationMin: duration, masterId: master.id, clientId, clientName: v.name, clientPhone: tel,
        items, note: v.note || null, status, source: "online", createdBy: null,
      });
    });
    return { ok: true, status } as Result;
  }, "publicBook").then((r) => r as Result & { status?: "booked" | "pending" });
}
