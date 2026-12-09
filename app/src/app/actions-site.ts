"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  ATTENDANCE, DOC_CATEGORIES, MEETING_TYPES, RESERVE_STATUS, SEVERITIES, dailyLogCompanies, dailyLogs, documentVersions, documents,
  dossiers, lots, meetingActions, meetingParticipants, meetings, organizations, reserveEvents, reserves,
  type DocCategory,
} from "@/db/schema";
import { loadProject, requireUser, type CurrentUser } from "@/lib/auth";
import { allow, audit, data, flash, gone, optDate, optId, optStr, str } from "@/lib/action-utils";
import { projectPeople } from "@/lib/audience";
import { newId } from "@/lib/crypto";
import { meetingIcs } from "@/lib/ics";
import { SIGNATURE, appUrl, flushOutbox, queueMail } from "@/lib/mail";
import * as P from "@/lib/policy";
import { UploadError, formFiles, storeFile } from "@/lib/storage";
import { localToUtc, longDateTime } from "@/lib/time";
import { fmtDate } from "@/components/ui";

/** Joint des fichiers (photos le plus souvent) à une réserve, une visite ou une réunion. */
async function attach(user: CurrentUser, projectId: string, entityType: string, entityId: string, files: File[], category: DocCategory = "photo") {
  for (const file of files) {
    const stored = await storeFile(projectId, file);
    const documentId = newId();
    await db.insert(documents).values({ id: documentId, projectId, category, title: stored.fileName, entityType, entityId, createdBy: user.userId });
    await db.insert(documentVersions).values({ id: newId(), documentId, uploadedBy: user.userId, ...stored });
  }
}

/** Les envois ne doivent jamais faire échouer l'action qui les déclenche. */
async function send(mails: Parameters<typeof queueMail>[0]) {
  try { await queueMail(mails); await flushOutbox(); } catch (e) { console.error("E-mail non envoyé", e); }
}

// ---------------------------------------------------------------- Réserves
export async function createReserve(fd: FormData) {
  const user = await requireUser();
  const v = z.object({
    projectId: z.string().uuid(), lotId: z.string().uuid(), title: str(255).min(2), description: optStr(4000), zone: optStr(120),
    severity: z.enum(SEVERITIES), dueDate: optDate,
  }).parse(data(fd));
  const loaded = await loadProject(user, v.projectId);
  const [lot] = await db.select().from(lots).where(and(eq(lots.id, v.lotId), eq(lots.projectId, v.projectId))).limit(1);
  allow(!!loaded && !!lot && P.canCreateReserve(user, loaded.ctx, lot));
  const id = newId();
  await db.insert(reserves).values({ id, ...v, createdBy: user.userId });
  await db.insert(reserveEvents).values({ id: newId(), reserveId: id, actorId: user.userId, fromStatus: null, toStatus: "ouverte" });
  try { await attach(user, v.projectId, "reserve", id, formFiles(fd, "photos")); }
  catch (e) { if (!(e instanceof UploadError)) throw e; }
  // L'entreprise du lot est prévenue.
  const people = (await projectPeople(v.projectId)).filter((p) => p.ctx.memberRole === "entreprise" && p.actor.orgId === lot.contractorOrgId);
  await send(people.map((p) => ({
    to: p.email, subject: `[${loaded.project.name}] Nouvelle réserve : ${v.title}`,
    text: `Bonjour ${p.fullName},\n\nUne réserve vous est affectée sur ${loaded.project.name} (${lot.name}).\n\n${v.title}${v.description ? `\n${v.description}` : ""}${v.zone ? `\nZone : ${v.zone}` : ""}\nGravité : ${v.severity}${v.dueDate ? `\nÀ lever avant le ${fmtDate(v.dueDate)}` : ""}\n\n${appUrl(`/sites/${v.projectId}/reserves`)}${SIGNATURE}`,
  })));
  revalidatePath(`/sites/${v.projectId}`, "layout");
  await flash("created");
  redirect(`/sites/${v.projectId}/reserves`);
}

