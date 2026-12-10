import type { RowDataPacket } from "mysql2";
import { and, asc, eq, gt, isNull, ne } from "drizzle-orm";
import { db, pool } from "@/db";
import { lots, organizations, projects, purchaseOrders, statements, tasks, users } from "@/db/schema";
import { newId } from "@/lib/crypto";

// Mises à jour de données ponctuelles, appliquées une seule fois chacune (suivi dans app_migrations).

/**
 * Planning du CRFM Bouakkaz pour une livraison le 24/12/2026.
 * Dates estimées par CHATTAL Project Control à partir de la situation du 24/11 et de l'enchaînement habituel
 * des lots ; les trois derniers jours sont réservés au nettoyage et à la réception.
 * [code du lot, tâche, début, fin]
 */
const BOUAKKAZ_PLANNING: [string, string, string, string][] = [
  ["GO", "Carrelage surface de vente RDC", "2026-11-09", "2026-12-11"],
  ["GO", "Finitions enduit et plâtre", "2026-11-02", "2026-12-12"],
  ["GO", "Carrelage sous-sol", "2026-11-30", "2026-12-15"],
  ["GO", "Finitions local TGBT", "2026-12-01", "2026-12-12"],
  ["GO", "Finitions sous-sol", "2026-11-23", "2026-12-14"],
  ["GO", "BA13 mezzanine / plafonds", "2026-11-16", "2026-12-13"],
  ["GO", "Ouverture dalle / monte-charge", "2026-11-23", "2026-12-11"],
  ["CFO", "Chemins de câbles RDC et sous-sol", "2026-11-02", "2026-12-10"],
  ["CFO", "Tirage câbles CFO", "2026-11-09", "2026-12-12"],
  ["CFO", "Installation CFA", "2026-11-16", "2026-12-16"],
  ["CFO", "TGBT et tableaux divisionnaires", "2026-11-23", "2026-12-15"],
  ["CFO", "Réglettes et luminaires", "2026-11-23", "2026-12-16"],
  ["CFO", "Éclairage de sécurité / blocs secours", "2026-12-07", "2026-12-17"],
  ["CFO", "Mise à la terre et équipotentialité", "2026-12-10", "2026-12-17"],
  ["FRD", "Chemins de câbles et cuivre frigorifique", "2026-11-12", "2026-12-12"],
  ["FRD", "Panneaux sandwich et chambres froides", "2026-11-09", "2026-12-12"],
  ["FRD", "Groupes extérieurs / centrale / condenseurs", "2026-12-01", "2026-12-16"],
  ["FRD", "Évaporateurs et accessoires frigorifiques", "2026-12-05", "2026-12-17"],
  ["FRD", "Vitrines et équipements froid commercial", "2026-12-10", "2026-12-19"],
  ["PLB", "Alimentation eau potable intérieure", "2026-11-02", "2026-12-12"],
  ["PLB", "Évacuation EU intérieure", "2026-11-02", "2026-12-12"],
  ["CVC", "Cassettes UI", "2026-11-09", "2026-12-14"],
  ["CVC", "Splits et groupes extérieurs", "2026-11-30", "2026-12-16"],
  ["DSF", "Gaines désenfumage", "2026-11-02", "2026-12-10"],
  ["DSF", "Moteur désenfumage", "2026-12-05", "2026-12-15"],
  ["DSF", "Caisson / habillage BA13", "2026-12-07", "2026-12-15"],
  ["DSF", "Ventilation et grilles", "2026-12-10", "2026-12-17"],
  ["MET", "Supports techniques et serrurerie", "2026-11-23", "2026-12-12"],
  ["MET", "Monte-charge", "2026-12-07", "2026-12-18"],
  ["GEN", "Nettoyage et évacuation des matériaux", "2026-12-18", "2026-12-22"],
];

async function bouakkazPlanning(): Promise<string> {
  const [p] = await db.select().from(projects).where(eq(projects.code, "CRFM-BOUAKKAZ")).limit(1);
  if (!p) return "site introuvable";
  // La livraison au 24/12 est la donnée du client ; le démarrage n'est renseigné que s'il manquait.
  await db.update(projects).set({ targetOpeningDate: "2026-12-24", startDate: p.startDate ?? "2026-10-26" }).where(eq(projects.id, p.id));
  const ls = await db.select().from(lots).where(eq(lots.projectId, p.id));
  let n = 0;
  for (const [code, title, startDate, endDate] of BOUAKKAZ_PLANNING) {
    const lot = ls.find((l) => l.code === code);
    if (!lot) continue;
    // Seules les tâches encore sans dates sont planifiées : rien de ce qui a été saisi à la main n'est écrasé.
    const [r] = await db.update(tasks).set({ startDate, endDate })
      .where(and(eq(tasks.lotId, lot.id), eq(tasks.title, title), isNull(tasks.startDate)));
    n += r.affectedRows;
  }
  return `${n} tâche(s) planifiée(s)`;
}

/**
 * CRFM Mhamid — marchés, compte prorata et TRC, d'après le tableau « Carrefour Market Mhamid prorata et TRC »
 * transmis par CHATTAL : montants TTC (TVA 20 %), prorata 2 % du TTC par chèque au nom de DIWORK, TRC 4 396,96 DH
 * à déduire sur les décomptes. [entreprise, spécialité, montant du marché TTC]
 */
