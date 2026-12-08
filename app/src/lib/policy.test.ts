import { describe, expect, it } from "vitest";
import * as P from "./policy";
import type { Actor, ProjectCtx } from "./policy";

const LBV = "org-lbv", OTHER_CLIENT = "org-other";
const yahia: Actor = { userId: "u1", orgId: "org-chattal", orgType: "chattal", access: "manager" };
const suiviSite: Actor = { userId: "u2", orgId: "org-chattal", orgType: "chattal", access: "standard" };
const chefProjet: Actor = { userId: "u3", orgId: LBV, orgType: "client", access: "manager" };
const said: Actor = { userId: "u4", orgId: LBV, orgType: "client", access: "standard" };
const archi: Actor = { userId: "u5", orgId: "org-archi", orgType: "architecte", access: "standard" };
const betElec: Actor = { userId: "u6", orgId: "org-bet-elec", orgType: "bet", access: "standard" };
const elec: Actor = { userId: "u7", orgId: "org-elec", orgType: "entreprise", access: "standard" };
const plombier: Actor = { userId: "u8", orgId: "org-plb", orgType: "entreprise", access: "standard" };

const site = (memberRole: ProjectCtx["memberRole"], clientOrgId = LBV): ProjectCtx => ({ clientOrgId, memberRole });
const lotCfo = { contractorOrgId: "org-elec", betOrgId: "org-bet-elec" };
const lotPlb = { contractorOrgId: "org-plb", betOrgId: "org-bet-fluides" };
const dElec = { type: "electricite" as const, concernedOrgId: "org-elec" };
const dEau = { type: "eau" as const, concernedOrgId: "org-plb" };
const dAuto = { type: "autorisation" as const, concernedOrgId: null };

describe("accès aux sites", () => {
  it("un manager CHATTAL voit tous les sites sans y être inscrit", () => {
    expect(P.canSeeProject(yahia, site(null))).toBe(true);
    expect(P.isStaff(yahia, site(null, OTHER_CLIENT))).toBe(true);
  });
  it("un chef de projet voit et pilote les sites de son client, pas ceux d'un autre client", () => {
    expect(P.isStaff(chefProjet, site(null))).toBe(true);
    expect(P.canSeeProject(chefProjet, site(null, OTHER_CLIENT))).toBe(false);
    expect(P.isStaff(chefProjet, site(null, OTHER_CLIENT))).toBe(false);
  });
  it("un suivi de site CHATTAL ne pilote que les sites qui lui sont attribués", () => {
    expect(P.canSeeProject(suiviSite, site(null))).toBe(false);
    expect(P.isStaff(suiviSite, site("chattal"))).toBe(true);
  });
  it("une entreprise non inscrite ne voit rien ; appartenir à une société ne suffit pas", () => {
    expect(P.canSeeProject(elec, site(null))).toBe(false);
    expect(P.canSeeDocument(elec, site(null), { category: "plans", dossier: null })).toBe(false);
  });
});

describe("travaux", () => {
  it("tous les intervenants voient l'avancement, seul le pilotage le modifie", () => {
    expect(P.canSeeProgress(plombier, site("entreprise"))).toBe(true);
    expect(P.canEditWorks(plombier, site("entreprise"))).toBe(false);
    expect(P.canEditWorks(betElec, site("bet"))).toBe(false);
    expect(P.canEditWorks(said, site("client"))).toBe(false);
    expect(P.canEditWorks(chefProjet, site(null))).toBe(true);
  });
  it("une entreprise ne déclare que sur ses lots ; client, BET et architecte ne déclarent pas", () => {
    expect(P.canDeclareProgress(elec, site("entreprise"), lotCfo)).toBe(true);
    expect(P.canDeclareProgress(elec, site("entreprise"), lotPlb)).toBe(false);
    expect(P.canDeclareProgress(betElec, site("bet"), lotCfo)).toBe(false);
    expect(P.canDeclareProgress(said, site("client"), lotCfo)).toBe(false);
  });
});

describe("réserves", () => {
  it("une entreprise fait avancer sa réserve mais ne la lève jamais", () => {
    const s = site("entreprise");
    expect(P.canMoveReserve(elec, s, lotCfo, "ouverte", "en_cours")).toBe(true);
    expect(P.canMoveReserve(elec, s, lotCfo, "en_cours", "a_verifier")).toBe(true);
    expect(P.canMoveReserve(elec, s, lotCfo, "a_verifier", "levee")).toBe(false);
    expect(P.canMoveReserve(elec, s, lotCfo, "ouverte", "levee")).toBe(false);
    expect(P.canMoveReserve(elec, s, lotCfo, "a_verifier", "ouverte")).toBe(false);
  });
  it("une entreprise ne touche pas aux réserves d'un autre lot et ne modifie pas le contenu", () => {
    expect(P.canMoveReserve(elec, site("entreprise"), lotPlb, "ouverte", "en_cours")).toBe(false);
    expect(P.canEditReserve(elec, site("entreprise"))).toBe(false);
  });
  it("un BET crée et lève les réserves de sa discipline seulement", () => {
    expect(P.canCreateReserve(betElec, site("bet"), lotCfo)).toBe(true);
    expect(P.canCreateReserve(betElec, site("bet"), lotPlb)).toBe(false);
    expect(P.canMoveReserve(betElec, site("bet"), lotCfo, "a_verifier", "levee")).toBe(true);
    expect(P.canMoveReserve(betElec, site("bet"), lotPlb, "a_verifier", "levee")).toBe(false);
  });
});

