import "server-only";
import nodemailer from "nodemailer";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { emailOutbox } from "@/db/schema";
import { newId } from "./crypto";

export type Mail = { to: string; subject: string; text: string; ics?: string | null };

/** Met des e-mails en file d'attente. Rien ne part ici : l'envoi se fait par `flushOutbox`. */
export async function queueMail(mails: Mail[]) {
  const rows = mails.filter((m) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m.to))
    .map((m) => ({ id: newId(), toEmail: m.to.toLowerCase(), subject: m.subject.slice(0, 250), bodyText: m.text, icsContent: m.ics ?? null }));
  if (rows.length) await db.insert(emailOutbox).values(rows);
  return rows.length;
}

const configured = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD);

/** Envoie les e-mails en attente. Sans configuration SMTP, ils restent en file (visible dans la base) et rien n'est perdu. */
export async function flushOutbox(limit = 40): Promise<{ sent: number; failed: number; pending: number }> {
  const pending = await db.select().from(emailOutbox).where(eq(emailOutbox.status, "en_attente")).limit(limit);
  if (!pending.length || !configured()) return { sent: 0, failed: 0, pending: pending.length };
  const port = Number(process.env.SMTP_PORT ?? 465);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port, secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
  });
  const from = process.env.MAIL_FROM ?? process.env.SMTP_USER;
  let sent = 0, failed = 0;
  for (const m of pending) {
    try {
      await transport.sendMail({
        from, to: m.toEmail, subject: m.subject, text: m.bodyText,
        icalEvent: m.icsContent ? { method: m.icsContent.includes("METHOD:CANCEL") ? "CANCEL" : "PUBLISH", content: m.icsContent } : undefined,
      });
      await db.update(emailOutbox).set({ status: "envoye", sentAt: new Date(), error: null }).where(eq(emailOutbox.id, m.id));
      sent++;
    } catch (e) {
      await db.update(emailOutbox).set({ status: "echec", error: String(e).slice(0, 1000) }).where(eq(emailOutbox.id, m.id));
      failed++;
    }
  }
  return { sent, failed, pending: pending.length - sent - failed };
}

/** Remet en file les envois en échec (après correction de la configuration, par exemple). */
export async function retryFailed(ids: string[]) {
  if (ids.length) await db.update(emailOutbox).set({ status: "en_attente", error: null }).where(inArray(emailOutbox.id, ids));
}

export const appUrl = (path = "") => `${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "")}${path}`;
export const SIGNATURE = "\n\n—\nCHATTAL Ingénierie & Coordination\nMessage envoyé par CHATTAL Project Control";
