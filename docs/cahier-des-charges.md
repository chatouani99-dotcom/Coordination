# CHATTAL Project Control — cahier des charges (v0.2)

Rédigé à partir des réponses de Yahia du 30/11/2026.

## 1. Contexte

CHATTAL assure l'OPC / coordination, l'AMO et la MOD des chantiers d'aménagement de magasins (Carrefour Market pour Label'Vie, et à terme d'autres formats et d'autres clients), avec parfois du métré et le suivi de dossiers administratifs (SRM…). Un chantier dure environ 60 jours du démarrage à l'ouverture. Le point qui bloque le plus souvent une ouverture est le **courant définitif** (procédure SRM et sous-traitants).

L'outil suit chaque site de A à Z et remplace le suivi dispersé entre WhatsApp, e-mails et fichiers.

## 2. Intervenants et droits

| Profil | Personnes | Voit | Peut modifier |
|---|---|---|---|
| CHATTAL — manager | Yahia, Mohammed Debbagh | Tout, tous les sites | Tout |
| CHATTAL — suivi de site | Personnes présentes sur les autres sites | Les sites qui leur sont attribués | Tout sur ces sites |
| Label'Vie — chefs de projet (manager) | Mustafa Msbahi, Fatimezzahra Farah | Tout, sur les sites Label'Vie | Tout sur ces sites (tâches, réunions, réserves, dossiers…) |
| Label'Vie — autorisations | Said | Documents du site, dossier d'autorisation | Étapes et pièces du dossier d'autorisation |
| Architecte | selon le site | Documents du site, dossier d'autorisation | Étapes et pièces du dossier d'autorisation, dépôt de plans |
| BET (électricité, froid, fluides, structure) | selon le site | Avancement et documents du site | PV de visite, réserves de sa discipline |
| Entreprise | selon le lot | Avancement de tous les lots, rapports, PV, comptes rendus, plans, réserves, réunions ; le dossier SRM qui la concerne | Déclaration d'avancement sur ses lots (facultative), réponse à ses réserves |

Tout membre CHATTAL et les chefs de projet Label'Vie créent les sociétés et les comptes utilisateurs. En pratique, ce sont eux qui mettent à jour les étapes des dossiers.

Règles :
- L'accès se donne site par site. Appartenir à une société ne donne accès à aucun site par défaut.
- L'entreprise d'électricité voit le dossier SRM électricité ; l'entreprise de plomberie voit le dossier SRM eau potable ; les autres entreprises ne voient ni l'un ni l'autre.
- Les documents administratifs (marchés, devis, courriers, autorisations, situations) ne sont visibles que par CHATTAL et les chefs de projet Label'Vie.

## 3. Cycle de vie d'un site

1. **Lancement** — réunion de kick-off (premier événement du site)
2. **Études**
3. **Travaux** (souvent démarrés avant l'obtention de l'autorisation)
4. **Pré-réception**
5. **Ouverture** (date d'ouverture du magasin)
6. **Après ouverture** — levée des réserves, DOE, réception définitive, compte prorata
7. **Clôturé**

Un an après la clôture, le site passe en **archive** : il est rangé à part sous forme de fiche résumée, mais tout son historique et ses documents restent consultables. Les fichiers lourds sont compressés.

## 4. Modules

### 4.1 Tableau de bord
Par site : phase, avancement validé / prévu, jours avant ouverture, état des trois dossiers (autorisation, électricité, eau), réserves ouvertes, prochaine réunion. Les blocages (dossier SRM en retard, tâche hors délai) ressortent en premier.

### 4.2 Suivi des travaux
- Découpage par lots et tâches à partir d'un modèle par format (Carrefour Market standard : 12 lots, 32 tâches), **modifiable par site** : ajout, suppression, travaux supplémentaires et modifications (marqués « TS »).
- L'avancement est saisi par CHATTAL lors des visites (constat). Les entreprises peuvent déclarer un avancement ; il ne compte qu'après validation.
- Chaque tâche porte : pourcentage validé, dernier état constaté, reste à faire, responsable indicatif (plusieurs sociétés peuvent partager un lot) et priorité (normale, haute, critique).
- Avancement des lots et du site calculé (pondéré), comparé au prévu ; planning Gantt.
- Journal de visite : effectifs par entreprise, travaux constatés, photos, priorités.

### 4.3 Réserves
Émises à tout moment (pas seulement à la pré-réception). Ouverte → en correction → à vérifier → levée. L'entreprise ne lève jamais sa propre réserve. Photos avant / après, échéance, gravité.

### 4.4 Dossiers administratifs (suivi par étapes)
Un dossier est une liste d'étapes ordonnées. Pour chaque étape : état (à faire / en cours / fait / bloqué), date, échéance facultative, note, pièces jointes. Les étapes sont modifiables par site.

**Autorisation de travaux et d'aménagement** (déposée par l'architecte, suivie par Said chez Label'Vie)
1. Constitution du dossier
2. Dépôt (Rokhas)
3. Instruction / commission
4. Avis (favorable, favorable sous réserves, défavorable)
5. Paiement des taxes
6. Autorisation délivrée

**Électricité — courant définitif (SRM)**
1. Demande de branchement ou d'augmentation de puissance
2. Demande d'étude / devis SRM
3. Devis reçu
4. Contrat d'abonnement (position variable selon les cas : l'ordre des étapes se modifie par site)
5. Paiement du devis
6. Travaux SRM
7. Pose du compteur
8. Mise sous tension

