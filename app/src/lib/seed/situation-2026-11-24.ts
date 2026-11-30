// Situation documentaire arrêtée au 24/11/2026 (« CHATTAL – Planning général des CRFM », Bouakkaz & 18 Novembre).
// Un pourcentage n'est repris que s'il figure explicitement dans le document ; sinon l'avancement reste à 0
// et l'état connu est conservé en clair dans `etat`.

type P = "normale" | "haute" | "critique";
/** [zone, tâche, % documenté, dernier état documenté, action restante, responsable indicatif, priorité] */
export type TaskRow = [zone: string | null, title: string, pct: number, etat: string, action: string, responsable: string, priorite: P];
export type LotData = { code: string; name: string; w: number; contractor: string | null; tasks: TaskRow[] };

export const COMPANIES: { name: string; trade: string }[] = [
  { name: "EMS", trade: "Électricité CFO / CFA" },
  { name: "SLS", trade: "Électricité CFO / CFA" },
  { name: "INDEFRIGO", trade: "Froid commercial" },
  { name: "APS", trade: "Plomberie / CVC / désenfumage" },
  { name: "DIWORK", trade: "Carrelage / étanchéité" },
  { name: "VERCOS", trade: "Finitions / interventions diverses" },
  { name: "SMCAP", trade: "GO / maçonnerie / aluminium" },
  { name: "MOTAB", trade: "Métallerie" },
];

