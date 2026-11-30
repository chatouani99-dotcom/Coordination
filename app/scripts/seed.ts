// Données de départ : sociétés CHATTAL et Label'Vie, compte administrateur, les sept sites.
// Sans effet si la base contient déjà des sites.  Usage : SEED_ADMIN_EMAIL=… npx tsx scripts/seed.ts
import { db, pool } from "../src/db";
import { and, eq, max } from "drizzle-orm";
import { dossierSteps, dossiers, organizations, projects, users } from "../src/db/schema";
import { hashPassword, newId, newToken } from "../src/lib/crypto";
import { createProjectFromTemplate, type CustomLot } from "../src/lib/projects";
import { BOUAKKAZ, COMPANIES, DIX_HUIT_NOVEMBRE, DOSSIER_NOTES, EXTRA_DOSSIERS, type LotData } from "./data/situation-2026-11-24";

const SITES = [
  { code: "CRFM-MHAMID", name: "CRFM Mhamid", city: "Marrakech", openingDate: "2026-10-01" },
  { code: "CRFM-BAB-DOUKKALA", name: "CRFM Bab Doukkala", city: "Marrakech", openingDate: "2026-11-26" },
  { code: "CRFM-AGADIR-MASSIRA", name: "CRFM Agadir Massira", city: "Agadir", openingDate: "2026-11-26" },
  { code: "CRFM-AGADIR-FOUNTY", name: "CRFM Agadir Founty", city: "Agadir", openingDate: "2026-11-26" },
  { code: "CRFM-TAGHAZOUT", name: "CRFM Taghazout", city: "Taghazout", openingDate: "2026-11-30" },
  { code: "CRFM-18-NOVEMBRE", name: "CRFM 18 Novembre", city: "Marrakech", openingDate: null, data: DIX_HUIT_NOVEMBRE },
  { code: "CRFM-BOUAKKAZ", name: "CRFM Bouakkaz", city: "Marrakech", openingDate: null, data: BOUAKKAZ },
] as { code: string; name: string; city: string | null; openingDate: string | null; data?: LotData[] }[];

async function main() {
  if ((await db.select({ id: projects.id }).from(projects).limit(1)).length) {
    console.log("Base déjà initialisée : rien à faire.");
    return;
  }
  const email = process.env.SEED_ADMIN_EMAIL;
  if (!email) throw new Error("SEED_ADMIN_EMAIL est requis");

  const chattal = newId(), lbv = newId(), adminId = newId();
  await db.insert(organizations).values([
    { id: chattal, name: "CHATTAL Ingénierie & Coordination", type: "chattal" },
    { id: lbv, name: "Label'Vie", type: "client" },
  ]);
  const password = process.env.SEED_ADMIN_PASSWORD ?? newToken().slice(0, 14);
  await db.insert(users).values({
    id: adminId, email: email.toLowerCase(), fullName: process.env.SEED_ADMIN_NAME ?? "Yahia",
    orgId: chattal, access: "manager", passwordHash: await hashPassword(password),
  });

  const orgId = new Map<string, string>();
  for (const c of COMPANIES) {
    const id = newId(); orgId.set(c.name, id);
    await db.insert(organizations).values({ id, name: c.name, type: "entreprise", trade: c.trade });
  }
  const toBreakdown = (data: LotData[]): CustomLot[] => data.map((L) => ({
    code: L.code, name: L.name, w: L.w, contractorOrgId: L.contractor ? orgId.get(L.contractor) : null,
    tasks: L.tasks.map(([zone, title, verified, statusNote, remarks, responsible, priority]) => ({ zone, title, verified, statusNote, remarks, responsible, priority })),
  }));

  for (const { data, ...s } of SITES) {
    const projectId = await createProjectFromTemplate({
      ...s, clientOrgId: lbv, createdBy: adminId, completed: !!s.openingDate,
      phase: s.openingDate ? "apres_ouverture" : "travaux", breakdown: data && toBreakdown(data),
    });
    if (!data) continue;
    // Sites en cours : notes de la situation du 24/11 et démarches supplémentaires.
    for (const [type, note] of Object.entries(DOSSIER_NOTES) as [keyof typeof DOSSIER_NOTES, string][]) {
      await db.update(dossiers).set({ notes: note }).where(and(eq(dossiers.projectId, projectId), eq(dossiers.type, type)));
    }
    const [{ m }] = await db.select({ m: max(dossiers.sort) }).from(dossiers).where(eq(dossiers.projectId, projectId));
    for (const [i, D] of EXTRA_DOSSIERS.entries()) {
      const dossierId = newId();
      const contractor = D.lotCode ? data.find((L) => L.code === D.lotCode)?.contractor : null;
      await db.insert(dossiers).values({
        id: dossierId, projectId, type: "autre", title: D.title, shared: D.shared, sort: (m ?? 0) + 1 + i,
        concernedOrgId: contractor ? orgId.get(contractor) : null,
      });
      await db.insert(dossierSteps).values(D.steps.map((title, j) => ({ id: newId(), dossierId, projectId, title, sort: j })));
    }
  }
  console.log(`Créé : ${2 + COMPANIES.length} sociétés, ${SITES.length} sites, administrateur ${email}`);
  if (!process.env.SEED_ADMIN_PASSWORD) console.log(`Mot de passe provisoire : ${password}`);
}

main().then(() => pool.end()).catch((e) => { console.error(e); process.exit(1); });
