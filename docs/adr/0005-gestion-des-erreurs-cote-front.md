# ADR-0005 : Gestion des erreurs côté front

- Statut : Proposé (brouillon, à relire et réécrire par Franck)
- Date : 2026-12-09

## Contexte

Le front reçoit des erreurs HTTP de natures différentes : une action qui échoue, un champ invalide, une ressource absente ou interdite. Sans règle commune, chaque écran a inventé la sienne (toast, message en ligne, redirection), et certains textes révélaient pourquoi une requête était refusée. Dans un SaaS multi-tenant, distinguer « n'existe pas » de « existe chez une autre entreprise » est une fuite d'information (invariant 1).

## Décision

- Une action de l'utilisateur qui échoue (supprimer, annuler, remettre les clés, créer) = un toast.
- Une erreur de saisie sur un champ (400 de validation, email déjà utilisé) = une erreur en ligne, sous le champ concerné.
- Une ressource absente ou interdite sur une page de détail (403, 404 au chargement) = une page 404 affichée en place, URL inchangée, sans toast.
- Un 403 ne révèle jamais sa cause : plusieurs causes sont possibles (droit manquant, autre tenant, objet absent). 403 et 404 partagent le même texte quand ils sont toastés.
- Le corps de la réponse de l'API n'est jamais affiché : chaque couple action et statut a un texte français écrit dans `http-error-messages.ts` (source unique, relue dans `docs/lots/textes-des-toasts.md`).
- Un écran déclare les statuts qu'il affiche lui-même (jeton `HANDLED_STATUSES`) ; l'intercepteur global ne toaste que le reste : 0 (« Serveur injoignable »), 5xx (« Erreur serveur interne »), 429 (décompte), repli 403 / 404 (texte général), autres (« Une erreur est survenue »). 401 reste silencieux (refresh de session).

## Conséquences

- Un utilisateur ne peut pas savoir, par un texte, si un identifiant existe dans un autre tenant. Un écart subsiste : un 404 d'action redirige vers la liste, un 403 laisse la page (décision Q-S7, assumée).
- Les textes précis (409, 422) ne servent que quand la cause est sans risque. Le 409 de `delete-user` reste volontairement vague.
- Tout nouvel appel API ajoute une entrée dans `http-error-messages.ts` ; sans entrée, le texte général s'affiche.
- Pas de branche 422 propre dans l'intercepteur : seul `update-vehicle-status` déclare un texte 422.
- La référence `X-Request-Id` (ADR-0004) n'est ajoutée qu'aux toasts de l'intercepteur global (hors 0 et 429) ; les textes d'écran n'en affichent pas. À confirmer par Franck.
- Accessibilité : un toast d'erreur a `role="alert"`, un succès `role="status"` ; les modales de détail ont `role="dialog"`, le focus initial, Escape et le retour du focus ; les listes de sélection suivent le motif combobox (flèches, Entrée).