export async function moveReserve(fd: FormData) {
  const user = await requireUser();
  const v = z.object({ reserveId: z.string().uuid(), to: z.enum(RESERVE_STATUS), comment: optStr(2000) }).parse(data(fd));
  const [r] = await db.select().from(reserves).where(eq(reserves.id, v.reserveId)).limit(1);
  if (!r) return gone();
  const loaded = r && (await loadProject(user, r.projectId));
  const [lot] = r ? await db.select().from(lots).where(eq(lots.id, r.lotId)).limit(1) : [];
  allow(!!loaded && !!lot && P.canMoveReserve(user, loaded.ctx, lot, r.status, v.to));
  await db.update(reserves).set({
    status: v.to, closedBy: v.to === "levee" ? user.userId : null, closedAt: v.to === "levee" ? new Date() : null,
  }).where(eq(reserves.id, r.id));
  await db.insert(reserveEvents).values({ id: newId(), reserveId: r.id, actorId: user.userId, fromStatus: r.status, toStatus: v.to, comment: v.comment });
  try { await attach(user, r.projectId, "reserve", r.id, formFiles(fd, "photos")); }
  catch (e) { if (!(e instanceof UploadError)) throw e; }
  revalidatePath(`/sites/${r.projectId}`, "layout");
  await flash("saved");
}

export async function updateReserve(fd: FormData) {
  const user = await requireUser();
  const v = z.object({
    reserveId: z.string().uuid(), lotId: z.string().uuid(), title: str(255).min(2), description: optStr(4000), zone: optStr(120),
    severity: z.enum(SEVERITIES), dueDate: optDate,
  }).parse(data(fd));
  const [r] = await db.select().from(reserves).where(eq(reserves.id, v.reserveId)).limit(1);
  if (!r) return gone();
  const loaded = r && (await loadProject(user, r.projectId));
  const [lot] = r ? await db.select().from(lots).where(and(eq(lots.id, v.lotId), eq(lots.projectId, r.projectId))).limit(1) : [];
  allow(!!loaded && !!lot && P.canEditReserve(user, loaded.ctx));
  const { reserveId, ...patch } = v;
  await db.update(reserves).set(patch).where(eq(reserves.id, reserveId));
  revalidatePath(`/sites/${r.projectId}/reserves`);
  await flash("saved");
}

export async function deleteReserve(fd: FormData) {
  const user = await requireUser();
  const reserveId = z.string().uuid().parse(fd.get("reserveId"));
  const [r] = await db.select().from(reserves).where(eq(reserves.id, reserveId)).limit(1);
  if (!r) return gone();
  const loaded = r && (await loadProject(user, r.projectId));
  allow(!!loaded && P.canEditReserve(user, loaded.ctx));
  await db.delete(reserves).where(eq(reserves.id, reserveId));
  await db.delete(documents).where(and(eq(documents.entityType, "reserve"), eq(documents.entityId, reserveId)));
  await audit(user.userId, r.projectId, "reserve", reserveId, "delete", { title: r.title, status: r.status });
  revalidatePath(`/sites/${r.projectId}`, "layout");
  await flash("deleted");
}

// ---------------------------------------------------------------- Documents
const NOTIFY_ON_VERSION: DocCategory[] = ["plans", "plans_autorises", "planning"];

async function dossierCtx(dossierId: string | null, projectId: string) {
  if (!dossierId) return null;
  const [d] = await db.select().from(dossiers).where(and(eq(dossiers.id, dossierId), eq(dossiers.projectId, projectId))).limit(1);
  return d ?? null;
}

export async function uploadDocument(fd: FormData) {
  const user = await requireUser();
  const v = z.object({
    projectId: z.string().uuid(), category: z.enum(DOC_CATEGORIES), title: optStr(255), indice: optStr(10), note: optStr(2000),
    lotId: optId, dossierId: optId,
  }).parse(data(fd));
  const loaded = await loadProject(user, v.projectId);
  const dossier = await dossierCtx(v.dossierId, v.projectId);
  // Une pièce de dossier doit désigner son dossier : c'est lui qui règle qui la voit.
  allow(!!loaded && (v.category !== "dossier" || !!dossier) && P.canUploadDocument(user, loaded.ctx, { category: v.category, dossier }));
  const files = formFiles(fd, "file");
  if (!files.length) { await flash("error"); redirect(`/sites/${v.projectId}/documents?erreur=fichier`); }
  try {
    for (const file of files) {
      const stored = await storeFile(v.projectId, file);
      const documentId = newId();
      await db.insert(documents).values({
        id: documentId, projectId: v.projectId, category: v.category, lotId: v.lotId, dossierId: dossier?.id ?? null,
        title: files.length === 1 && v.title ? v.title : stored.fileName.replace(/\.[^.]+$/, ""), createdBy: user.userId,
      });
      await db.insert(documentVersions).values({ id: newId(), documentId, indice: v.indice, note: v.note, uploadedBy: user.userId, ...stored });
    }
  } catch (e) {
    if (e instanceof UploadError) { await flash("error"); redirect(`/sites/${v.projectId}/documents?erreur=${e.message}`); }
    throw e;
  }
  revalidatePath(`/sites/${v.projectId}/documents`);
  await flash("created");
  redirect(`/sites/${v.projectId}/documents#${v.category}`);
}