export const BOUAKKAZ: LotData[] = [
  { code: "GO", name: "Gros œuvre / carrelage / finitions", w: 30, contractor: null, tasks: [
    ["Carrelage", "Carrelage surface de vente RDC", 90, "Environ 90 % dans le dernier avancement détaillé disponible", "Achever les zones restantes, joints, plinthes et nettoyage.", "DIWORK / GO", "haute"],
    ["Finitions", "Finitions enduit et plâtre", 0, "En cours / signalé dans les avancements précédents", "Achever enduits, reprises, ponçage et préparation peinture.", "Entreprise GO / finitions", "haute"],
    ["Carrelage", "Carrelage sous-sol", 0, "À démarrer / non confirmé dans le dernier point disponible", "Confirmer démarrage, préparer support, poser carrelage, joints et plinthes.", "DIWORK", "haute"],
    ["Carrelage", "Finitions local TGBT", 0, "À terminer selon avancement antérieur", "Achever enduit, peinture, seuils, ventilation et accès du local.", "GO", "haute"],
    ["Finitions", "Finitions sous-sol", 0, "En cours / non soldé", "Achever enduit, plâtre, peinture et réservations architecturales.", "GO", "haute"],
    ["Finitions", "BA13 mezzanine / plafonds", 0, "En cours dans les avancements antérieurs ; statut final non confirmé", "Achever ossature / plaques, joints, trappes de visite et peinture.", "GO / plaquiste", "haute"],
    ["Équipement", "Ouverture dalle / monte-charge", 0, "Ouverture / finitions à vérifier", "Vérifier dimensions, renforts, protections, seuils et conformité avant installation / essais du monte-charge.", "GO / BET / installateur", "haute"],
  ] },
  { code: "CFO", name: "CFO / CFA", w: 17, contractor: "EMS", tasks: [
    [null, "Chemins de câbles RDC et sous-sol", 0, "RDC précédemment achevé ; sous-sol en cours", "Contrôler continuité, fixations, séparation CFO / CFA et terminer les parcours.", "EMS / SLS", "haute"],
    [null, "Tirage câbles CFO", 90, "Environ 90 % dans l'avancement du 12/11", "Achever tirage, repérage, raccordement et essais de tous circuits.", "EMS / SLS", "critique"],
    [null, "Installation CFA", 0, "Démarrage annoncé le 16/11 ; achèvement non confirmé", "Terminer câblage, équipements, brassage et tests selon périmètre prévu.", "EMS / SLS", "haute"],
    [null, "TGBT et tableaux divisionnaires", 0, "Finitions / matériel en cours dans les derniers points", "Achever pose, raccordements, protections, serrage, repérage et schémas à jour.", "EMS / SLS", "critique"],
    [null, "Réglettes et luminaires", 0, "Pose en cours dans les avancements antérieurs", "Achever luminaires RDC / sous-sol / mezzanine et essais de fonctionnement.", "EMS / SLS", "haute"],
    [null, "Éclairage de sécurité / blocs secours", 0, "Non confirmé", "Installer et tester les blocs, BAES / équivalents et signalisation selon étude.", "EMS / SLS", "critique"],
    [null, "Mise à la terre et équipotentialité", 0, "Non confirmé", "Vérifier réseau de terre, liaisons équipotentielles et mesurer la résistance ; fournir PV.", "EMS / SLS / BET", "critique"],
  ] },
  { code: "FRD", name: "Froid commercial", w: 15, contractor: "INDEFRIGO", tasks: [
    [null, "Chemins de câbles et cuivre frigorifique", 0, "À entamer en urgence au 12/11 ; état ultérieur non confirmé", "Achever chemins, supports, cuivre, isolation, repérage et raccordements.", "INDEFRIGO / frigoriste", "critique"],
    [null, "Panneaux sandwich et chambres froides", 0, "Montage en cours au 12/11", "Achever panneaux, étanchéité des joints, portes, seuils et accessoires.", "INDEFRIGO / frigoriste", "critique"],
    [null, "Groupes extérieurs / centrale / condenseurs", 0, "À vérifier ; équipements et raccordements non soldés", "Confirmer supports, implantation, ventilation, raccordement électrique / frigorifique et protections.", "INDEFRIGO / MOTAB si supports", "critique"],
    [null, "Évaporateurs et accessoires frigorifiques", 0, "Non confirmé", "Installer / raccorder évaporateurs, vannes, évacuations condensats et régulation.", "INDEFRIGO", "haute"],
    [null, "Vitrines et équipements froid commercial", 0, "Matériel / pose à confirmer", "Confirmer livraison, implantation, raccordement, mise à niveau et essais en température.", "INDEFRIGO / fournisseur", "critique"],
  ] },
  { code: "PLB", name: "Plomberie", w: 8, contractor: "APS", tasks: [
    [null, "Alimentation eau potable intérieure", 80, "Environ 80 % dans les avancements antérieurs", "Achever distribution, vannes, appareils, calorifuge éventuel et essai de pression.", "APS", "haute"],
    [null, "Évacuation EU intérieure", 80, "Environ 80 % dans les avancements antérieurs", "Achever réseaux, siphons, regards, pentes et essais d'écoulement / étanchéité.", "APS", "haute"],
  ] },
  { code: "CVC", name: "CVC", w: 6, contractor: "APS", tasks: [
    [null, "Cassettes UI", 0, "Posées", "Achever raccordements, alimentation, évacuation condensats, régulation et mise en service.", "APS", "haute"],
    [null, "Splits et groupes extérieurs", 0, "Pose / raccordement à vérifier", "Confirmer unités restantes, supports, liaisons, alimentation et essais.", "APS", "haute"],
  ] },
  { code: "DSF", name: "Désenfumage / ventilation", w: 5, contractor: "APS", tasks: [
    [null, "Gaines désenfumage", 0, "Gaines signalées terminées dans les points antérieurs ; conformité à vérifier", "Contrôler continuité, étanchéité, supports, traversées coupe-feu et conformité plans.", "APS", "critique"],
    [null, "Moteur désenfumage", 0, "Pose à vérifier", "Confirmer pose, raccordement, commande, alimentation secourue si prévue et essai fonctionnel.", "APS / EMS", "critique"],
    [null, "Caisson / habillage BA13", 0, "À finaliser dans l'avancement antérieur", "Achever habillage avec accès de maintenance et finitions.", "GO / APS", "normale"],
    [null, "Ventilation et grilles", 0, "Non confirmé", "Installer grilles, bouches, accessoires et vérifier débits / fonctionnement.", "APS", "haute"],
  ] },
  { code: "MET", name: "Métallerie / équipement", w: 4, contractor: "MOTAB", tasks: [
    [null, "Supports techniques et serrurerie", 0, "À vérifier", "Contrôler supports groupes, fixations, accès et protections anticorrosion.", "MOTAB / GO", "haute"],
    [null, "Monte-charge", 0, "Installation / mise en service non confirmée", "Vérifier livraison, installation, alimentation, essais de sécurité et certificat de mise en service.", "Installateur / MO", "haute"],
  ] },
  { code: "GEN", name: "Tous lots", w: 2, contractor: null, tasks: [
    [null, "Nettoyage et évacuation des matériaux", 0, "Non confirmé", "Évacuer déchets, matériaux et réserves ; libérer accès et zones techniques.", "Toutes entreprises", "haute"],
  ] },
];

