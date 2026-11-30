import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { authTokens, organizations, projectMembers, projects, sessions, users } from "@/db/schema";
import { newToken, sha256 } from "./crypto";
import type { Actor, ProjectCtx } from "./policy";
import { canSeeProject } from "./policy";

const COOKIE = "cpc_session";
const SESSION_DAYS = 30;

export type CurrentUser = Actor & { fullName: string; email: string; locale: "fr" | "ar" | "en"; orgName: string };

export async function createSession(userId: string) {
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400000);
  await db.insert(sessions).values({ tokenHash: sha256(token), userId, expiresAt });
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userId));
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
  jar.delete(COOKIE);
}

/** Utilisateur connecté, ou null. Mis en cache pour la durée de la requête. */
export const currentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [row] = await db
    .select({ u: users, orgType: organizations.type, orgName: organizations.name })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(organizations, eq(organizations.id, users.orgId))
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date()), eq(users.active, true)))
    .limit(1);
  if (!row) return null;
  return {
    userId: row.u.id, orgId: row.u.orgId, orgType: row.orgType, access: row.u.access,
    fullName: row.u.fullName, email: row.u.email, locale: row.u.locale, orgName: row.orgName,
  };
});

export async function requireUser(): Promise<CurrentUser> {
  const u = await currentUser();
  if (!u) redirect("/connexion");
  return u;
}

/** Charge un site et le contexte d'accès de l'utilisateur ; null si le site n'existe pas ou ne lui est pas visible. */
export async function loadProject(user: Actor, projectId: string) {
  const [p] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!p) return null;
  const [m] = await db.select({ role: projectMembers.role }).from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, user.userId))).limit(1);
  const ctx: ProjectCtx = { clientOrgId: p.clientOrgId, memberRole: m?.role ?? null };
  if (!canSeeProject(user, ctx)) return null;
  return { project: p, ctx };
}

/** Lien à usage unique pour définir son mot de passe (invitation : 7 jours ; réinitialisation : 2 heures). */
export async function issueAuthToken(userId: string, purpose: "invite" | "reset"): Promise<string> {
  const token = newToken();
  const ttl = purpose === "invite" ? 7 * 86400000 : 2 * 3600000;
  await db.insert(authTokens).values({ tokenHash: sha256(token), userId, purpose, expiresAt: new Date(Date.now() + ttl) });
  return `${process.env.APP_URL ?? "http://localhost:3000"}/mot-de-passe/${token}`;
}

export async function findAuthToken(token: string) {
  const [row] = await db.select().from(authTokens)
    .where(and(eq(authTokens.tokenHash, sha256(token)), isNull(authTokens.usedAt), gt(authTokens.expiresAt, new Date()))).limit(1);
  return row ?? null;
}
