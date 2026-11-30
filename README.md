# CHATTAL Project Control

Outil de pilotage des chantiers de CHATTAL Ingénierie & Coordination (chantiers Label'Vie / Carrefour Market) :
lots, tâches avec validation de l'avancement, réserves, journal de chantier, rapport PDF, vues par rôle.

## Contenu du dépôt

| Chemin | Rôle |
|---|---|
| `pilot/chattal-project-control.html` | Application pilote (artifact claude.ai, une seule page). Sert de référence fonctionnelle et visuelle. Elle dépend du runtime claude.ai (`window.claude` : base partagée, assets, téléchargements) : elle ne tourne pas telle quelle hors de claude.ai. |
| `supabase/migrations/0001_chattal_project_control.sql` | Schéma de production v1 (PostgreSQL 15+ / Supabase) : tables, RLS par organisation et par chantier, machine d'états des réserves, audit, avancement calculé. |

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