**Eau potable — AEP (SRM)**
1. Demande de branchement
2. Contrat d'abonnement
3. Paiement
4. Pose du compteur

**Essais, conformité et mise en service** — 14 contrôles (électricité, TGBT, terre, CFA, éclairage de secours, AEP, EU / EP, CVC, froid, chambres froides, désenfumage, incendie, monte-charge, rideaux), chacun avec son livrable attendu (PV, rapport, certificat). Visible par tous les intervenants.

**Dossier de réception / remise des clés** — plans de récolement, dossier technique, garanties, PV d'essais, administratif, réserves, PV de réception, nettoyage.

**Dossiers libres par site** — occupation temporaire du domaine public, eaux usées (EU), eaux pluviales (EP), télécom, sécurité incendie… Chacun peut être réservé au pilotage et à une entreprise, ou ouvert à tous les intervenants.

Vocabulaire : AEP = eau potable, EU = eaux usées, EP = eaux pluviales (comme dans le planning général du 24/11/2026).

### 4.5 Documents
Un espace par site, par catégorie :

| Catégorie | Visible par |
|---|---|
| Plans, plans autorisés, planning | Tous les intervenants du site |
| Rapports d'avancement, comptes rendus de réunion | Tous les intervenants du site |
| PV des BET | CHATTAL, Label'Vie, BET, entreprises concernées |
| Pièces des dossiers SRM / autorisation | Selon le dossier (voir § 2) |
| Marchés, devis, courriers, situations, PV de réception, DOE | CHATTAL et chefs de projet Label'Vie |
| Photos | Tous les intervenants du site |

Les plans ont des **indices** (A, B, C…) : la dernière version est mise en avant, l'historique est conservé, et un e-mail prévient les intervenants à chaque nouvel indice.