export const DIX_HUIT_NOVEMBRE: LotData[] = [
  { code: "GO", name: "Gros œuvre / carrelage / finitions", w: 30, contractor: null, tasks: [
    ["Carrelage", "Carrelage mezzanine", 100, "Achevé au 19/11", "Vérifier joints, plinthes, nettoyage et réserves.", "DIWORK / GO", "normale"],
    ["Carrelage", "Carrelage surface de vente RDC", 90, "Environ 70 % au 19/11 ; environ 90 % au 24/11", "Achever les zones restantes, joints, plinthes et nettoyage.", "DIWORK", "haute"],
    ["Carrelage", "Carrelage chambres froides", 0, "En cours au 19/11", "Achever après validation supports et niveaux ; joints et finitions.", "DIWORK / GO", "haute"],
    ["Préparation sols", "Forme mortier avant carrelage", 0, "En cours au 19/11", "Achever, contrôler niveaux / pentes et temps de séchage avant pose.", "GO / DIWORK", "haute"],
    ["Finitions", "Enduit / plâtre / peinture", 0, "En cours ; statut précis au 24/11 non détaillé", "Achever reprises, ponçage, peinture et finitions dans toutes zones.", "GO / finitions", "haute"],
    ["Finitions", "BA13 mezzanine", 0, "En cours au 19/11", "Achever plaques, joints, trappes, peinture et réservations.", "GO / plaquiste", "haute"],
    ["Métallerie", "Escalier métallique", 0, "À vérifier dans le dernier point", "Achever / contrôler pose, garde-corps, marches, ancrages et finition.", "MOTAB / GO", "haute"],
    ["Menuiserie aluminium", "Menuiserie aluminium / vitrages bureaux", 0, "En cours dans les points antérieurs", "Achever cadres, vitrages, joints, réglages et étanchéité.", "SMCAP / menuisier alu", "haute"],
    ["Équipement", "Rideaux métalliques", 0, "À entamer / en cours selon avancement antérieur", "Achever pose, alimentation, commandes, réglages et essais de sécurité.", "MOTAB / installateur", "haute"],
  ] },
  { code: "CFO", name: "CFO / CFA", w: 17, contractor: "EMS", tasks: [
    [null, "Chemins de câbles CFO", 0, "En cours au 19/11", "Achever parcours, supports, séparation des réseaux et contrôles.", "EMS / SLS", "haute"],
    [null, "Tirage câbles CFO", 80, "Environ 80 % au 11/11 ; état au 24/11 non détaillé", "Achever tirage, repérage, raccordement et essais.", "EMS / SLS", "critique"],
    [null, "Éclairage mezzanine (réglettes / LED)", 0, "En cours au 11/11", "Achever pose, raccordements et essais.", "EMS / SLS", "haute"],
    [null, "Éclairage RDC et locaux annexes", 0, "Non confirmé", "Installer / terminer tous luminaires et commandes.", "EMS / SLS", "haute"],
    [null, "TGBT et tableaux", 0, "Non confirmé comme achevé", "Achever installation, raccordements, protections, repérage et schémas.", "EMS / SLS", "critique"],
    [null, "CFA", 0, "Non confirmé", "Confirmer périmètre, tirer câbles, installer équipements et tester.", "EMS / SLS", "haute"],
    [null, "Éclairage de sécurité / blocs secours", 0, "Non confirmé", "Installer et tester les blocs et signalisation selon étude.", "EMS / SLS", "critique"],
    [null, "Mise à la terre", 0, "Non confirmé", "Vérifier continuité, équipotentialité, mesures et PV.", "EMS / SLS / BET", "critique"],
  ] },
  { code: "FRD", name: "Froid commercial", w: 15, contractor: "INDEFRIGO", tasks: [
    [null, "Chemins de câbles frigorifiques", 80, "Environ 80 % au 24/11", "Achever les 20 % restants, supports, fixations et repérage.", "INDEFRIGO", "critique"],
    [null, "Réseaux cuivre frigorifiques", 80, "Environ 80 % au 24/11", "Achever circuits, brasures, isolation et raccordements.", "INDEFRIGO", "critique"],
    [null, "Panneaux sandwich chambres froides", 0, "En cours au 19/11", "Achever montage, joints, étanchéité, portes et accessoires.", "INDEFRIGO", "critique"],
    [null, "Matériel froid commercial", 0, "En attente de matériel au 24/11", "Confirmer commande, livraison, réception et planning de pose.", "INDEFRIGO / fournisseur", "critique"],
    [null, "Vitrines / meubles frigorifiques", 0, "En attente de matériel au 24/11", "Confirmer livraison, implantation, raccordements et mise en température.", "INDEFRIGO / fournisseur", "critique"],
    [null, "Centrale froid / groupes / condenseurs", 0, "Non confirmé comme achevé", "Vérifier supports, installation, raccordements, ventilation et protections.", "INDEFRIGO / MOTAB", "critique"],
    [null, "Évaporateurs / régulation / évacuation condensats", 0, "Non confirmé", "Installer et raccorder tous accessoires, vannes et régulation.", "INDEFRIGO", "haute"],
  ] },
  { code: "PLB", name: "Plomberie", w: 8, contractor: "APS", tasks: [
    [null, "Alimentation eau potable intérieure", 80, "Environ 80 % au 11/11", "Achever réseau, appareils, vannes et essai de pression.", "APS", "haute"],
    [null, "Évacuation EU intérieure", 80, "Environ 80 % au 11/11", "Achever réseaux, pentes, regards, siphons et essais.", "APS", "haute"],
  ] },
  { code: "CVC", name: "CVC", w: 6, contractor: "APS", tasks: [
    [null, "Cassettes UI", 0, "Posées au 11/11", "Achever raccordements, évacuation condensats, alimentation et mise en service.", "APS", "haute"],
    [null, "Cuivre / circuit frigorifique CVC", 90, "Environ 90 % au 11/11", "Vérifier achèvement, essais pression / vide et isolation.", "APS", "haute"],
    [null, "Splits", 0, "Restants au 11/11", "Installer, raccorder et mettre en service.", "APS", "haute"],
    [null, "Groupes extérieurs", 0, "Restants au 11/11", "Installer supports, unités, raccordements et protections.", "APS", "haute"],
    [null, "Coffrets électriques CVC", 0, "Restants au 11/11", "Installer, raccorder, repérer et tester.", "APS / EMS", "haute"],
  ] },
  { code: "DSF", name: "Désenfumage / ventilation", w: 5, contractor: "APS", tasks: [
    [null, "Gaines de désenfumage", 0, "Démarrées au 26/10 ; état final non confirmé", "Achever réseaux, supports, traversées et grilles.", "APS", "critique"],
    [null, "Moteur de ventilation / désenfumage", 0, "À poser au 11/11", "Installer, raccorder et effectuer essais fonctionnels.", "APS / EMS", "critique"],
    [null, "Essais désenfumage", 0, "Non documentés", "Réaliser essais de commande, démarrage, fonctionnement et fournir PV.", "APS / BET", "critique"],
  ] },
  { code: "GEN", name: "Tous lots", w: 2, contractor: null, tasks: [
    [null, "Nettoyage / évacuation matériaux", 0, "Non confirmé", "Évacuer matériaux, déchets et libérer les accès et zones techniques.", "Toutes entreprises", "haute"],
  ] },
];

