import type { DossierType } from "@/db/schema";

// Modèle « Carrefour Market standard » : 12 lots, 32 tâches.
// s / e = début et fin en fraction de la durée (démarrage → ouverture). w = poids.
export type LotTemplate = { code: string; name: string; w: number; tasks: [title: string, s: number, e: number, w: number][] };

export const TPL_CRFM: LotTemplate[] = [
  { code: "GO", name: "Gros œuvre / second œuvre", w: 22, tasks: [
    ["Démolition et dépose", 0, 0.12, 2], ["Maçonnerie et reprises", 0.05, 0.25, 3], ["Enduits et plâtre", 0.2, 0.45, 2],
    ["Faux plafonds", 0.4, 0.75, 2], ["Carrelage et revêtements de sol", 0.45, 0.8, 3], ["Nettoyage final", 0.86, 0.95, 1]] },
  { code: "ETA", name: "Étanchéité", w: 3, tasks: [
    ["Étanchéité WC / sanitaires", 0.3, 0.38, 1], ["Étanchéité chambres froides", 0.32, 0.42, 1]] },
  { code: "PLB", name: "Plomberie / PCI", w: 8, tasks: [
    ["Réseaux EF / EC et évacuations", 0.12, 0.45, 3], ["RIA et réseau PCI", 0.2, 0.6, 2], ["Appareils sanitaires et raccordements", 0.65, 0.82, 1]] },
  { code: "CVC", name: "CVC / désenfumage", w: 9, tasks: [
    ["Gaines de désenfumage", 0.18, 0.45, 2], ["Réseaux aérauliques", 0.3, 0.65, 2], ["Équipements, raccordements et mise en service", 0.6, 0.85, 2]] },
  { code: "CFO", name: "CFO", w: 12, tasks: [
    ["Chemins de câbles", 0.18, 0.35, 1], ["Tirage de câbles", 0.26, 0.55, 2], ["Tableaux électriques", 0.5, 0.72, 2],
    ["Éclairage et blocs de secours", 0.55, 0.8, 2], ["Raccordements et mise sous tension", 0.75, 0.86, 1]] },
  { code: "CFA", name: "CFA / courants faibles", w: 5, tasks: [
    ["Chemins de câbles et tirages", 0.26, 0.55, 2], ["Équipements : vidéo, alarme, réseau", 0.6, 0.85, 2]] },
  { code: "MET", name: "Menuiserie métallique", w: 4, tasks: [["Portes coupe-feu", 0.5, 0.75, 1], ["Garde-corps et grilles", 0.55, 0.8, 1]] },
  { code: "ALU", name: "Menuiserie aluminium", w: 3, tasks: [["Cloisons et châssis aluminium", 0.5, 0.78, 1]] },
  { code: "BOIS", name: "Menuiserie bois", w: 2, tasks: [["Portes et habillages bois", 0.55, 0.8, 1]] },
  { code: "PEI", name: "Peinture", w: 5, tasks: [["Enduits de finition", 0.45, 0.65, 1], ["Peinture intérieure", 0.6, 0.86, 2]] },
  { code: "FRD", name: "Froid commercial", w: 15, tasks: [
    ["Chambres froides", 0.35, 0.65, 2], ["Circuits frigorifiques", 0.45, 0.75, 2], ["Meubles frigorifiques et mise en froid", 0.7, 0.88, 2]] },
  { code: "EQP", name: "Équipements : rayonnage, caisses, mobilier", w: 8, tasks: [["Rayonnage", 0.75, 0.9, 2], ["Caisses et mobilier", 0.8, 0.92, 1]] },
];

// Dossiers créés avec chaque site. Les étapes restent modifiables site par site.
export type StepTemplate = string | { title: string; deliverable: string };
export const DOSSIER_TEMPLATES: { type: DossierType; title: string; lotCode: string | null; steps: StepTemplate[] }[] = [
  { type: "autorisation", title: "Autorisation de travaux et d'aménagement", lotCode: null, steps: [
    "Constitution du dossier", "Dépôt sur Rokhas", "Instruction / commission", "Avis de la commission", "Paiement des taxes", "Autorisation délivrée"] },
  { type: "electricite", title: "Électricité — courant définitif (SRM)", lotCode: "CFO", steps: [
    "Demande de branchement / augmentation de puissance", "Demande d'étude et de devis SRM", "Devis reçu", "Contrat d'abonnement",
    "Paiement du devis", "Travaux SRM", "Pose du compteur", "Mise sous tension"] },
  { type: "eau", title: "Eau potable (SRM)", lotCode: "PLB", steps: [
    "Demande de branchement", "Contrat d'abonnement", "Paiement", "Pose du compteur"] },
  { type: "essais", title: "Essais, conformité et mise en service", lotCode: null, steps: [
    { title: "Électricité CFO", deliverable: "Rapport d'essais électrique + schémas à jour" },
    { title: "TGBT / tableaux", deliverable: "PV de vérification + dossier tableaux" },
    { title: "Terre / équipotentialité", deliverable: "PV de mesure" },
    { title: "CFA / sécurité", deliverable: "PV de tests / configuration" },
    { title: "Éclairage / secours", deliverable: "PV de fonctionnement" },
    { title: "AEP plomberie", deliverable: "PV d'essai / réception" },
    { title: "EU / EP", deliverable: "PV d'écoulement / plan de récolement" },
    { title: "CVC", deliverable: "Fiches de mise en service" },
    { title: "Froid commercial", deliverable: "PV de mise en service + relevés de températures" },
    { title: "Chambres froides", deliverable: "PV de réception / relevés" },
    { title: "Désenfumage / ventilation", deliverable: "PV d'essais + rapport BET" },
    { title: "Incendie", deliverable: "PV de vérification / avis compétent" },
    { title: "Monte-charge", deliverable: "Certificat / rapport de mise en service" },
    { title: "Rideaux métalliques", deliverable: "PV de fonctionnement" }] },
  { type: "reception", title: "Dossier de réception / remise des clés", lotCode: null, steps: [
    { title: "Plans de récolement", deliverable: "Architecture, CFO/CFA, plomberie, CVC, froid, désenfumage, VRD/EP" },
    { title: "Dossier technique", deliverable: "Fiches techniques, notices, schémas, références et réglages" },
    { title: "Garanties et maintenance", deliverable: "Garanties fournisseurs / entreprises, contrats, consignes d'entretien" },
    { title: "PV d'essais", deliverable: "Électricité, terre, plomberie, froid, CVC, désenfumage, incendie, monte-charge" },
    { title: "Administratif", deliverable: "Autorisations, plans visés, quittances, branchements concessionnaires" },
    { title: "Réserves", deliverable: "PV de visite contradictoire, liste des réserves par lot, délais de levée" },
    { title: "Réception", deliverable: "PV de réception / remise des clés, inventaire, relevés compteurs" },
    { title: "Nettoyage", deliverable: "Évacuation des matériaux et déchets, nettoyage complet" }] },
];

export function addDays(iso: string, n: number): string {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000);
}
