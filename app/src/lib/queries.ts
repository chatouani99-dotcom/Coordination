import "server-only";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { dossierSteps, dossiers, lots, organizations, projectMembers, projects, reserves, tasks } from "@/db/schema";
import type { Actor } from "./policy";
import { canSeeDossier, isChattalManager } from "./policy";
import { projectStats, today } from "./progress";
import { dossierSummary } from "@/components/ui";

/** Sites visibles par l'utilisateur, avec le rôle qu'il y tient. */
export async function visibleProjects(user: Actor) {
  const memberships = await db.select().from(projectMembers).where(eq(projectMembers.userId, user.userId));
  const roleByProject = new Map(memberships.map((m) => [m.projectId, m.role]));
  const all = await db.select().from(projects);
  return all
    .filter((p) => isChattalManager(user) || (user.orgType === "client" && user.access === "manager" && p.clientOrgId === user.orgId) || roleByProject.has(p.id))
    .map((p) => ({ project: p, ctx: { clientOrgId: p.clientOrgId, memberRole: roleByProject.get(p.id) ?? null } }));
}

/** Dossiers qui conditionnent l'ouverture : les seuls affichés sur les cartes du tableau de bord. */
const KEY_DOSSIERS = ["autorisation", "electricite", "eau"];

/** Tableau de bord : avancement, dossiers visibles et réserves ouvertes de chaque site. */
export async function dashboard(user: Actor) {
  const visible = await visibleProjects(user);
  const ids = visible.map((v) => v.project.id);
  if (!ids.length) return [];
  const on = today();
  const [allLots, allTasks, allDossiers, allSteps, openReserves, clients] = await Promise.all([
    db.select().from(lots).where(inArray(lots.projectId, ids)),
    db.select().from(tasks).where(inArray(tasks.projectId, ids)),
    db.select().from(dossiers).where(inArray(dossiers.projectId, ids)),
    db.select().from(dossierSteps).where(inArray(dossierSteps.projectId, ids)),
    db.select({ projectId: reserves.projectId, n: sql<number>`count(*)` }).from(reserves)
      .where(and(inArray(reserves.projectId, ids), ne(reserves.status, "levee"))).groupBy(reserves.projectId),
    db.select({ id: organizations.id, name: organizations.name }).from(organizations).where(eq(organizations.type, "client")),
  ]);
  const clientName = new Map(clients.map((c) => [c.id, c.name]));
  const reservesBy = new Map(openReserves.map((r) => [r.projectId, Number(r.n)]));
  return visible.map(({ project, ctx }) => ({
    project, ctx,
    clientName: clientName.get(project.clientOrgId) ?? "",
    stats: projectStats(allLots.filter((l) => l.projectId === project.id), allTasks.filter((t) => t.projectId === project.id), on),
    openReserves: reservesBy.get(project.id) ?? 0,
    dossiers: allDossiers.filter((d) => d.projectId === project.id && KEY_DOSSIERS.includes(d.type) && canSeeDossier(user, ctx, d)).sort((a, b) => a.sort - b.sort)
      .map((d) => ({ dossier: d, summary: dossierSummary(allSteps.filter((s) => s.dossierId === d.id), on) })),
  }));
}
