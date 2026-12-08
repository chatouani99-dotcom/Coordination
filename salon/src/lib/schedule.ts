import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { appointments, staffBreaks, staffHours } from "@/db/schema";
import type { Tx } from "./action-kit";
import { blocksOn, placementProblem, workWindow, type Span } from "./availability";
import type { DayHours, OpenDay } from "./settings";

/** Statuses that hold a slot. A request waiting for confirmation holds it too, so two clients cannot ask for the same time. */
export const HOLDING = ["booked", "arrived", "done", "pending"] as const;

/** Everything needed to decide where a master can be booked on one day. */
export async function dayPicture(q: Tx | typeof db, day: string, salon: DayHours[], masterIds: string[], openDays: OpenDay[] = []) {
  if (!masterIds.length) return new Map<string, { window: Span | null; blocks: (Span & { label: string | null })[]; busy: (Span & { id: string })[] }>();
  const hours = await q.select().from(staffHours).where(inArray(staffHours.staffId, masterIds));
  const breaks = await q.select().from(staffBreaks).where(inArray(staffBreaks.staffId, masterIds));
  const appts = await q.select({ id: appointments.id, masterId: appointments.masterId, startMin: appointments.startMin, durationMin: appointments.durationMin })
    .from(appointments).where(and(eq(appointments.day, day), inArray(appointments.masterId, masterIds), inArray(appointments.status, [...HOLDING])));
  return new Map(masterIds.map((id) => [id, {
    window: workWindow(day, salon, hours, id, openDays),
    blocks: blocksOn(day, breaks, id),
    busy: appts.filter((a) => a.masterId === id).map((a) => ({ id: a.id, from: a.startMin, to: a.startMin + a.durationMin })),
  }]));
}

export const PROBLEM_TEXT = {
  off: "This master does not work that day.", hours: "Outside this master's working hours.",
  break: "This master is on a break at that time.", busy: "This master is already booked at that time.",
} as const;
export { placementProblem };
