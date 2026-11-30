import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { dossierSteps, dossiers, lots, projects, tasks, type Phase } from "@/db/schema";
import { newId } from "./crypto";
import { DOSSIER_TEMPLATES, TPL_CRFM, addDays, daysBetween } from "./templates";

export type NewProject = {
  code: string; name: string; city?: string | null; format?: string; clientOrgId: string; phase: Phase;
  kickoffDate?: string | null; startDate?: string | null; targetOpeningDate?: string | null; openingDate?: string | null;
  createdBy?: string | null;
  /** Site déjà ouvert : tâches à 100 %, dossiers autorisation / électricité / eau marqués faits. */
  completed?: boolean;
  /** Découpage réel du site ; à défaut, le modèle standard. */
  breakdown?: CustomLot[];
};

export type CustomLot = {
  code: string; name: string; w: number; contractorOrgId?: string | null;
  tasks: { title: string; zone?: string | null; verified?: number; statusNote?: string | null; remarks?: string | null;
    responsible?: string | null; priority?: "normale" | "haute" | "critique"; w?: number }[];
};

/**
 * Crée un site avec le découpage standard (12 lots, 32 tâches) et ses trois dossiers.
 * Les dates des tâches sont calées sur la durée démarrage → ouverture ; sans dates, elles restent vides.
 */
export async function createProjectFromTemplate(p: NewProject): Promise<string> {
  const projectId = newId();
  const end = p.openingDate ?? p.targetOpeningDate ?? null;
  const span = p.startDate && end ? Math.max(daysBetween(p.startDate, end), 7) : null;

  await db.transaction(async (tx) => {
    await tx.insert(projects).values({
      id: projectId, code: p.code, name: p.name, city: p.city ?? null, format: p.format ?? "Carrefour Market",
      clientOrgId: p.clientOrgId, phase: p.phase, kickoffDate: p.kickoffDate ?? null, startDate: p.startDate ?? null,
      targetOpeningDate: p.targetOpeningDate ?? null, openingDate: p.openingDate ?? null, createdBy: p.createdBy ?? null,
    });
    if (p.breakdown) {
      const rows = p.breakdown.map((L, i) => ({ id: newId(), projectId, code: L.code, name: L.name, weight: L.w, sort: i, contractorOrgId: L.contractorOrgId ?? null }));
      await tx.insert(lots).values(rows);
      await tx.insert(tasks).values(p.breakdown.flatMap((L, i) => L.tasks.map((t, j) => ({
        id: newId(), projectId, lotId: rows[i].id, title: t.title, zone: t.zone ?? null, weight: t.w ?? 1, sort: j,
        verified: t.verified ?? 0, statusNote: t.statusNote ?? null, remarks: t.remarks ?? null,
        responsible: t.responsible ?? null, priority: t.priority ?? ("normale" as const),
      }))));
    } else {
      const lotRows = TPL_CRFM.map((L, i) => ({ id: newId(), projectId, code: L.code, name: L.name, weight: L.w, sort: i }));
      await tx.insert(lots).values(lotRows);
      await tx.insert(tasks).values(TPL_CRFM.flatMap((L, i) => L.tasks.map(([title, s, e, w], j) => ({
        id: newId(), projectId, lotId: lotRows[i].id, title, weight: w, sort: j, verified: p.completed ? 100 : 0,
        startDate: span && p.startDate ? addDays(p.startDate, Math.round(s * span)) : null,
        endDate: span && p.startDate ? addDays(p.startDate, Math.max(Math.round(e * span), Math.round(s * span) + 1)) : null,
      }))));
    }
    const contractorOf = (code: string | null) => p.breakdown?.find((L) => L.code === code)?.contractorOrgId ?? null;
    for (const [i, D] of DOSSIER_TEMPLATES.entries()) {
      const dossierId = newId();
      await tx.insert(dossiers).values({ id: dossierId, projectId, type: D.type, title: D.title, sort: i, concernedOrgId: contractorOf(D.lotCode) });
      const done = !!p.completed && (D.type === "autorisation" || D.type === "electricite" || D.type === "eau");
      await tx.insert(dossierSteps).values(D.steps.map((st, j) => ({
        id: newId(), dossierId, projectId, sort: j, status: done ? ("fait" as const) : ("a_faire" as const),
        title: typeof st === "string" ? st : st.title, deliverable: typeof st === "string" ? null : st.deliverable,
      })));
    }
  });
  return projectId;
}

/**
 * Cale sur le planning type les tâches qui n'ont pas encore de dates (site créé avant que ses dates soient connues).
 * Les tâches déjà datées, ajoutées à la main ou hors modèle ne sont pas touchées.
 */
export async function scheduleUndatedTasks(projectId: string, startDate: string, endDate: string): Promise<number> {
  const span = Math.max(daysBetween(startDate, endDate), 7);
  const lotRows = await db.select().from(lots).where(eq(lots.projectId, projectId));
  const undated = await db.select().from(tasks).where(and(eq(tasks.projectId, projectId), isNull(tasks.startDate)));
  let n = 0;
  for (const t of undated) {
    const code = lotRows.find((l) => l.id === t.lotId)?.code;
    const tpl = TPL_CRFM.find((L) => L.code === code)?.tasks.find(([title]) => title === t.title);
    if (!tpl) continue;
    const [, s, e] = tpl;
    await db.update(tasks).set({
      startDate: addDays(startDate, Math.round(s * span)),
      endDate: addDays(startDate, Math.max(Math.round(e * span), Math.round(s * span) + 1)),
    }).where(eq(tasks.id, t.id));
    n++;
  }
  return n;
}
