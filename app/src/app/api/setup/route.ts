import { timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { runMigrations } from "@/db/migrate";
import { organizations, users } from "@/db/schema";
import { issueAuthToken } from "@/lib/auth";
import { seedInitial } from "@/lib/seed";

export const dynamic = "force-dynamic";

/**
 * Mise en service et mises à jour : applique les migrations, crée les données de départ si la base est vide,
 * et tant que l'administrateur n'a pas choisi son mot de passe, renvoie un lien à usage unique pour le faire.
 * Protégée par la même clé que la tâche planifiée ; sans effet quand tout est déjà en place.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? new URL(req.url).searchParams.get("cle") ?? "";
  const ok = secret.length >= 16 && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return new Response("Refusé", { status: 401 });

  const migrations = await runMigrations();
  const email = process.env.SEED_ADMIN_EMAIL?.toLowerCase();
  const seed = email ? await seedInitial({ email, name: process.env.SEED_ADMIN_NAME ?? "Yahia" }) : { created: false, sites: 0 };
  let adminLink: string | null = null;
  if (email) {
    const [admin] = await db.select({ id: users.id, hasPassword: users.passwordHash }).from(users)
      .innerJoin(organizations, eq(organizations.id, users.orgId))
      .where(and(eq(users.email, email), eq(organizations.type, "chattal"), eq(users.access, "manager"))).limit(1);
    if (admin && !admin.hasPassword) adminLink = await issueAuthToken(admin.id, "invite");
  }
  return Response.json({ migrations, seeded: seed.created, sites: seed.sites, adminLink });
}
