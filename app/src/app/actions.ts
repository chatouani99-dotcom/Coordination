"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, isNull, max } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  ACCESS_LEVELS, DOSSIER_TYPES, MEMBER_ROLES, ORG_TYPES, PHASES, PRIORITIES, STEP_STATUS, authTokens, dossierSteps, dossiers, lots,
  organizations, progressUpdates, projectMembers, projects, tasks, users,
} from "@/db/schema";
import { createSession, destroySession, findAuthToken, issueAuthToken, loadProject, requireUser } from "@/lib/auth";
import { hashPassword, newId, verifyPassword } from "@/lib/crypto";
import * as P from "@/lib/policy";
import { createProjectFromTemplate, scheduleUndatedTasks } from "@/lib/projects";
import { today } from "@/lib/progress";
import { addDays } from "@/lib/templates";
import { LOCALES, LOCALE_COOKIE } from "@/i18n/request";
import { allow, audit, data, flash, gone, siteOrigin, optDate, optStr, pct, str } from "@/lib/action-utils";

// ---------------------------------------------------------------- Connexion
export async function login(fd: FormData) {
  siteOrigin();
  const parsed = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1) }).safeParse(data(fd));
  if (!parsed.success) redirect("/connexion?erreur=1");
  const [u] = await db.select().from(users).where(and(eq(users.email, parsed.data.email), eq(users.active, true))).limit(1);
  // Même réponse que le compte existe ou non.
  if (!u || !(await verifyPassword(parsed.data.password, u.passwordHash))) redirect("/connexion?erreur=1");
  await createSession(u.id);
  (await cookies()).set(LOCALE_COOKIE, u.locale, { path: "/", maxAge: 31536000 });
  redirect("/");
}

export async function logout() {
  await destroySession();
  redirect("/connexion");
}

export async function setPassword(fd: FormData) {
  const token = String(fd.get("token") ?? "");
  const parsed = z.object({ password: z.string().min(10).max(200), confirm: z.string() }).safeParse(data(fd));
  if (!parsed.success || parsed.data.password !== parsed.data.confirm) redirect(`/mot-de-passe/${token}?erreur=1`);
  const row = await findAuthToken(token);
  if (!row) redirect("/connexion?erreur=lien");
  await db.update(users).set({ passwordHash: await hashPassword(parsed.data.password) }).where(eq(users.id, row.userId));
  // Le mot de passe choisi, tous les liens encore en circulation pour ce compte sont annulés.
  await db.update(authTokens).set({ usedAt: new Date() }).where(and(eq(authTokens.userId, row.userId), isNull(authTokens.usedAt)));
  await createSession(row.userId);
  redirect("/");
}

export async function setLocale(fd: FormData) {
  const locale = z.enum(LOCALES).parse(fd.get("locale"));
  const user = await requireUser();
  await db.update(users).set({ locale }).where(eq(users.id, user.userId));
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 31536000 });
  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------- Sites
export async function createProject(fd: FormData) {
  const user = await requireUser();
  const v = z.object({
    name: str(160).min(2), code: str(40).min(2).transform((s) => s.toUpperCase().replace(/[^A-Z0-9]+/g, "-")),
    city: optStr(80), format: str(60).min(1), clientOrgId: z.string().uuid(), phase: z.enum(PHASES),
    kickoffDate: optDate, startDate: optDate, targetOpeningDate: optDate,
  }).parse(data(fd));
  allow(P.canCreateProject(user, v.clientOrgId));
  const [dup] = await db.select({ id: projects.id }).from(projects).where(eq(projects.code, v.code)).limit(1);
  if (dup) { await flash("error"); redirect("/sites/nouveau?erreur=code"); }
  const id = await createProjectFromTemplate({ ...v, createdBy: user.userId });
  await audit(user.userId, id, "project", id, "create");
  await flash("created");
  redirect(`/sites/${id}`);
}

