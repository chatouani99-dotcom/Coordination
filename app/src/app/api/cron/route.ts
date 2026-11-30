import { timingSafeEqual } from "node:crypto";
import { flushOutbox } from "@/lib/mail";
import { queueMeetingReminders } from "@/lib/reminders";

export const dynamic = "force-dynamic";

/** Appelée toutes les 15 minutes par la tâche planifiée de l'hébergement : rappels de réunion puis envoi des e-mails en attente. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? new URL(req.url).searchParams.get("cle") ?? "";
  const ok = secret.length >= 16 && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return new Response("Refusé", { status: 401 });
  const reminders = await queueMeetingReminders();
  const mail = await flushOutbox();
  return Response.json({ reminders, ...mail });
}
