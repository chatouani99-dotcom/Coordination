import "server-only";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { meetingParticipants, meetings, projects } from "@/db/schema";
import { meetingIcs } from "./ics";
import { SIGNATURE, queueMail } from "./mail";
import { longDateTime } from "./time";

const H = 3600000;

/**
 * Quel rappel envoyer maintenant pour une réunion ?
 * - 24 h avant : toujours, sauf si la réunion a été programmée moins de 24 h à l'avance (l'invitation suffit).
 * - 3 jours avant : seulement si la réunion a été programmée plus de 3 jours à l'avance.
 * Un rappel n'est jamais envoyé deux fois, ni après le début de la réunion.
 */
export function dueReminder(m: { startsAt: Date; createdAt: Date; reminder3dSentAt: Date | null; reminder24hSentAt: Date | null }, now: Date): "3j" | "24h" | null {
  const until = m.startsAt.getTime() - now.getTime();
  const lead = m.startsAt.getTime() - m.createdAt.getTime();
  if (until <= 0) return null;
  if (until <= 24 * H) return !m.reminder24hSentAt && lead > 24 * H ? "24h" : null;
  if (until <= 72 * H) return !m.reminder3dSentAt && lead > 72 * H ? "3j" : null;
  return null;
}

/** Met en file les rappels dus. Appelé toutes les 15 minutes par la tâche planifiée. */
export async function queueMeetingReminders(now = new Date()): Promise<number> {
  const upcoming = await db.select({ m: meetings, site: projects.name }).from(meetings)
    .innerJoin(projects, eq(projects.id, meetings.projectId))
    .where(and(eq(meetings.status, "planifiee"), gt(meetings.startsAt, now), isNull(meetings.reminder24hSentAt)));
  let n = 0;
  for (const { m, site } of upcoming) {
    const kind = dueReminder(m, now);
    if (!kind) continue;
    const parts = await db.select().from(meetingParticipants).where(eq(meetingParticipants.meetingId, m.id));
    const when = kind === "24h" ? "demain" : "dans 3 jours";
    const ics = meetingIcs({ ...m, description: m.agenda });
    n += await queueMail(parts.filter((p) => p.email).map((p) => ({
      to: p.email!, ics, subject: `[${site}] Rappel : ${m.title} ${when}`,
      text: `Bonjour ${p.name},\n\nRappel : la réunion « ${m.title} » sur ${site} a lieu ${when}.\n\n${longDateTime(m.startsAt)} (heure du Maroc), durée ${m.durationMin} min${m.location ? `\nLieu : ${m.location}` : ""}${m.agenda ? `\n\nOrdre du jour :\n${m.agenda}` : ""}${SIGNATURE}`,
    })));
    await db.update(meetings).set(kind === "24h" ? { reminder24hSentAt: now } : { reminder3dSentAt: now }).where(eq(meetings.id, m.id));
  }
  return n;
}
