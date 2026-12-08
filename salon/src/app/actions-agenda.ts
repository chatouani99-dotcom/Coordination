"use server";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appointments, services, staff, APPT_STATUS, type ApptItem } from "@/db/schema";
import { audit, phone, refuse, run, upsertClient, type Result } from "@/lib/action-kit";
import { newId } from "@/lib/crypto";
import { isDay, salonDay } from "@/lib/format";
import { isDesk } from "@/lib/policy";
import { overlapsBusy } from "@/lib/availability";
import { dayPicture, placementProblem, PROBLEM_TEXT } from "@/lib/schedule";
import { getSettings } from "@/lib/settings";

const apptInput = z.object({
  id: z.string().uuid().optional(),
  day: z.string().refine(isDay),
  startMin: z.number().int().min(0).max(1439),
  durationMin: z.number().int().min(5).max(600),
  masterId: z.string().uuid(),
  clientName: z.string().trim().min(1).max(120),
  clientPhone: phone,
  serviceIds: z.array(z.string().uuid()).min(1).max(20),
  note: z.string().trim().max(500),
  // The desk may knowingly book outside a master's hours or over her break; never over another client.
  force: z.boolean().optional(),
});
export async function saveAppointment(input: z.input<typeof apptInput>): Promise<Result> {
  return run(async (me) => {
    const v = apptInput.parse(input);
    const { hours, booking, openDays } = await getSettings();
    // A master may add an appointment, within limits: a new one, for herself, from today on, and never against her hours or a break.
    const byMaster = !isDesk(me.role);
    if (byMaster) {
      if (me.role !== "master" || booking.masters === "off") refuse("Not allowed.");
      if (v.id || v.masterId !== me.id) refuse("Not allowed.");
      if (v.day < salonDay()) refuse("This day is already past.");
    }
    return db.transaction(async (tx): Promise<Result | void> => {
      // Lock the master's row so two desks cannot book the same slot at the same moment.
      const [m] = await tx.select({ id: staff.id }).from(staff).where(and(eq(staff.id, v.masterId), eq(staff.role, "master"), eq(staff.active, true))).for("update");
      if (!m) refuse("Choose a master.");
      const pic = (await dayPicture(tx, v.day, hours, [v.masterId], openDays)).get(v.masterId)!;
      const others = pic.busy.filter((b) => b.id !== v.id);
      if (!v.id) {
        // The same booking sent twice (retry, double tap) is the booking already made, not a clash with itself.
        const [twin] = await tx.select({ id: appointments.id }).from(appointments).where(and(eq(appointments.day, v.day), eq(appointments.startMin, v.startMin),
          eq(appointments.masterId, v.masterId), eq(appointments.clientName, v.clientName), inArray(appointments.status, ["booked", "pending"])));
        if (twin) return;
      }
      if (overlapsBusy(v.startMin, v.durationMin, others)) refuse(PROBLEM_TEXT.busy);
      const problem = placementProblem(v.startMin, v.durationMin, pic.window, pic.blocks, others);
      if (problem && byMaster) refuse(PROBLEM_TEXT[problem]);
      if (problem && !v.force) return { error: `FORCE:${PROBLEM_TEXT[problem]}` };
      const svc = await tx.select().from(services).where(inArray(services.id, v.serviceIds));
      if (svc.length !== new Set(v.serviceIds).size) refuse("Unknown service.");
      const items: ApptItem[] = v.serviceIds.map((sid) => { const s = svc.find((x) => x.id === sid)!; return { serviceId: s.id, name: s.name, priceCents: s.priceCents, durationMin: s.durationMin }; });
      const clientId = await upsertClient(tx, v.clientName, v.clientPhone);
      const row = { day: v.day, startMin: v.startMin, durationMin: v.durationMin, masterId: v.masterId, clientId, clientName: v.clientName, clientPhone: v.clientPhone, items, note: v.note || null };
      if (v.id) {
        const [old] = await tx.select({ ticketId: appointments.ticketId }).from(appointments).where(eq(appointments.id, v.id));
        if (!old) refuse("Appointment not found.");
        if (old.ticketId) refuse("Already paid: this appointment can no longer be changed.");
        await tx.update(appointments).set(row).where(eq(appointments.id, v.id));
      } else {
        const id = newId();
        await tx.insert(appointments).values({ id, ...row, createdBy: me.id, status: byMaster && booking.masters === "approval" ? "pending" : "booked" });
        if (byMaster) await audit(tx, me.id, "appointment.by_master", "appointment", id, { client: v.clientName, day: v.day, startMin: v.startMin });
      }
    });
  }, "any", "saveAppointment").then((r) => { revalidatePath("/agenda"); return r; });
}