export async function updateProject(fd: FormData) {
  const user = await requireUser();
  const v = z.object({
    projectId: z.string().uuid(), name: str(160).min(2), city: optStr(80), address: optStr(255), phase: z.enum(PHASES),
    kickoffDate: optDate, startDate: optDate, targetOpeningDate: optDate, openingDate: optDate, notes: optStr(5000),
  }).parse(data(fd));
  const loaded = await loadProject(user, v.projectId);
  allow(!!loaded && P.isStaff(user, loaded.ctx));
  const { projectId, ...patch } = v;
  await db.update(projects).set({ ...patch, closedAt: patch.phase === "cloture" ? (loaded.project.closedAt ?? today()) : null })
    .where(eq(projects.id, projectId));
  const end = patch.openingDate ?? patch.targetOpeningDate;
  if (patch.startDate && end && end > patch.startDate) await scheduleUndatedTasks(projectId, patch.startDate, end);
  await audit(user.userId, projectId, "project", projectId, "update", patch);
  revalidatePath(`/sites/${projectId}`, "layout");
  await flash("saved");
  redirect(`/sites/${projectId}`);
}

// ---------------------------------------------------------------- Travaux
/** Constat du pilotage : fixe l'avancement validé d'une tâche et en garde la trace. */
export async function recordConstat(fd: FormData) {
  const user = await requireUser();
  const v = z.object({ taskId: z.string().uuid(), verified: pct, remarks: optStr(2000), statusNote: optStr(2000) }).parse(data(fd));
  const [t] = await db.select().from(tasks).where(eq(tasks.id, v.taskId)).limit(1);
  if (!t) return gone();
  const loaded = t && (await loadProject(user, t.projectId));
  allow(!!loaded && P.canEditWorks(user, loaded.ctx));
  await db.transaction(async (tx) => {
    await tx.update(tasks).set({ verified: v.verified, remarks: v.remarks, statusNote: v.statusNote, updatedAt: new Date() }).where(eq(tasks.id, t.id));
    if (v.verified !== t.verified) {
      await tx.insert(progressUpdates).values({
        id: newId(), projectId: t.projectId, taskId: t.id, source: "constat", pct: v.verified, keptPct: v.verified,
        status: "valide", submittedBy: user.userId, reviewedBy: user.userId, reviewedAt: new Date(), note: v.statusNote,
      });
    }
  });
  revalidatePath(`/sites/${t.projectId}`, "layout");
  await flash("saved");
}

/** Déclaration d'avancement par l'entreprise du lot. Elle ne compte qu'une fois validée ; une seule en attente par tâche. */
export async function declareProgress(fd: FormData) {
  const user = await requireUser();
  const v = z.object({ taskId: z.string().uuid(), pct, note: optStr(2000) }).parse(data(fd));
  const [t] = await db.select().from(tasks).where(eq(tasks.id, v.taskId)).limit(1);
  const [lot] = t ? await db.select().from(lots).where(eq(lots.id, t.lotId)).limit(1) : [];
  if (!t) return gone();
  const loaded = t && (await loadProject(user, t.projectId));
  allow(!!loaded && !!lot && P.canDeclareProgress(user, loaded.ctx, lot));
  await db.transaction(async (tx) => {
    // Une nouvelle déclaration remplace celle qui attendait encore.
    await tx.delete(progressUpdates).where(and(eq(progressUpdates.taskId, t.id), eq(progressUpdates.status, "soumis")));
    await tx.insert(progressUpdates).values({ id: newId(), projectId: t.projectId, taskId: t.id, source: "declaration", pct: v.pct, note: v.note, submittedBy: user.userId });
  });
  revalidatePath(`/sites/${t.projectId}`, "layout");
  await flash("created");
}

/** Décision du pilotage sur une déclaration : valider tel quel, retenir un autre pourcentage, ou refuser. */
export async function reviewDeclaration(fd: FormData) {
  const user = await requireUser();
  const v = z.object({
    updateId: z.string().uuid(), decision: z.enum(["valider", "refuser"]),
    kept: z.string().trim().optional(), reviewNote: optStr(2000),
  }).parse(data(fd));
  const [u] = await db.select().from(progressUpdates).where(eq(progressUpdates.id, v.updateId)).limit(1);
  if (!u) return gone();
  const loaded = u && (await loadProject(user, u.projectId));
  if (u.status !== "soumis") return gone(); // déjà traitée entre-temps
  allow(!!loaded && P.canEditWorks(user, loaded.ctx));
  const kept = v.kept ? pct.parse(v.kept) : u.pct;
  await db.transaction(async (tx) => {
    if (v.decision === "valider") await tx.update(tasks).set({ verified: kept, updatedAt: new Date() }).where(eq(tasks.id, u.taskId));
    await tx.update(progressUpdates).set({
      status: v.decision === "valider" ? "valide" : "rejete", keptPct: v.decision === "valider" ? kept : null,
      reviewedBy: user.userId, reviewedAt: new Date(), reviewNote: v.reviewNote,
    }).where(eq(progressUpdates.id, u.id));
  });
  revalidatePath(`/sites/${u.projectId}`, "layout");
  await flash("saved");
}