const MHAMID_MARCHES: [string, string, number][] = [
  ["DIWORK", "Gros œuvre", 604205.88], ["DIWORK", "Revêtements", 230502.36], ["DIWORK", "Menuiserie bois", 23316],
  ["AFRIC PLOMB", "Fluides", 1184352], ["ELECTROJACC", "CFO", 566171.86], ["SLS", "CFA", 436399.73], ["FROIDCHEL", "Froid", 1108612.58],
  ["KHAYE SAID", "Peinture", 91200], ["SMCAP", "Aluminium", 716065.68], ["MOTAB", "Menuiserie métallique", 200500],
];

async function mhamidFinances(): Promise<string> {
  const [p] = await db.select().from(projects).where(eq(projects.code, "CRFM-MHAMID")).limit(1);
  if (!p) return "site introuvable";
  // Rien n'est écrasé : si des marchés ont déjà été saisis à la main pour ce site, on ne touche à rien.
  const existing = await db.select({ id: purchaseOrders.id }).from(purchaseOrders).where(eq(purchaseOrders.projectId, p.id)).limit(1);
  if (existing.length) return "marchés déjà saisis, rien d'ajouté";
  const [author] = await db.select({ id: users.id }).from(users).innerJoin(organizations, eq(organizations.id, users.orgId))
    .where(eq(organizations.type, "chattal")).orderBy(asc(users.createdAt)).limit(1);
  if (!author) return "aucun utilisateur CHATTAL";
  const orgs = await db.select().from(organizations);
  const key = (n: string) => n.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const orgId = new Map(orgs.map((o) => [key(o.name), o.id]));
  let created = 0;
  for (const [i, [name, trade, ttc]] of MHAMID_MARCHES.entries()) {
    let id = orgId.get(key(name));
    if (!id) { id = newId(); await db.insert(organizations).values({ id, name, type: "entreprise", trade }); orgId.set(key(name), id); created++; }
    await db.insert(purchaseOrders).values({
      id: newId(), projectId: p.id, orgId: id, object: trade, amountHt: Math.round((ttc / 1.2) * 100) / 100, vatRate: 20, retentionPct: 10, proratePct: 2,
      status: "emis", notes: "Montant repris du tableau prorata / TRC du site. Numéro et date du bon de commande à compléter.",
      createdBy: author.id, createdAt: new Date(Date.UTC(2026, 9, 1, 8, 0, i)),
    });
  }
  await db.update(projects).set({ trcTotal: 4396.96, prorataHolderOrgId: orgId.get("DIWORK") ?? null }).where(eq(projects.id, p.id));
  return `${MHAMID_MARCHES.length} marchés saisis, ${created} société(s) créée(s)`;
}

/**
 * Le prorata est de 2 % du marché TTC sur tous les sites (règle confirmée par CHATTAL le 10/12/2026).
 * Les marchés saisis avant cette règle avec un autre taux sont ramenés à 2 %. Les décomptes ne sont pas modifiés :
 * ceux qui portent encore une déduction de prorata sont seulement signalés.
 */
async function prorataTwoPercent(): Promise<string> {
  const rows = await db.select({ id: purchaseOrders.id, pct: purchaseOrders.proratePct, org: organizations.name, site: projects.code })
    .from(purchaseOrders).innerJoin(organizations, eq(organizations.id, purchaseOrders.orgId)).innerJoin(projects, eq(projects.id, purchaseOrders.projectId))
    .where(ne(purchaseOrders.proratePct, 2));
  for (const r of rows) await db.update(purchaseOrders).set({ proratePct: 2 }).where(eq(purchaseOrders.id, r.id));
  const sts = await db.select({ n: statements.number, v: statements.prorataHt, org: organizations.name, site: projects.code })
    .from(statements).innerJoin(purchaseOrders, eq(purchaseOrders.id, statements.poId)).innerJoin(organizations, eq(organizations.id, purchaseOrders.orgId))
    .innerJoin(projects, eq(projects.id, statements.projectId)).where(gt(statements.prorataHt, 0));
  return `${rows.length} marché(s) ramené(s) à 2 % [${rows.map((r) => `${r.site} ${r.org} ${r.pct} %`).join(" ; ")}] — décomptes avec prorata déduit : ${sts.length} [${sts.map((x) => `${x.site} ${x.org} n° ${x.n} : ${x.v}`).join(" ; ")}]`;
}

const PATCHES: [tag: string, run: () => Promise<string>][] = [
  ["data:bouakkaz-planning-2026-12-24", bouakkazPlanning],
  ["data:mhamid-marches-prorata-trc", mhamidFinances],
  ["data:prorata-2-pourcent", prorataTwoPercent],
];

export async function applyDataPatches(): Promise<string[]> {
  const [rows] = await pool.query<RowDataPacket[]>("select tag from app_migrations");
  const done = new Set(rows.map((r) => r.tag as string));
  const out: string[] = [];
  for (const [tag, run] of PATCHES) {
    if (done.has(tag)) continue;
    const result = await run();
    await pool.query("insert into app_migrations (tag) values (?)", [tag]);
    out.push(`${tag} : ${result}`);
  }
  return out;
}
