import type { RowDataPacket } from "mysql2";
import { and, eq, isNull } from "drizzle-orm";
import { db, pool } from "@/db";
import { lots, projects, tasks } from "@/db/schema";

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

const PATCHES: [tag: string, run: () => Promise<string>][] = [
  ["data:bouakkaz-planning-2026-12-24", bouakkazPlanning],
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