/** Planning : modifie les dates d'une tâche sans toucher au reste. */
export async function saveTaskDates(fd: FormData) {
  const user = await requireUser();
  const v = z.object({ taskId: z.string().uuid(), startDate: optDate, endDate: optDate, back: optStr(200) }).parse(data(fd));
  const [t] = await db.select().from(tasks).where(eq(tasks.id, v.taskId)).limit(1);
  if (!t) return gone();
  const loaded = t && (await loadProject(user, t.projectId));
  allow(!!loaded && P.canEditWorks(user, loaded.ctx));
  const back = `/sites/${t.projectId}/planning${v.back?.startsWith("?") ? v.back : ""}`;
  // Une tâche est soit planifiée (deux dates, dans l'ordre), soit sans dates.
  if (!!v.startDate !== !!v.endDate || (v.startDate && v.endDate && v.endDate < v.startDate)) { await flash("error"); redirect(`${back}${back.includes("?") ? "&" : "?"}erreur=dates`); }
  await db.update(tasks).set({ startDate: v.startDate, endDate: v.endDate, updatedAt: new Date() }).where(eq(tasks.id, t.id));
  await audit(user.userId, t.projectId, "task", t.id, "dates", { from: [t.startDate, t.endDate], to: [v.startDate, v.endDate] });
  revalidatePath(`/sites/${t.projectId}`, "layout");
  await flash("saved");
  redirect(back);
}

/** Planning : décale d'un nombre de jours toutes les tâches non terminées d'un lot (un lot qui glisse, ou qui rattrape). */
export async function shiftLot(fd: FormData) {
  const user = await requireUser();
  const v = z.object({ lotId: z.string().uuid(), days: z.coerce.number().int().min(-60).max(60), back: optStr(200) }).parse(data(fd));
  const [lot] = await db.select().from(lots).where(eq(lots.id, v.lotId)).limit(1);
  if (!lot) return gone();
  const loaded = lot && (await loadProject(user, lot.projectId));
  allow(!!loaded && P.canEditWorks(user, loaded.ctx));
  const mine = await db.select().from(tasks).where(eq(tasks.lotId, lot.id));
  const moved = mine.filter((t) => t.startDate && t.endDate && t.verified < 100);
  if (v.days !== 0) {
    await db.transaction(async (tx) => {
      for (const t of moved) await tx.update(tasks).set({ startDate: addDays(t.startDate!, v.days), endDate: addDays(t.endDate!, v.days), updatedAt: new Date() }).where(eq(tasks.id, t.id));
    });
    await audit(user.userId, lot.projectId, "lot", lot.id, "shift", { days: v.days, tasks: moved.length });
  }
  revalidatePath(`/sites/${lot.projectId}`, "layout");
  await flash("saved");
  redirect(`/sites/${lot.projectId}/planning${v.back?.startsWith("?") ? v.back : ""}`);
}