/** Nouvel indice d'un document : l'ancien reste dans l'historique et les intervenants concernés sont prévenus. */
export async function addDocumentVersion(fd: FormData) {
  const user = await requireUser();
  const v = z.object({ documentId: z.string().uuid(), indice: optStr(10), note: optStr(2000) }).parse(data(fd));
  const [doc] = await db.select().from(documents).where(eq(documents.id, v.documentId)).limit(1);
  if (!doc) return gone();
  const loaded = doc && (await loadProject(user, doc.projectId));
  const dossier = doc ? await dossierCtx(doc.dossierId, doc.projectId) : null;
  allow(!!loaded && P.canUploadDocument(user, loaded.ctx, { category: doc.category, dossier }));
  const [file] = formFiles(fd, "file");
  if (!file) { await flash("error"); redirect(`/sites/${doc.projectId}/documents?erreur=fichier`); }
  try {
    const stored = await storeFile(doc.projectId, file);
    await db.insert(documentVersions).values({ id: newId(), documentId: doc.id, indice: v.indice, note: v.note, uploadedBy: user.userId, ...stored });
  } catch (e) {
    if (e instanceof UploadError) { await flash("error"); redirect(`/sites/${doc.projectId}/documents?erreur=${e.message}`); }
    throw e;
  }
  if (NOTIFY_ON_VERSION.includes(doc.category)) {
    const people = (await projectPeople(doc.projectId))
      .filter((p) => p.actor.userId !== user.userId && P.canSeeDocument(p.actor, p.ctx, { category: doc.category, dossier }));
    await send(people.map((p) => ({
      to: p.email, subject: `[${loaded.project.name}] Nouvelle version : ${doc.title}${v.indice ? ` (indice ${v.indice})` : ""}`,
      text: `Bonjour ${p.fullName},\n\nUne nouvelle version du document « ${doc.title} » est disponible${v.indice ? `, indice ${v.indice}` : ""}.${v.note ? `\n\nModification : ${v.note}` : ""}\n\nLes versions précédentes ne doivent plus être utilisées.\n\n${appUrl(`/sites/${doc.projectId}/documents`)}${SIGNATURE}`,
    })));
  }
  revalidatePath(`/sites/${doc.projectId}/documents`);
  await flash("created");
}

export async function deleteDocument(fd: FormData) {
  const user = await requireUser();
  const documentId = z.string().uuid().parse(fd.get("documentId"));
  const [doc] = await db.select().from(documents).where(eq(documents.id, documentId)).limit(1);
  if (!doc) return gone();
  const loaded = doc && (await loadProject(user, doc.projectId));
  // Le pilotage supprime tout ; chacun peut retirer ce qu'il a lui-même déposé.
  allow(!!loaded && (P.isStaff(user, loaded.ctx) || doc.createdBy === user.userId));
  await db.delete(documents).where(eq(documents.id, documentId));
  await audit(user.userId, doc.projectId, "document", documentId, "delete", { title: doc.title, category: doc.category });
  revalidatePath(`/sites/${doc.projectId}`, "layout");
  await flash("deleted");
}

// ---------------------------------------------------------------- Réunions
const MEETING_LABEL: Record<(typeof MEETING_TYPES)[number], string> = {
  kickoff: "Réunion de lancement", chantier: "Réunion de chantier", coordination: "Réunion de coordination", visite_client: "Visite client",
  visite_bet: "Visite BET", commission: "Visite de commission", reception: "Réception", autre: "Réunion",
};