describe("dossiers administratifs", () => {
  it("l'électricien voit le dossier électricité, pas le dossier eau ni l'autorisation", () => {
    const s = site("entreprise");
    expect(P.canSeeDossier(elec, s, dElec)).toBe(true);
    expect(P.canSeeDossier(elec, s, dEau)).toBe(false);
    expect(P.canSeeDossier(elec, s, dAuto)).toBe(false);
    expect(P.canEditDossier(elec, s, dElec)).toBe(false);
  });
  it("le plombier voit le dossier eau, pas le dossier électricité", () => {
    expect(P.canSeeDossier(plombier, site("entreprise"), dEau)).toBe(true);
    expect(P.canSeeDossier(plombier, site("entreprise"), dElec)).toBe(false);
  });
  it("essais, réception et dossiers partagés sont visibles par tous les intervenants, modifiables par le pilotage", () => {
    const essais = { type: "essais" as const, concernedOrgId: null };
    const partage = { type: "autre" as const, concernedOrgId: null, shared: true };
    const prive = { type: "autre" as const, concernedOrgId: null, shared: false };
    expect(P.canSeeDossier(plombier, site("entreprise"), essais)).toBe(true);
    expect(P.canEditDossier(plombier, site("entreprise"), essais)).toBe(false);
    expect(P.canSeeDossier(elec, site("entreprise"), partage)).toBe(true);
    expect(P.canSeeDossier(elec, site("entreprise"), prive)).toBe(false);
    expect(P.canSeeDossier(elec, site(null), essais)).toBe(false);
  });
  it("l'architecte et le responsable des autorisations suivent le dossier d'autorisation", () => {
    expect(P.canEditDossier(archi, site("architecte"), dAuto)).toBe(true);
    expect(P.canEditDossier(said, site("client"), dAuto)).toBe(true);
    expect(P.canSeeDossier(archi, site("architecte"), dElec)).toBe(false);
    expect(P.canSeeDossier(said, site(null), dAuto)).toBe(false);
  });
});

describe("documents", () => {
  it("plans, rapports, PV et comptes rendus sont visibles par tous les intervenants", () => {
    for (const category of ["plans", "plans_autorises", "planning", "rapport", "cr_reunion", "pv_bet", "photo"] as const) {
      expect(P.canSeeDocument(plombier, site("entreprise"), { category, dossier: null })).toBe(true);
    }
  });
  it("les documents administratifs sont réservés au pilotage", () => {
    for (const category of ["marche", "devis", "courrier", "situation", "pv_reception", "doe", "autre"] as const) {
      expect(P.canSeeDocument(elec, site("entreprise"), { category, dossier: null })).toBe(false);
      expect(P.canSeeDocument(archi, site("architecte"), { category, dossier: null })).toBe(false);
      expect(P.canSeeDocument(said, site("client"), { category, dossier: null })).toBe(false);
      expect(P.canSeeDocument(chefProjet, site(null), { category, dossier: null })).toBe(true);
    }
  });
  it("les pièces d'un dossier suivent la visibilité du dossier", () => {
    expect(P.canSeeDocument(elec, site("entreprise"), { category: "dossier", dossier: dElec })).toBe(true);
    expect(P.canSeeDocument(plombier, site("entreprise"), { category: "dossier", dossier: dElec })).toBe(false);
    expect(P.canSeeDocument(elec, site("entreprise"), { category: "dossier", dossier: null })).toBe(false);
  });
  it("une entreprise dépose des photos mais pas de plans", () => {
    expect(P.canUploadDocument(elec, site("entreprise"), { category: "photo", dossier: null })).toBe(true);
    expect(P.canUploadDocument(elec, site("entreprise"), { category: "plans", dossier: null })).toBe(false);
    expect(P.canUploadDocument(archi, site("architecte"), { category: "plans", dossier: null })).toBe(true);
  });
});

describe("finances", () => {
  it("réservées au pilotage : CHATTAL et chefs de projet du client", () => {
    expect(P.canSeeFinances(yahia, site(null))).toBe(true);
    expect(P.canSeeFinances(suiviSite, site("chattal"))).toBe(true);
    expect(P.canSeeFinances(chefProjet, site(null))).toBe(true);
  });
  it("fermées à tous les autres, même inscrits sur le site", () => {
    expect(P.canSeeFinances(elec, site("entreprise"))).toBe(false);
    expect(P.canSeeFinances(betElec, site("bet"))).toBe(false);
    expect(P.canSeeFinances(archi, site("architecte"))).toBe(false);
    expect(P.canSeeFinances(said, site("client"))).toBe(false);
    expect(P.canSeeFinances(suiviSite, site(null))).toBe(false);
    expect(P.canSeeFinances(chefProjet, site(null, OTHER_CLIENT))).toBe(false);
  });
});

describe("annuaire", () => {
  it("CHATTAL et les chefs de projet créent sociétés et utilisateurs ; les autres non", () => {
    expect(P.canManageDirectory(suiviSite)).toBe(true);
    expect(P.canManageDirectory(chefProjet)).toBe(true);
    expect(P.canManageDirectory(said)).toBe(false);
    expect(P.canManageDirectory(elec)).toBe(false);
  });
  it("personne ne se donne des droits de manager au-dessus des siens", () => {
    expect(P.canGrantManager(suiviSite, "org-chattal", "chattal")).toBe(false);
    expect(P.canGrantManager(chefProjet, "org-chattal", "chattal")).toBe(false);
    expect(P.canGrantManager(chefProjet, LBV, "client")).toBe(true);
    expect(P.canGrantManager(yahia, "org-elec", "entreprise")).toBe(false);
  });
});
