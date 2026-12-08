import type { DocCategory, DossierType, MemberRole, OrgType, ReserveStatus } from "@/db/schema";

// Règles d'accès. Toutes les pages et actions passent par ces fonctions : aucune règle n'est écrite ailleurs.

export type Actor = {
  userId: string;
  orgId: string;
  orgType: OrgType;
  access: "manager" | "standard";
};

/** Ce qu'il faut savoir d'un site pour décider : son client, et le rôle de l'acteur s'il en est membre. */
export type ProjectCtx = { clientOrgId: string; memberRole: MemberRole | null };

export const isChattal = (a: Actor) => a.orgType === "chattal";
export const isChattalManager = (a: Actor) => a.orgType === "chattal" && a.access === "manager";
const isClientManagerOf = (a: Actor, p: ProjectCtx) =>
  a.orgType === "client" && a.access === "manager" && a.orgId === p.clientOrgId;

/** Voit tous les sites sans y être inscrit (managers CHATTAL) ou tous ceux de son client (chefs de projet). */
export function canSeeProject(a: Actor, p: ProjectCtx): boolean {
  return isChattalManager(a) || isClientManagerOf(a, p) || p.memberRole !== null;
}

/** Équipe de pilotage du site : CHATTAL (manager, ou membre du site) et chefs de projet du client. Droits d'édition complets. */
export function isStaff(a: Actor, p: ProjectCtx): boolean {
  if (isChattalManager(a) || isClientManagerOf(a, p)) return true;
  return isChattal(a) && p.memberRole !== null;
}

/** Création de sites : managers CHATTAL et chefs de projet client (pour leur propre société). */
export function canCreateProject(a: Actor, clientOrgId: string): boolean {
  return isChattalManager(a) || (a.orgType === "client" && a.access === "manager" && a.orgId === clientOrgId);
}

/** Création de sociétés et d'utilisateurs : tout membre CHATTAL et les chefs de projet client. */
export function canManageDirectory(a: Actor): boolean {
  return isChattal(a) || (a.orgType === "client" && a.access === "manager");
}

/** Qui peut donner le niveau « manager » : seulement un manager, et un client seulement dans sa propre société. */
export function canGrantManager(a: Actor, targetOrgId: string, targetOrgType: OrgType): boolean {
  if (isChattalManager(a)) return targetOrgType === "chattal" || targetOrgType === "client";
  return a.orgType === "client" && a.access === "manager" && a.orgId === targetOrgId;
}

// ---------------------------------------------------------------- Travaux
// Tous les intervenants du site voient l'avancement de tous les lots.
export const canSeeProgress = canSeeProject;

/** Constat, planning, lots, tâches, validation des déclarations. */
export const canEditWorks = isStaff;

/** Une entreprise ne déclare que sur ses propres lots ; la déclaration ne compte qu'après validation. */
export function canDeclareProgress(a: Actor, p: ProjectCtx, lot: { contractorOrgId: string | null }): boolean {
  return p.memberRole === "entreprise" && lot.contractorOrgId === a.orgId;
}

// ---------------------------------------------------------------- Réserves
export const canSeeReserves = canSeeProject;

export function canCreateReserve(a: Actor, p: ProjectCtx, lot: { betOrgId: string | null }): boolean {
  if (isStaff(a, p)) return true;
  return p.memberRole === "bet" && lot.betOrgId === a.orgId;
}

/**
 * Transitions autorisées. L'entreprise fait avancer sa réserve (prise en charge, correction terminée)
 * mais ne la lève jamais ; la levée revient au pilotage ou au BET de la discipline.
 */
export function canMoveReserve(
  a: Actor, p: ProjectCtx, lot: { contractorOrgId: string | null; betOrgId: string | null },
  from: ReserveStatus, to: ReserveStatus,
): boolean {
  if (from === to) return false;
  if (isStaff(a, p)) return true;
  if (p.memberRole === "bet" && lot.betOrgId === a.orgId) return true;
  if (p.memberRole === "entreprise" && lot.contractorOrgId === a.orgId) {
    return (from === "ouverte" && (to === "en_cours" || to === "a_verifier")) || (from === "en_cours" && to === "a_verifier");
  }
  return false;
}

/** Titre, gravité, échéance, lot : jamais l'entreprise. */
export const canEditReserve = isStaff;

// ---------------------------------------------------------------- Dossiers administratifs
export type DossierCtx = { type: DossierType; concernedOrgId: string | null; shared?: boolean };

/**
 * Autorisation : pilotage, architecte, et les personnes du client inscrites au site (responsable des autorisations).
 * Électricité / eau / autre : pilotage et la seule entreprise concernée.
 * Essais et réception, ou dossier marqué « partagé » : tous les intervenants du site.
 */
export function canSeeDossier(a: Actor, p: ProjectCtx, d: DossierCtx): boolean {
  if (isStaff(a, p)) return true;
  if (p.memberRole === null) return false;
  if (d.type === "essais" || d.type === "reception" || d.shared) return true;
  if (d.type === "autorisation") return p.memberRole === "architecte" || p.memberRole === "client";
  return d.concernedOrgId !== null && d.concernedOrgId === a.orgId;
}

export function canEditDossier(a: Actor, p: ProjectCtx, d: DossierCtx): boolean {
  if (isStaff(a, p)) return true;
  return d.type === "autorisation" && (p.memberRole === "architecte" || p.memberRole === "client");
}

// ---------------------------------------------------------------- Documents
const SITE_DOCS: DocCategory[] = ["plans", "plans_autorises", "planning", "rapport", "cr_reunion", "pv_bet", "photo"];

export function canSeeDocument(a: Actor, p: ProjectCtx, doc: { category: DocCategory; dossier: DossierCtx | null }): boolean {
  if (isStaff(a, p)) return true;
  if (p.memberRole === null) return false;
  if (SITE_DOCS.includes(doc.category)) return true;
  if (doc.category === "dossier") return doc.dossier !== null && canSeeDossier(a, p, doc.dossier);
  return false; // marchés, devis, courriers, situations, PV de réception, DOE : pilotage uniquement
}

export function canUploadDocument(a: Actor, p: ProjectCtx, doc: { category: DocCategory; dossier: DossierCtx | null }): boolean {
  if (isStaff(a, p)) return true;
  if (p.memberRole === null) return false;
  if (doc.category === "photo") return true;
  if (doc.category === "plans" || doc.category === "plans_autorises") return p.memberRole === "architecte" || p.memberRole === "bet";
  if (doc.category === "pv_bet") return p.memberRole === "bet";
  if (doc.category === "dossier") return doc.dossier !== null && canEditDossier(a, p, doc.dossier);
  return false;
}

// ---------------------------------------------------------------- Réunions, journal, équipe
export const canSeeMeetings = canSeeProject;
export const canManageMeetings = isStaff;
export const canSeeJournal = canSeeProject;
export const canEditJournal = isStaff;
export const canManageTeam = isStaff;

// ---------------------------------------------------------------- Finances
/**
 * Bons de commande, avenants, décomptes, prorata : équipe de pilotage uniquement (CHATTAL et chefs de projet du client).
 * Entreprises, BET, architecte et autres personnes du client n'y ont aucun accès, pas même en lecture.
 */
export const canSeeFinances = isStaff;
export const canEditFinances = isStaff;