### 4.6 Réunions et calendrier
- Types : kick-off, réunion de chantier, coordination, visite Label'Vie, visite BET, commission, réception.
- Planifiées une par une (option « répéter chaque semaine » disponible), avec participants choisis par réunion.
- E-mail d'invitation avec fichier calendrier (s'ajoute à Google Agenda / Outlook), rappel **3 jours avant** (seulement si la réunion a été programmée plus de 3 jours à l'avance) et **24 h avant**.
- Message prêt à coller dans le groupe WhatsApp du site pour les personnes sans e-mail.
- Compte rendu rédigé dans l'outil : présents / absents, points par lot, actions avec responsable et échéance, PDF envoyé aux participants. Les actions non soldées reviennent à la réunion suivante.

### 4.7 Rapports
Rapport d'avancement (environ 3 par semaine), toujours en français : un PDF de photos et un PDF d'avancement par lot (tâches terminées / en cours) à l'en-tête CHATTAL, plus une version texte prête à coller dans WhatsApp.

### 4.8 Alertes par e-mail
Rappels de réunion ; nouvel indice de plan ; réserve créée ou en retard (à l'entreprise) ; étape de dossier dont l'échéance est dépassée (à CHATTAL) ; résumé hebdomadaire par site pour Label'Vie.

### 4.9 Finances (pilotage uniquement)
Visible de CHATTAL et des chefs de projet du client ; aucun accès pour les entreprises, BET, architecte et autres personnes du client.
- **Bon de commande** par intervenant et par site : numéro, date, lot, montant HT, TVA, taux de retenue de garantie et de prorata, pièces jointes.
- **Avenants** : plus-value ou moins-value ; ne comptent dans le marché qu'une fois validés ou signés.
- **Décomptes** : saisis en cumul ; le montant de la période, les retenues et le net à payer se calculent. Étapes datées : reçu → vérifié CHATTAL → validé client → facturé → payé.
- **Compte prorata** : dépenses communes réparties selon le poids de chaque marché, avec le solde par intervenant.
- **Alertes** : intervenant décompté en avance sur ses travaux validés (écart de plus de 10 points), décompte en attente depuis plus de 15 jours, entreprise sans bon de commande.

**Bordereau de prix (facultatif).** Chaque bon de commande peut porter un bordereau : n°, désignation, unité, quantité, prix unitaire. Il se colle depuis Excel (titres et totaux ignorés) et se corrige ligne par ligne. Quand il existe, le montant du bon de commande est la somme des lignes.

**Décomptes en quantités.** Avec un bordereau, un décompte se saisit en quantités cumulées par ligne (pré-remplies avec le décompte précédent), plus un montant « hors bordereau » ; le cumul se calcule seul et un dépassement de la quantité du marché est signalé. Sans bordereau, on saisit le cumul en montant.

**Décompte définitif.** Seul le dernier décompte peut être définitif ; il solde le marché (plus de nouveau décompte) et affiche l'écart avec le marché. La retenue de garantie (10 % par défaut) est alors libérée : montant et date, puis date de paiement ; elle entre dans « à payer » puis « payé ». Pas d'avance au démarrage.

**Du devis au bon de commande.** Le client établit un marché cadre ; chaque entreprise dépose son devis ; une fois le devis confirmé, le client émet le bon de commande. Un marché se suit donc dès le devis (« devis déposé », « devis confirmé — BC attendu », puis « émis », « signé ») : une entreprise qui travaille avant d'avoir son bon de commande est signalée dans « À surveiller ».

**Compte prorata et TRC.** Le prorata est un pourcentage du marché TTC (2 % par défaut), réglé par chèque à l'entreprise qui tient le compte : il n'est pas déduit des décomptes, on note seulement la date de règlement. L'assurance tous risques chantier (TRC) a un montant total par site, réparti selon le poids TTC de chaque marché, et sa part est proposée d'office en déduction sur le prochain décompte de l'entreprise.

**Exports.** Chaque décompte s'édite en PDF (cartouche, détail des quantités, récapitulatif, visas) et en fichier CSV lisible par Excel ; la situation du site (une ligne par décompte) s'exporte aussi pour Excel. Mêmes droits que la rubrique.

## 5. Interface
- Français, arabe (affichage de droite à gauche) et anglais ; chaque utilisateur choisit sa langue. Les textes saisis ne sont pas traduits.
- Une seule application, avec une mise en page pensée pour le téléphone (usage sur site, une main) et une autre pour l'ordinateur ; installable sur l'écran d'accueil du téléphone.
- Tolérante aux mauvaises connexions (envoi des photos repris automatiquement) ; pas de mode hors ligne complet.
- Charte CHATTAL (rouge #9B2635), typographie sobre et lisible dans les trois langues.

## 6. Sites à créer

| Site | État | Ouverture |
|---|---|---|
| CRFM Mhamid | Ouvert | 01/10/2026 |
| CRFM Bab Doukkala | Ouvert | 26/11/2026 |
| CRFM Agadir Massira | Ouvert | 26/11/2026 |
| CRFM Agadir Founty | Ouvert | 26/11/2026 |
| CRFM Taghazout | Ouvert | 30/11/2026 |
| CRFM 18 Novembre | En cours | à préciser |
| CRFM Bouakkaz | En cours | à préciser |

Les sites ouverts sont créés en phase « Après ouverture » (réserves, DOE, compteurs définitifs à vérifier un par un).

## 7. Découpage en versions

**V1** : sites et cycle de vie, suivi des travaux, réserves, dossiers administratifs, documents avec indices, réunions avec rappels et comptes rendus, rapports PDF, trois langues, mobile et ordinateur.

**V2** : approvisionnements et livraisons d'équipements, situations de travaux et compte prorata, suivi du DOE pièce par pièce, synchronisation directe Google Agenda / Outlook, envoi WhatsApp automatique.

## 8. Technique
Tout est hébergé sur le compte Hostinger de CHATTAL (offre Business), sans abonnement supplémentaire :
- application web Next.js (Node.js 22) sur un sous-domaine de `chattal-ingenierie.com` ;
- base de données MySQL ;
- fichiers stockés sur le disque de l'hébergement, hors du dossier public, servis uniquement après contrôle des droits ;
- adresse du site : `opc.chattal-ingenierie.com` ;
- e-mails envoyés depuis l'adresse Gmail de CHATTAL ; rappels de réunion déclenchés par une tâche planifiée toutes les 15 minutes.

Les règles d'accès sont regroupées dans un seul module (`app/src/lib/policy.ts`) couvert par des tests automatiques.
Connexion par e-mail et mot de passe ; les comptes sont créés par invitation (lien à usage unique).