function invitationText(name: string, site: string, m: { title: string; startsAt: Date; durationMin: number; location: string | null; agenda: string | null }, intro: string) {
  return `Bonjour ${name},\n\n${intro}\n\n${m.title} — ${site}\n${longDateTime(m.startsAt)} (heure du Maroc), durée ${m.durationMin} min${m.location ? `\nLieu : ${m.location}` : ""}${m.agenda ? `\n\nOrdre du jour :\n${m.agenda}` : ""}\n\nL'invitation jointe s'ajoute à votre agenda.${SIGNATURE}`;
}

export async function saveMeeting(fd: FormData) {
  const user = await requireUser();
  const v = z.object({
    projectId: z.string().uuid(), meetingId: z.string().uuid().optional(), type: z.enum(MEETING_TYPES), title: optStr(200),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), time: z.string().regex(/^\d{2}:\d{2}$/),
    durationMin: z.coerce.number().int().min(15).max(600), location: optStr(200), agenda: optStr(5000), externals: optStr(4000),
  }).parse(data(fd));
  const loaded = await loadProject(user, v.projectId);
  allow(!!loaded && P.canManageMeetings(user, loaded.ctx));
  const startsAt = localToUtc(v.date, v.time);
  const fields = { type: v.type, title: v.title ?? MEETING_LABEL[v.type], startsAt, durationMin: v.durationMin, location: v.location, agenda: v.agenda };

  // Participants : personnes du site cochées + invités extérieurs saisis « Nom <e-mail> », un par ligne.
  const people = await projectPeople(v.projectId);
  const chosen = new Set(fd.getAll("userIds").map(String));
  const participants = people.filter((p) => chosen.has(p.actor.userId))
    .map((p) => ({ userId: p.actor.userId as string | null, name: p.fullName, email: p.email as string | null, orgId: p.actor.orgId as string | null }));
  for (const line of (v.externals ?? "").split("\n").map((l) => l.trim()).filter(Boolean)) {
    const m = line.match(/^(.*?)[\s<(]*([^\s<>()]+@[^\s<>()]+\.[^\s<>()]+)[>)]*$/);
    participants.push({ userId: null, name: (m ? m[1].trim() || m[2] : line).slice(0, 160), email: m ? m[2].toLowerCase() : null, orgId: null });
  }

  let meetingId = v.meetingId;
  let moved = false;
  let toInvite = participants;
  if (meetingId) {
    const [old] = await db.select().from(meetings).where(and(eq(meetings.id, meetingId), eq(meetings.projectId, v.projectId))).limit(1);
    allow(!!old);
    moved = old.startsAt.getTime() !== startsAt.getTime();
    // Une réunion déplacée repart pour ses rappels, calculés depuis la nouvelle programmation.
    await db.update(meetings).set({ ...fields, ...(moved ? { reminder3dSentAt: null, reminder24hSentAt: null, createdAt: new Date() } : {}) })
      .where(eq(meetings.id, meetingId));
    const before = await db.select().from(meetingParticipants).where(eq(meetingParticipants.meetingId, meetingId));
    const key = (p: { userId: string | null; email: string | null; name: string }) => p.userId ?? p.email ?? p.name;
    const keep = new Set(participants.map(key));
    const gone = before.filter((b) => !keep.has(key(b)));
    if (gone.length) await db.delete(meetingParticipants).where(inArray(meetingParticipants.id, gone.map((g) => g.id)));
    const known = new Set(before.map(key));
    const added = participants.filter((p) => !known.has(key(p)));
    if (added.length) await db.insert(meetingParticipants).values(added.map((p) => ({ id: newId(), meetingId: meetingId!, ...p })));
    toInvite = moved ? participants : added;
  } else {
    meetingId = newId();
    await db.insert(meetings).values({ id: meetingId, projectId: v.projectId, createdBy: user.userId, ...fields });
    if (participants.length) await db.insert(meetingParticipants).values(participants.map((p) => ({ id: newId(), meetingId: meetingId!, ...p })));
  }
  const ics = meetingIcs({ id: meetingId, ...fields, description: fields.agenda, sequence: Math.floor(Date.now() / 1000) });
  await send(toInvite.filter((p) => p.email).map((p) => ({
    to: p.email!, ics, subject: `[${loaded.project.name}] ${moved ? "Réunion déplacée" : "Invitation"} : ${fields.title} — ${fmtDate(v.date)} ${v.time}`,
    text: invitationText(p.name, loaded.project.name, fields, moved ? "La réunion suivante a été déplacée. Nouvel horaire :" : "Vous êtes invité(e) à la réunion suivante :"),
  })));
  revalidatePath(`/sites/${v.projectId}`, "layout");
  await flash("saved");
  redirect(`/sites/${v.projectId}/reunions/${meetingId}`);
}

