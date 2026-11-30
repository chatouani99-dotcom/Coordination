import "server-only";
import { and, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { organizations, projectMembers, projects, users } from "@/db/schema";
import type { Actor, ProjectCtx } from "./policy";

export type Person = { actor: Actor; ctx: ProjectCtx; fullName: string; email: string; orgName: string };

/**
 * Toutes les personnes rattachées à un site : membres inscrits, managers CHATTAL et chefs de projet du client.
 * Chaque personne vient avec son contexte d'accès, pour filtrer un envoi avec les mêmes règles que l'affichage.
 */
export async function projectPeople(projectId: string): Promise<Person[]> {
  const [p] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!p) return [];
  const rows = await db.select({ u: users, org: organizations, role: projectMembers.role }).from(users)
    .innerJoin(organizations, eq(organizations.id, users.orgId))
    .leftJoin(projectMembers, and(eq(projectMembers.userId, users.id), eq(projectMembers.projectId, projectId)))
    .where(eq(users.active, true));
  return rows
    .filter((r) => r.role !== null || (r.u.access === "manager" && (r.org.type === "chattal" || r.org.id === p.clientOrgId)))
    .map((r) => ({
      actor: { userId: r.u.id, orgId: r.u.orgId, orgType: r.org.type, access: r.u.access },
      ctx: { clientOrgId: p.clientOrgId, memberRole: r.role },
      fullName: r.u.fullName, email: r.u.email, orgName: r.org.name,
    }));
}

/** Sociétés présentes sur un site : entreprises et BET des lots, plus celles des personnes inscrites. */
export async function projectOrgs(projectId: string) {
  const { lots } = await import("@/db/schema");
  const ls = await db.select({ c: lots.contractorOrgId, b: lots.betOrgId }).from(lots).where(eq(lots.projectId, projectId));
  const ids = new Set(ls.flatMap((l) => [l.c, l.b]).filter((x): x is string => !!x));
  const members = await db.select({ orgId: users.orgId }).from(projectMembers)
    .innerJoin(users, eq(users.id, projectMembers.userId)).where(eq(projectMembers.projectId, projectId));
  members.forEach((m) => ids.add(m.orgId));
  if (!ids.size) return [];
  return db.select().from(organizations).where(or(...[...ids].map((i) => eq(organizations.id, i))));
}