export async function saveTask(fd: FormData) {
  const user = await requireUser();
  const v = z.object({
    taskId: z.string().uuid().optional(), lotId: z.string().uuid(), title: str(255).min(2), zone: optStr(120),
    startDate: optDate, endDate: optDate, weight: z.coerce.number().positive().max(1000), isExtra: z.string().optional(),
    responsible: optStr(160), priority: z.enum(PRIORITIES),
  }).parse(data(fd));
  const [lot] = await db.select().from(lots).where(eq(lots.id, v.lotId)).limit(1);
  if (!lot) return gone();
  const loaded = lot && (await loadProject(user, lot.projectId));
  allow(!!loaded && P.canEditWorks(user, loaded.ctx));
  if (v.startDate && v.endDate && v.endDate < v.startDate) { await flash("error"); redirect(`/sites/${lot.projectId}/travaux?erreur=dates`); }
  const fields = { title: v.title, zone: v.zone, startDate: v.startDate, endDate: v.endDate, weight: v.weight, isExtra: v.isExtra === "on", responsible: v.responsible, priority: v.priority };
  if (v.taskId) {
    await db.update(tasks).set({ ...fields, updatedAt: new Date() }).where(and(eq(tasks.id, v.taskId), eq(tasks.lotId, lot.id)));
  } else {
    const [{ m }] = await db.select({ m: max(tasks.sort) }).from(tasks).where(eq(tasks.lotId, lot.id));
    await db.insert(tasks).values({ id: newId(), projectId: lot.projectId, lotId: lot.id, sort: (m ?? -1) + 1, ...fields });
  }
  revalidatePath(`/sites/${lot.projectId}`, "layout");
  await flash("saved");
  redirect(`/sites/${lot.projectId}/travaux`);
}

export async function deleteTask(fd: FormData) {
  const user = await requireUser();
  const taskId = z.string().uuid().parse(fd.get("taskId"));
  const [t] = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
  if (!t) return gone();
  const loaded = t && (await loadProject(user, t.projectId));
  allow(!!loaded && P.canEditWorks(user, loaded.ctx));
  await db.delete(tasks).where(eq(tasks.id, taskId));
  await audit(user.userId, t.projectId, "task", taskId, "delete", { title: t.title, verified: t.verified });
  revalidatePath(`/sites/${t.projectId}`, "layout");
  await flash("deleted");
  redirect(`/sites/${t.projectId}/travaux`);
}

export async function saveLot(fd: FormData) {
  const user = await requireUser();
  const v = z.object({
    projectId: z.string().uuid(), lotId: z.string().uuid().optional(), code: optStr(20), name: str(160).min(2),
    contractorOrgId: z.string().uuid().or(z.literal("")).transform((s) => s || null),
    betOrgId: z.string().uuid().or(z.literal("")).transform((s) => s || null),
    weight: z.coerce.number().positive().max(1000),
  }).parse(data(fd));
  const loaded = await loadProject(user, v.projectId);
  allow(!!loaded && P.canEditWorks(user, loaded.ctx));
  const fields = { code: v.code, name: v.name, contractorOrgId: v.contractorOrgId, betOrgId: v.betOrgId, weight: v.weight };
  let lotId = v.lotId;
  if (lotId) {
    await db.update(lots).set(fields).where(and(eq(lots.id, lotId), eq(lots.projectId, v.projectId)));
  } else {
    lotId = newId();
    const [{ m }] = await db.select({ m: max(lots.sort) }).from(lots).where(eq(lots.projectId, v.projectId));
    await db.insert(lots).values({ id: lotId, projectId: v.projectId, sort: (m ?? -1) + 1, ...fields });
  }
  // L'entreprise du lot CFO suit le dossier électricité, celle du lot plomberie le dossier eau.
  const dossierType = v.code === "CFO" ? "electricite" : v.code === "PLB" ? "eau" : null;
  if (dossierType) {
    await db.update(dossiers).set({ concernedOrgId: v.contractorOrgId })
      .where(and(eq(dossiers.projectId, v.projectId), eq(dossiers.type, dossierType)));
  }
  revalidatePath(`/sites/${v.projectId}`, "layout");
  await flash("saved");
  redirect(`/sites/${v.projectId}/travaux`);
}

// ---------------------------------------------------------------- Dossiers administratifs
async function loadDossier(user: Awaited<ReturnType<typeof requireUser>>, dossierId: string) {
  const [d] = await db.select().from(dossiers).where(eq(dossiers.id, dossierId)).limit(1);
  if (!d) return gone();
  const loaded = d && (await loadProject(user, d.projectId));
  allow(!!loaded && P.canEditDossier(user, loaded.ctx, d));
  return d;
}