async function loadMeeting(user: CurrentUser, meetingId: string) {
  const [m] = await db.select().from(meetings).where(eq(meetings.id, meetingId)).limit(1);
  if (!m) return gone();
  const loaded = m && (await loadProject(user, m.projectId));
  allow(!!loaded && P.canManageMeetings(user, loaded.ctx));
  return { m, project: loaded.project };
}

export async function cancelMeeting(fd: FormData) {
  const user = await requireUser();
  const { m, project } = await loadMeeting(user, z.string().uuid().parse(fd.get("meetingId")));
  await db.update(meetings).set({ status: "annulee" }).where(eq(meetings.id, m.id));
  const parts = await db.select().from(meetingParticipants).where(eq(meetingParticipants.meetingId, m.id));
  const ics = meetingIcs({ ...m, description: m.agenda, cancelled: true, sequence: Math.floor(Date.now() / 1000) });
  await send(parts.filter((p) => p.email).map((p) => ({
    to: p.email!, ics, subject: `[${project.name}] Réunion annulée : ${m.title}`,
    text: `Bonjour ${p.name},\n\nLa réunion « ${m.title} » prévue le ${longDateTime(m.startsAt)} sur ${project.name} est annulée.${SIGNATURE}`,
  })));
  revalidatePath(`/sites/${m.projectId}`, "layout");
  await flash("saved");
}

/** Compte rendu : présences, points abordés (général et par lot), passage à l'état « tenue ». */
export async function saveMinutes(fd: FormData) {
  const user = await requireUser();
  const { m } = await loadMeeting(user, z.string().uuid().parse(fd.get("meetingId")));
  const parts = await db.select().from(meetingParticipants).where(eq(meetingParticipants.meetingId, m.id));
  for (const p of parts) {
    const a = z.enum(ATTENDANCE).safeParse(fd.get(`att_${p.id}`));
    if (a.success && a.data !== p.attendance) await db.update(meetingParticipants).set({ attendance: a.data }).where(eq(meetingParticipants.id, p.id));
  }
  const lotRows = await db.select({ id: lots.id }).from(lots).where(eq(lots.projectId, m.projectId));
  const points = lotRows.map((l) => ({ lotId: l.id, text: String(fd.get(`lot_${l.id}`) ?? "").trim().slice(0, 4000) })).filter((p) => p.text);
  const general = String(fd.get("general") ?? "").trim().slice(0, 8000);
  await db.update(meetings).set({ minutes: { general, points }, status: fd.get("held") === "on" ? "tenue" : m.status === "tenue" ? "planifiee" : m.status })
    .where(eq(meetings.id, m.id));
  try { await attach(user, m.projectId, "reunion", m.id, formFiles(fd, "photos")); }
  catch (e) { if (!(e instanceof UploadError)) throw e; }
  revalidatePath(`/sites/${m.projectId}`, "layout");
  await flash("saved");
}

export async function saveMeetingAction(fd: FormData) {
  const user = await requireUser();
  const v = z.object({
    meetingId: z.string().uuid(), text: str(2000).min(2), ownerOrgId: optId, ownerName: optStr(160), dueDate: optDate, lotId: optId,
  }).parse(data(fd));
  const { m } = await loadMeeting(user, v.meetingId);
  await db.insert(meetingActions).values({ id: newId(), projectId: m.projectId, ...v });
  revalidatePath(`/sites/${m.projectId}`, "layout");
  await flash("saved");
}

export async function toggleMeetingAction(fd: FormData) {
  const user = await requireUser();
  const actionId = z.string().uuid().parse(fd.get("actionId"));
  const [a] = await db.select().from(meetingActions).where(eq(meetingActions.id, actionId)).limit(1);
  if (!a) return gone();
  await loadMeeting(user, a.meetingId);
  if (fd.get("delete") === "1") await db.delete(meetingActions).where(eq(meetingActions.id, actionId));
  else await db.update(meetingActions).set({ done: !a.done, doneAt: a.done ? null : new Date() }).where(eq(meetingActions.id, actionId));
  revalidatePath(`/sites/${a.projectId}`, "layout");
  await flash("saved");
}

