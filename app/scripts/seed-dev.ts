// Comptes fictifs pour les essais (jamais en production) : un par profil, tous inscrits sur Bouakkaz et 18 Novembre.
// Mot de passe commun : essai-chattal-2026
import { and, eq, inArray } from "drizzle-orm";
import { db, pool } from "../src/db";
import { organizations, projectMembers, projects, users } from "../src/db/schema";
import { hashPassword, newId } from "../src/lib/crypto";

const PASSWORD = "essai-chattal-2026";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Comptes d'essai interdits en production");
  const orgs = await db.select().from(organizations);
  const org = (name: string) => orgs.find((o) => o.name === name)!.id;
  const extra = [
    { id: newId(), name: "Atelier Architecture (essai)", type: "architecte" as const, trade: "Architecte" },
    { id: newId(), name: "BET Électricité (essai)", type: "bet" as const, trade: "BET électricité" },
  ];
  await db.insert(organizations).values(extra);
  const passwordHash = await hashPassword(PASSWORD);
  const people = [
    { email: "debbagh@example.com", fullName: "Mohammed Debbagh (essai)", orgId: orgs.find((o) => o.type === "chattal")!.id, access: "manager" as const, role: null },
    { email: "chef.projet@example.com", fullName: "Chef de projet Label'Vie (essai)", orgId: org("Label'Vie"), access: "manager" as const, role: null },
    { email: "autorisations@example.com", fullName: "Responsable autorisations (essai)", orgId: org("Label'Vie"), access: "standard" as const, role: "client" as const },
    { email: "architecte@example.com", fullName: "Architecte (essai)", orgId: extra[0].id, access: "standard" as const, role: "architecte" as const },
    { email: "bet@example.com", fullName: "BET électricité (essai)", orgId: extra[1].id, access: "standard" as const, role: "bet" as const },
    { email: "ems@example.com", fullName: "Chef de chantier EMS (essai)", orgId: org("EMS"), access: "standard" as const, role: "entreprise" as const },
    { email: "aps@example.com", fullName: "Chef de chantier APS (essai)", orgId: org("APS"), access: "standard" as const, role: "entreprise" as const },
    { email: "indefrigo@example.com", fullName: "Chef de chantier INDEFRIGO (essai)", orgId: org("INDEFRIGO"), access: "standard" as const, role: "entreprise" as const },
  ];
  const sites = await db.select().from(projects).where(inArray(projects.code, ["CRFM-BOUAKKAZ", "CRFM-18-NOVEMBRE"]));
  for (const { role, ...p } of people) {
    const id = newId();
    await db.insert(users).values({ id, passwordHash, ...p });
    if (role) await db.insert(projectMembers).values(sites.map((s) => ({ projectId: s.id, userId: id, role })));
  }
  // Le BET d'essai suit le lot CFO / CFA.
  const { lots } = await import("../src/db/schema");
  for (const s of sites) await db.update(lots).set({ betOrgId: extra[1].id }).where(and(eq(lots.projectId, s.id), eq(lots.code, "CFO")));
  console.log(`Comptes d'essai créés (${people.length}) — mot de passe : ${PASSWORD}`);
}

main().then(() => pool.end()).catch((e) => { console.error(e); process.exit(1); });