/** Démarches du § 2 qui s'ajoutent aux dossiers standard (autorisation, électricité, eau potable). */
export const EXTRA_DOSSIERS: { title: string; lotCode: string | null; shared: boolean; steps: string[] }[] = [
  { title: "Occupation temporaire du domaine public", lotCode: null, shared: false, steps: [
    "Autorisation obtenue", "Période et emprise vérifiées", "Renouvellement ou libération des emprises"] },
  { title: "Eaux usées (EU) — raccordement", lotCode: "PLB", shared: false, steps: [
    "Autorisation de raccordement", "Regard de branchement", "Contrôle pente et écoulement", "Conformité au réseau public"] },
  { title: "Eaux pluviales (EP)", lotCode: "PLB", shared: false, steps: [
    "Exutoire autorisé identifié", "Collecte toiture / façade / sol et descentes", "Regards et raccordement"] },
  { title: "Télécom / Internet", lotCode: null, shared: false, steps: [
    "Demande opérateur", "Fourreaux et arrivée", "Abonnement", "Test de connexion"] },
  { title: "Sécurité incendie / conformité réglementaire", lotCode: null, shared: true, steps: [
    "Exigences applicables vérifiées", "Dossier sécurité", "Équipements et signalétique", "Essais", "Visite / attestation des autorités compétentes"] },
];

/** Notes reprises du document pour les étapes des dossiers standard des deux sites. */
export const DOSSIER_NOTES = {
  autorisation: "Statut non documenté au 24/11. Obtenir copie de l'autorisation officielle délivrée ; vérifier validité, conditions et conformité des travaux. Rassembler plans visés, modificatifs et plans d'exécution approuvés. Paiements Commune / TGR évoqués : 6 764 MAD et 9 070 MAD (total 15 834 MAD), à rapprocher de chaque site, objet et quittance — un paiement ne vaut pas autorisation délivrée.",
  electricite: "Non confirmé dans les avancements au 24/11 (RADEEMA). Vérifier dépôt de demande, devis, paiement, travaux de branchement, compteur, mise sous tension et contrat d'abonnement. Augmentation de puissance : confirmer puissance existante et demandée sur bilan de puissance actualisé (BET).",
  eau: "Non confirmé dans les avancements au 24/11. Vérifier demande de branchement, devis / frais, compteur, raccordement et essai de pression.",
};