/** Diffuse le compte rendu aux participants : texte complet dans l'e-mail, pour ceux qui n'ont pas de compte. */
export async function sendMinutes(fd: FormData) {
  const user = await requireUser();
  const { m, project } = await loadMeeting(user, z.string().uuid().parse(fd.get("meetingId")));
  const { minutesText } = await import("@/lib/reports");
  const text = await minutesText(m.id);
  const parts = await db.select().from(meetingParticipants).where(eq(meetingParticipants.meetingId, m.id));
  await send(parts.filter((p) => p.email).map((p) => ({
    to: p.email!, subject: `[${project.name}] Compte rendu : ${m.title} du ${fmtDate(m.startsAt.toISOString())}`,
    text: `Bonjour ${p.name},\n\nVoici le compte rendu de la réunion.\n\n${text}\n\nVersion PDF : ${appUrl(`/sites/${m.projectId}/reunions/${m.id}/compte-rendu.pdf`)}${SIGNATURE}`,
  })));
  await audit(user.userId, m.projectId, "meeting", m.id, "send_minutes", { recipients: parts.filter((p) => p.email).length });
  await flash("sent");
  redirect(`/sites/${m.projectId}/reunions/${m.id}?diffuse=${parts.filter((p) => p.email).length}`);
}

// ---------------------------------------------------------------- Journal de visite
export async function saveLog(fd: FormData) {
  const user = await requireUser();
  const v = z.object({
    projectId: z.string().uuid(), logDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), summary: optStr(8000), priorities: optStr(4000),
  }).parse(data(fd));
  const loaded = await loadProject(user, v.projectId);
  allow(!!loaded && P.canEditJournal(user, loaded.ctx));
  // Une seule visite par jour et par site : la ressaisir met la visite à jour.
  const [existing] = await db.select().from(dailyLogs).where(and(eq(dailyLogs.projectId, v.projectId), eq(dailyLogs.logDate, v.logDate))).limit(1);
  const logId = existing?.id ?? newId();
  if (existing) await db.update(dailyLogs).set({ summary: v.summary, priorities: v.priorities }).where(eq(dailyLogs.id, logId));
  else await db.insert(dailyLogs).values({ id: logId, ...v, authorId: user.userId });
  const orgs = await db.select({ id: organizations.id }).from(organizations);
  await db.delete(dailyLogCompanies).where(eq(dailyLogCompanies.logId, logId));
  const rows = orgs.map((o) => ({
    logId, orgId: o.id, headcount: Math.max(0, Math.min(999, Number(fd.get(`hc_${o.id}`)) || 0)),
    work: String(fd.get(`work_${o.id}`) ?? "").trim().slice(0, 2000) || null,
  })).filter((r) => r.headcount > 0 || r.work);
  if (rows.length) await db.insert(dailyLogCompanies).values(rows);
  try { await attach(user, v.projectId, "journal", logId, formFiles(fd, "photos")); }
  catch (e) { if (!(e instanceof UploadError)) throw e; }
  revalidatePath(`/sites/${v.projectId}`, "layout");
  await flash("saved");
  redirect(`/sites/${v.projectId}/journal`);
}

export async function deleteLog(fd: FormData) {
  const user = await requireUser();
  const logId = z.string().uuid().parse(fd.get("logId"));
  const [g] = await db.select().from(dailyLogs).where(eq(dailyLogs.id, logId)).limit(1);
  if (!g) return gone();
  const loaded = g && (await loadProject(user, g.projectId));
  allow(!!loaded && P.canEditJournal(user, loaded.ctx));
  await db.delete(dailyLogs).where(eq(dailyLogs.id, logId));
  await db.delete(documents).where(and(eq(documents.entityType, "journal"), eq(documents.entityId, logId)));
  await audit(user.userId, g.projectId, "daily_log", logId, "delete", { logDate: g.logDate });
  revalidatePath(`/sites/${g.projectId}/journal`);
  await flash("deleted");
}