export async function saveStep(fd: FormData) {
  const user = await requireUser();
  const v = z.object({
    stepId: z.string().uuid(), status: z.enum(STEP_STATUS), doneDate: optDate, dueDate: optDate, note: optStr(2000), title: str(200).min(2),
    deliverable: optStr(200),
  }).parse(data(fd));
  const [s] = await db.select().from(dossierSteps).where(eq(dossierSteps.id, v.stepId)).limit(1);
  if (!s) return gone();
  await loadDossier(user, s.dossierId);
  // Une étape marquée « fait » sans date prend la date du jour.
  const doneDate = v.status === "fait" ? (v.doneDate ?? today()) : null;
  await db.update(dossierSteps).set({
    status: v.status, doneDate, dueDate: v.dueDate, note: v.note, title: v.title, deliverable: v.deliverable, updatedBy: user.userId, updatedAt: new Date(),
  }).where(eq(dossierSteps.id, s.id));
  if (v.status !== s.status) await audit(user.userId, s.projectId, "dossier_step", s.id, "status", { from: s.status, to: v.status });
  revalidatePath(`/sites/${s.projectId}`, "layout");
  await flash("saved");
}

export async function addStep(fd: FormData) {
  const user = await requireUser();
  const v = z.object({ dossierId: z.string().uuid(), title: str(200).min(2) }).parse(data(fd));
  const d = await loadDossier(user, v.dossierId);
  const [{ m }] = await db.select({ m: max(dossierSteps.sort) }).from(dossierSteps).where(eq(dossierSteps.dossierId, d.id));
  await db.insert(dossierSteps).values({ id: newId(), dossierId: d.id, projectId: d.projectId, title: v.title, sort: (m ?? -1) + 1 });
  revalidatePath(`/sites/${d.projectId}/dossiers`);
  await flash("created");
}

export async function deleteStep(fd: FormData) {
  const user = await requireUser();
  const stepId = z.string().uuid().parse(fd.get("stepId"));
  const [s] = await db.select().from(dossierSteps).where(eq(dossierSteps.id, stepId)).limit(1);
  if (!s) return gone();
  await loadDossier(user, s.dossierId);
  await db.delete(dossierSteps).where(eq(dossierSteps.id, stepId));
  await audit(user.userId, s.projectId, "dossier_step", stepId, "delete", { title: s.title });
  revalidatePath(`/sites/${s.projectId}`, "layout");
  await flash("deleted");
}

/** Dossier supplémentaire propre à un site (occupation du domaine public, télécom, sécurité incendie…). */
export async function saveDossier(fd: FormData) {
  const user = await requireUser();
  const v = z.object({
    projectId: z.string().uuid(), dossierId: z.string().uuid().optional(), title: str(160).min(2), notes: optStr(5000),
    concernedOrgId: z.string().uuid().or(z.literal("")).transform((x) => x || null), shared: z.string().optional(),
  }).parse(data(fd));
  const loaded = await loadProject(user, v.projectId);
  allow(!!loaded && P.isStaff(user, loaded.ctx));
  const fields = { title: v.title, notes: v.notes, concernedOrgId: v.concernedOrgId, shared: v.shared === "on" };
  if (v.dossierId) {
    await db.update(dossiers).set(fields).where(and(eq(dossiers.id, v.dossierId), eq(dossiers.projectId, v.projectId)));
  } else {
    const [{ m }] = await db.select({ m: max(dossiers.sort) }).from(dossiers).where(eq(dossiers.projectId, v.projectId));
    await db.insert(dossiers).values({ id: newId(), projectId: v.projectId, type: z.enum(DOSSIER_TYPES).parse("autre"), sort: (m ?? -1) + 1, ...fields });
  }
  revalidatePath(`/sites/${v.projectId}`, "layout");
  await flash("saved");
}

export async function deleteDossier(fd: FormData) {
  const user = await requireUser();
  const dossierId = z.string().uuid().parse(fd.get("dossierId"));
  const [d] = await db.select().from(dossiers).where(eq(dossiers.id, dossierId)).limit(1);
  if (!d) return gone();
  const loaded = d && (await loadProject(user, d.projectId));
  // Tout dossier se supprime, y compris ceux créés d'office avec le site : chaque site garde ceux qui le concernent.
  allow(!!loaded && P.isStaff(user, loaded.ctx));
  await db.delete(dossiers).where(eq(dossiers.id, dossierId));
  await audit(user.userId, d.projectId, "dossier", dossierId, "delete", { title: d.title });
  revalidatePath(`/sites/${d.projectId}`, "layout");
  await flash("deleted");
}

