# CHATTAL Project Control

Outil de pilotage des chantiers de CHATTAL Ingénierie & Coordination (chantiers Label'Vie / Carrefour Market) :
lots, tâches avec validation de l'avancement, réserves, journal de chantier, rapport PDF, vues par rôle.

## Contenu du dépôt

| Chemin | Rôle |
|---|---|
| `pilot/chattal-project-control.html` | Application pilote (artifact claude.ai, une seule page). Sert de référence fonctionnelle et visuelle. Elle dépend du runtime claude.ai (`window.claude` : base partagée, assets, téléchargements) : elle ne tourne pas telle quelle hors de claude.ai. |
| `app/` | **Application de production** (Next.js + MySQL), hébergée sur Hostinger. |
| `docs/cahier-des-charges.md` | Cahier des charges : intervenants, droits, cycle de vie d'un site, modules. |
| `supabase/migrations/0001_chattal_project_control.sql` | Premier schéma (PostgreSQL / Supabase), conservé comme référence. Remplacé par `app/src/db/schema.ts` depuis le choix d'un hébergement 100 % Hostinger. |

## Ce que fait le pilote

- **Tableau de bord** : chantiers actifs / en retard, avancements à valider, réserves ouvertes, livraisons à 30 jours, priorités des 7 prochains jours.
- **Fiche chantier** (onglets) : Lots & avancement (validé / déclaré / prévu, poids normalisés), Planning Gantt, Validations (valider / ajuster / refuser), Réserves (ouverte → en correction → à vérifier → levée), Journal de visite (effectifs, message WhatsApp généré), Rapport PDF A4 paysage.
- **Nouveau chantier** depuis le modèle « Carrefour Market standard » : 12 lots, 32 tâches, dates en fraction de la durée.
- **Voir comme** : coordination CHATTAL, entreprise, client Label'Vie.
- Photos compressées dans le navigateur avant envoi.

Limite du pilote : l'isolation entre entreprises et la vue client ne tiennent qu'à l'interface. La version de production les applique en base (RLS).

## Règles métier clés

- Le seul pourcentage qui compte est `tasks.verified`, modifié uniquement par la coordination (validation d'une déclaration ou constat).
- Une seule déclaration en attente par tâche.
- Une entreprise ne lève jamais sa propre réserve ; seuls CHATTAL ou le BET de la discipline le peuvent.
- L'appartenance à une organisation ne donne jamais accès à tous ses chantiers : tout passe par `project_members`.
- Avancement lot / chantier calculé (moyenne pondérée), jamais saisi.
- Stockage en UTC, affichage `Africa/Casablanca`.

## Développement

```sh
cd app
npm install
cp .env.example .env.local        # renseigner DATABASE_URL
npx drizzle-kit migrate            # crée les tables
SEED_ADMIN_EMAIL=vous@exemple.com npx tsx scripts/seed.ts   # sociétés, compte admin, les sept sites
npm run dev
npm test                           # règles d'accès et calculs d'avancement
```

Les textes de l'interface (français, anglais, arabe) sont dans `app/scripts/messages.mjs` ; `node scripts/messages.mjs` régénère `app/messages/*.json`.

Comptes d'essai (base locale uniquement) : `./scripts/reset-dev.sh` recrée la base, les sept sites et un compte par profil
(`ems@example.com`, `aps@example.com`, `chef.projet@example.com`, `architecte@example.com`, `bet@example.com`… mot de passe `essai-chattal-2026`).

## État d'avancement

Fait :
- connexion et invitations, annuaire des sociétés et utilisateurs, trois langues (français, arabe, anglais) ;
- tableau de bord et fiche site : vue d'ensemble, travaux (constat, dernier état, reste à faire, responsable, priorité, TS), intervenants ;
- dossiers par étapes : autorisation, électricité, eau potable, essais et mise en service, dossier de réception, dossiers libres par site ;
- réserves avec photos, historique et règles de levée ;
- documents par catégorie, avec indices et historique des versions, e-mail aux intervenants à chaque nouvel indice de plan ;
- réunions : invitation par e-mail avec fichier agenda, rappels J-3 et 24 h, compte rendu (présences, points par lot, actions), PDF, texte WhatsApp ;
- journal de visite (effectifs, travaux constatés, photos, texte WhatsApp) ;
- rapports : état d'avancement PDF, rapport photos PDF, point d'avancement WhatsApp.

- déclarations d'avancement par les entreprises et onglet Validations (valider, ajuster, refuser, historique) ;
- diagramme de Gantt par lot et par tâche (axe mois / semaines, repères aujourd'hui et ouverture, couleurs terminé / en retard) ;
- page de site sans onglets : bandeau de synthèse, points à traiter, une tuile par rubrique, puis le détail par lot, par dossier et par réserve ;
- liste complète des travaux par lot, en tableau (Travaux, Début, Fin, Prévu, Validé, Déclaré) ;
- logo CHATTAL (en blanc sur le bandeau rouge, en couleur sur les PDF et la page de connexion).
- finances par site (pilotage uniquement) : bons de commande, bordereau de prix (collé depuis Excel), avenants, décomptes en montant ou en quantités avec leurs étapes, décompte définitif et libération de la retenue de garantie, exports PDF et Excel (CSV), compte prorata, alertes ;
- visionneuse de photos plein écran avec balayage (journal, réserves, réunions) ;

À faire : configuration de l'envoi d'e-mails, saisie des marchés et décomptes des sites ouverts, archivage des sites clôturés.

## Mise en ligne

En ligne sur `https://opc.chattal-ingenierie.com` (Hostinger, offre Business, Node.js 22, base MySQL `u552693503_opc`).

- Variables d'environnement réglées dans hPanel : voir `app/.env.example`. Les fichiers déposés vivent dans `chattal-data`, à côté de `public_html`, et survivent aux déploiements.
- Déployer une nouvelle version : envoyer l'archive `git archive --format=zip -o app.zip HEAD:app` dans `public_html`, lancer la construction Node.js (type `next`), puis appeler `GET /api/setup` avec la clé `CRON_SECRET` (en-tête `Authorization: Bearer …`) : la route applique les migrations en attente et renvoie un auto-contrôle (dossier des fichiers, PDF, e-mails).
- Tâche planifiée toutes les 15 minutes sur `/api/cron` : rappels de réunion et envoi des e-mails en attente.
- Tant que l'envoi d'e-mails n'est pas configuré (`SMTP_*`), les messages restent en file d'attente dans la table `email_outbox` : rien n'est perdu, rien ne part.
- Déploiement automatique à chaque `git push` : possible une fois le dépôt GitHub autorisé dans hPanel (Sites web → Gérer → Avancé → Git).
