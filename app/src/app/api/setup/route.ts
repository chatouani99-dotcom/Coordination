import { timingSafeEqual } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument } from "@/lib/pdf";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { runMigrations } from "@/db/migrate";
import { organizations, users } from "@/db/schema";
import { issueAuthToken } from "@/lib/auth";
import { seedInitial } from "@/lib/seed";
import { applyDataPatches } from "@/lib/seed/patches";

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
  const patches = await applyDataPatches();
  let adminLink: string | null = null;
  if (email) {
    const [admin] = await db.select({ id: users.id, hasPassword: users.passwordHash }).from(users)
      .innerJoin(organizations, eq(organizations.id, users.orgId))
      .where(and(eq(users.email, email), eq(organizations.type, "chattal"), eq(users.access, "manager"))).limit(1);
    if (admin && !admin.hasPassword) adminLink = await issueAuthToken(admin.id, "invite");
  }
  return Response.json({ migrations, seeded: seed.created, sites: seed.sites, patches, adminLink, checks: await selfCheck(), overview: await overview() });
}

/** Vérifie ce qui dépend du serveur : écriture dans le dossier des fichiers, génération de PDF, configuration des e-mails. */
async function selfCheck() {
  const out = { uploads: false, pdf: false, mailConfigured: !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD) };
  try {
    const dir = path.resolve(process.env.UPLOAD_DIR ?? path.join(process.cwd(), ".uploads"));
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, ".essai"), "ok");
    await rm(path.join(dir, ".essai"));
    out.uploads = true;
  } catch (e) { console.error("Dossier des fichiers inaccessible", e); }
  try {
    out.pdf = await new Promise<boolean>((resolve, reject) => {
      const doc = new PDFDocument({ size: "A4" });
      let n = 0;
      doc.on("data", (c: Buffer) => { n += c.length; }).on("end", () => resolve(n > 500)).on("error", reject);
      doc.font("Helvetica-Bold").text("Essai").end();
    });
  } catch (e) { console.error("Génération PDF impossible", e); }
  return out;
}

/** État des données, en lecture seule : avancement de chaque site et dernière saisie. Sert à vérifier qu'un déploiement n'a rien altéré. */
async function overview() {
  const { lots, progressUpdates, projects, tasks } = await import("@/db/schema");
  const { projectStats } = await import("@/lib/progress");
  const { desc } = await import("drizzle-orm");
  const [ps, ls, tk, [lastUpdate]] = await Promise.all([
    db.select().from(projects), db.select().from(lots), db.select().from(tasks),
    db.select({ at: progressUpdates.submittedAt }).from(progressUpdates).orderBy(desc(progressUpdates.submittedAt)).limit(1),
  ]);
  return {
    lastProgressEntry: lastUpdate?.at ?? null,
    sites: ps.map((p) => {
      const mine = tk.filter((t) => t.projectId === p.id);
      return {
        code: p.code, verified: Math.round(projectStats(ls.filter((l) => l.projectId === p.id), mine).verified),
        tasks: mine.length, dated: mine.filter((t) => t.startDate).length, opening: p.targetOpeningDate ?? p.openingDate,
      };
    }),
  };
}