// ---------------------------------------------------------------- Annuaire et équipes
export async function createOrganization(fd: FormData) {
  const user = await requireUser();
  allow(P.canManageDirectory(user));
  const v = z.object({
    name: str(160).min(2), type: z.enum(ORG_TYPES), trade: optStr(120), phone: optStr(40),
    email: z.string().trim().toLowerCase().email().or(z.literal("")).transform((s) => s || null),
  }).parse(data(fd));
  // Seul un manager CHATTAL crée une société de type CHATTAL ou client : ces types ouvrent des droits étendus.
  allow(P.isChattalManager(user) || (v.type !== "chattal" && v.type !== "client"));
  const id = newId();
  await db.insert(organizations).values({ id, ...v });
  await audit(user.userId, null, "organization", id, "create", { name: v.name, type: v.type });
  revalidatePath("/annuaire");
  await flash("created");
}

export async function createUser(fd: FormData) {
  const user = await requireUser();
  allow(P.canManageDirectory(user));
  const v = z.object({
    fullName: str(160).min(2), email: z.string().trim().toLowerCase().email(), phone: optStr(40),
    orgId: z.string().uuid(), access: z.enum(ACCESS_LEVELS),
  }).parse(data(fd));
  const [org] = await db.select().from(organizations).where(eq(organizations.id, v.orgId)).limit(1);
  if (!org) return gone();
  // Rejoindre CHATTAL ou un client donne des droits : réservé à qui les a déjà.
  if (org.type === "chattal") allow(P.isChattal(user));
  if (org.type === "client") allow(P.isChattalManager(user) || user.orgId === org.id);
  if (v.access === "manager") allow(P.canGrantManager(user, org.id, org.type));
  const [dup] = await db.select({ id: users.id }).from(users).where(eq(users.email, v.email)).limit(1);
  if (dup) { await flash("error"); redirect("/annuaire?erreur=email"); }
  const id = newId();
  await db.insert(users).values({ id, ...v });
  await audit(user.userId, null, "user", id, "create", { email: v.email, orgId: v.orgId, access: v.access });
  const link = await issueAuthToken(id, "invite");
  await flash("created");
  redirect(`/annuaire?invitation=${encodeURIComponent(link)}&pour=${encodeURIComponent(v.fullName)}`);
}

export async function addMember(fd: FormData) {
  const user = await requireUser();
  const v = z.object({ projectId: z.string().uuid(), userId: z.string().uuid() }).parse(data(fd));
  const loaded = await loadProject(user, v.projectId);
  allow(!!loaded && P.canManageTeam(user, loaded.ctx));
  const [target] = await db.select({ orgType: organizations.type }).from(users)
    .innerJoin(organizations, eq(organizations.id, users.orgId)).where(eq(users.id, v.userId)).limit(1);
  if (!target) return gone();
  // Le rôle sur le site découle du type de société : on ne peut pas inscrire une entreprise comme pilote.
  const role = z.enum(MEMBER_ROLES).parse(target.orgType);
  await db.insert(projectMembers).values({ projectId: v.projectId, userId: v.userId, role }).onDuplicateKeyUpdate({ set: { role } });
  await audit(user.userId, v.projectId, "member", v.userId, "add", { role });
  revalidatePath(`/sites/${v.projectId}/equipe`);
  await flash("created");
}

export async function removeMember(fd: FormData) {
  const user = await requireUser();
  const v = z.object({ projectId: z.string().uuid(), userId: z.string().uuid() }).parse(data(fd));
  const loaded = await loadProject(user, v.projectId);
  allow(!!loaded && P.canManageTeam(user, loaded.ctx));
  await db.delete(projectMembers).where(and(eq(projectMembers.projectId, v.projectId), eq(projectMembers.userId, v.userId)));
  await audit(user.userId, v.projectId, "member", v.userId, "remove");
  revalidatePath(`/sites/${v.projectId}/equipe`);
  await flash("deleted");
}