/** Moves an appointment to another time, day or master, keeping its client and services. */
export async function moveAppointment(id: string, day: string, startMin: number, masterId: string, force = false): Promise<Result> {
  return run(async () => {
    if (!isDay(day) || !Number.isInteger(startMin)) refuse("Check the fields.");
    const { hours, openDays } = await getSettings();
    return db.transaction(async (tx): Promise<Result | void> => {
      const [m] = await tx.select({ id: staff.id }).from(staff).where(and(eq(staff.id, masterId), eq(staff.role, "master"), eq(staff.active, true))).for("update");
      if (!m) refuse("Choose a master.");
      const [a] = await tx.select().from(appointments).where(eq(appointments.id, id));
      if (!a) refuse("Appointment not found.");
      if (a.ticketId) refuse("Already paid: this appointment can no longer be changed.");
      const pic = (await dayPicture(tx, day, hours, [masterId], openDays)).get(masterId)!;
      const others = pic.busy.filter((b) => b.id !== id);
      if (overlapsBusy(startMin, a.durationMin, others)) refuse(PROBLEM_TEXT.busy);
      const problem = placementProblem(startMin, a.durationMin, pic.window, pic.blocks, others);
      if (problem && !force) return { error: `FORCE:${PROBLEM_TEXT[problem]}` };
      await tx.update(appointments).set({ day, startMin, masterId }).where(eq(appointments.id, id));
    });
  }, "desk").then((r) => { revalidatePath("/agenda"); return r; });
}

export async function setAppointmentStatus(id: string, status: (typeof APPT_STATUS)[number]): Promise<Result> {
  return run(async (me) => {
    const [a] = await db.select().from(appointments).where(eq(appointments.id, id));
    if (!a) refuse("Appointment not found.");
    // A master only marks her own clients arrived or finished; the desk decides cancellations, no-shows and online requests.
    if (!isDesk(me.role) && (a.masterId !== me.id || !["arrived", "done"].includes(status))) refuse("Not allowed.");
    if (a.ticketId && status !== "done") refuse("Already paid: this appointment can no longer be changed.");
    if (status === "pending") refuse("Not allowed.");
    await db.update(appointments).set({ status }).where(eq(appointments.id, id));
    if (status === "cancelled" || status === "noshow") await audit(db, me.id, `appointment.${status}`, "appointment", id, { client: a.clientName, day: a.day });
    revalidatePath("/agenda");
  });
}

/** Extra done in the chair (nail art, repair): added by the master so the desk does not forget it. */
export async function addAppointmentItem(id: string, serviceId: string): Promise<Result> {
  return run(async (me) => {
    const [a] = await db.select().from(appointments).where(eq(appointments.id, id));
    if (!a) refuse("Appointment not found.");
    if (!isDesk(me.role) && a.masterId !== me.id) refuse("Not allowed.");
    if (a.ticketId) refuse("Already paid: this appointment can no longer be changed.");
    const [s] = await db.select().from(services).where(and(eq(services.id, serviceId), eq(services.active, true)));
    if (!s) refuse("Unknown service.");
    await db.update(appointments).set({ items: [...a.items, { serviceId: s.id, name: s.name, priceCents: s.priceCents, durationMin: s.durationMin }] }).where(eq(appointments.id, id));
    revalidatePath("/agenda");
  });
}

/** The desk has sent the reminder (WhatsApp opens on the device; the app only remembers that it was done). */
export async function markReminded(id: string): Promise<Result> {
  return run(async () => {
    await db.update(appointments).set({ remindedAt: new Date() }).where(eq(appointments.id, id));
    revalidatePath("/agenda");
  }, "desk");
}
