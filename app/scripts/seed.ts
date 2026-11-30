// Données de départ : sociétés CHATTAL et Label'Vie, compte administrateur, les sept sites.
// Sans effet si la base contient déjà des sites.  Usage : SEED_ADMIN_EMAIL=… npx tsx scripts/seed.ts
import { db, pool } from "../src/db";
import { organizations, projects, users } from "../src/db/schema";
import { hashPassword, newId, newToken } from "../src/lib/crypto";
import { createProjectFromTemplate } from "../src/lib/projects";

const SITES = [
  { code: "CRFM-MHAMID", name: "CRFM Mhamid", city: "Marrakech", openingDate: "2026-10-01" },
  { code: "CRFM-BAB-DOUKKALA", name: "CRFM Bab Doukkala", city: "Marrakech", openingDate: "2026-11-26" },
  { code: "CRFM-AGADIR-MASSIRA", name: "CRFM Agadir Massira", city: "Agadir", openingDate: "2026-11-26" },
  { code: "CRFM-AGADIR-FOUNTY", name: "CRFM Agadir Founty", city: "Agadir", openingDate: "2026-11-26" },
  { code: "CRFM-TAGHAZOUT", name: "CRFM Taghazout", city: "Taghazout", openingDate: "2026-11-30" },
  { code: "CRFM-18-NOVEMBRE", name: "CRFM 18 Novembre", city: null, openingDate: null },
  { code: "CRFM-BOUAKKAZ", name: "CRFM Bouakkaz", city: null, openingDate: null },
];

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

  for (const s of SITES) {
    await createProjectFromTemplate({
      ...s, clientOrgId: lbv, createdBy: adminId, completed: !!s.openingDate,
      phase: s.openingDate ? "apres_ouverture" : "travaux",
    });
  }
  console.log(`Créé : 2 sociétés, ${SITES.length} sites, administrateur ${email}`);
  if (!process.env.SEED_ADMIN_PASSWORD) console.log(`Mot de passe provisoire : ${password}`);
}

main().then(() => pool.end()).catch((e) => { console.error(e); process.exit(1); });
