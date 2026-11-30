# CHATTAL Project Control — cahier des charges (v0.1, à corriger)

Rédigé à partir des réponses de Yahia du 30/11/2026. Les points marqués **[À confirmer]** sont des hypothèses.

## 1. Contexte

CHATTAL assure l'OPC / coordination, l'AMO et la MOD des chantiers d'aménagement de magasins (Carrefour Market pour Label'Vie, et à terme d'autres formats et d'autres clients), avec parfois du métré et le suivi de dossiers administratifs (SRM…). Un chantier dure environ 60 jours du démarrage à l'ouverture. Le point qui bloque le plus souvent une ouverture est le **courant définitif** (procédure SRM et sous-traitants).

L'outil suit chaque site de A à Z et remplace le suivi dispersé entre WhatsApp, e-mails et fichiers.

## 2. Intervenants et droits

| Profil | Personnes | Voit | Peut modifier |
|---|---|---|---|
| CHATTAL (administrateur) | Yahia, Mohammed Debbagh | Tout, tous les sites | Tout |
| CHATTAL (suivi de site) **[À confirmer]** | Personnes présentes sur les autres sites | Les sites qui leur sont attribués | Avancement, réserves, journal, photos |
| Label'Vie — chefs de projet | Mustafa Msbahi, Fatimezzahra Farah | Tout, sur les sites Label'Vie | Avancement **[À confirmer]**, commentaires |
| Label'Vie — autorisations | Said | Dossier d'autorisation de ses sites | Étapes et pièces du dossier d'autorisation **[À confirmer]** |
| Architecte | selon le site | Plans, planning, réunions, réserves, dossier d'autorisation | Étapes et pièces du dossier d'autorisation, dépôt de plans |
| BET (électricité, froid, fluides, structure) | selon le site | Plans, planning, avancement, réunions, réserves de sa discipline | PV de visite, réserves de sa discipline |
| Entreprise | selon le lot | Ses lots, ses réserves, réunions, rapports d'avancement, plans ; le dossier SRM qui la concerne | Déclaration d'avancement (facultative), réponse aux réserves |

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

Un an après la clôture, le site passe en **archive** : il n'apparaît plus que sous forme de fiche résumée (nom, ville, dates, entreprises, chiffres clés). **[À confirmer]** : les documents sont conservés mais masqués, pas supprimés.

## 4. Modules

### 4.1 Tableau de bord
Par site : phase, avancement validé / prévu, jours avant ouverture, état des trois dossiers (autorisation, électricité, eau), réserves ouvertes, prochaine réunion. Les blocages (dossier SRM en retard, tâche hors délai) ressortent en premier.

### 4.2 Suivi des travaux
- Découpage par lots et tâches à partir d'un modèle par format (Carrefour Market standard : 12 lots, 32 tâches), **modifiable par site** : ajout, suppression, travaux supplémentaires et modifications (marqués « TS »).
- L'avancement est saisi par CHATTAL lors des visites (constat). Les entreprises peuvent déclarer un avancement ; il ne compte qu'après validation.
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
4. Contrat d'abonnement **[position à confirmer]**
5. Paiement du devis
6. Travaux SRM
7. Pose du compteur
8. Mise sous tension

**Eau potable (SRM)**
1. Demande de branchement
2. Contrat d'abonnement
3. Paiement
4. Pose du compteur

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
Rapport d'avancement (environ 3 par semaine) : photos + avancement par lot + tâches terminées / en cours, en PDF à l'en-tête CHATTAL, envoyé par e-mail et partageable sur WhatsApp.

### 4.8 Alertes par e-mail
Rappels de réunion ; nouvel indice de plan ; réserve créée ou en retard (à l'entreprise) ; étape de dossier dont l'échéance est dépassée (à CHATTAL) ; résumé hebdomadaire par site pour Label'Vie.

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
Application web Next.js, base PostgreSQL et stockage de fichiers Supabase (sauvegardes automatiques, accès contrôlés en base), e-mails transactionnels depuis une adresse du domaine CHATTAL.
