# Textes des toasts et messages d'erreur (front)

Mise à jour : 2026-12-11 (F9 : `update-user`, « Statut inconnu », textes de mot de passe, prénom et nom). À relire par Franck : corriger directement la colonne « Texte affiché », le code suivra.

Source : `parkyn-web/src/app/core/errors/http-error-messages.ts` (action, statut, texte) et `parkyn-web/src/app/core/interceptors/error.interceptor.ts` (statuts sans texte d'action). Le corps de la réponse de l'API n'est jamais affiché.

Textes partagés :

- Texte général d'une action (403 / 404) : « Action impossible : élément introuvable ou accès refusé. »
- Création refusée (403) : « Création impossible : accès refusé. »
- Validation générale (400) : « Les informations saisies n'ont pas pu être validées. Veuillez réessayer. »

## Textes par action

Un statut absent du tableau n'est pas géré par l'écran : l'intercepteur global s'en charge (voir plus bas). Les `0`, `5xx`, `429` et `401` ne sont jamais dans ce tableau.

| Action | Statut | Texte affiché |
|---|---|---|
| `load-vehicles` | 403 | Vous n'avez pas accès à la liste des véhicules. |
| `load-reservations` | 403 | Vous n'avez pas accès à la liste des réservations. |
| `load-dashboard` | 403 | Vous n'avez pas accès au tableau de bord. |
| `load-users` | 403 | Vous n'avez pas accès à la liste des utilisateurs. |
| `search-vehicles` | 403 | Vous n'avez pas accès à la recherche de véhicules. |
| `search-drivers` | 403 | Vous n'avez pas accès à la recherche de conducteurs. |
| `search-agents` | 403 | Vous n'avez pas accès à la recherche d'agents. |
| `create-vehicle` | 400 | Les informations saisies n'ont pas pu être validées. Veuillez réessayer. |
| `create-vehicle` | 403 | Création impossible : accès refusé. |
| `create-user` | 400 | Les informations saisies n'ont pas pu être validées. Veuillez réessayer. |
| `create-user` | 403 | Création impossible : accès refusé. |
| `create-user` | 409 | Cette adresse email est déjà utilisée. |
| `create-reservation` | 400 | Les informations saisies n'ont pas pu être validées. Veuillez réessayer. |
| `create-reservation` | 403, 404 | Action impossible : élément introuvable ou accès refusé. |
| `create-reservation` | 409 | Ce véhicule n'est pas disponible sur cette période. |
| `load-vehicle`, `load-user`, `load-reservation` | 403, 404 | Introuvable ou accès refusé. (texte provisoire : ces statuts affichent la page 404, jamais de toast) |
| `handover-reservation` | 400 | Le kilométrage de départ n'est pas valide. |
| `handover-reservation` | 403, 404 | Action impossible : élément introuvable ou accès refusé. |
| `handover-reservation` | 409 | La remise des clés n'est plus possible dans l'état actuel de la réservation ou du véhicule. |
| `return-reservation` | 400 | Les informations de retour n'ont pas pu être validées. |
| `return-reservation` | 403, 404 | Action impossible : élément introuvable ou accès refusé. |
| `return-reservation` | 409 | Cette réservation ne peut plus être clôturée (annulée, déjà retournée ou clés non remises). |
| `cancel-reservation` | 403, 404 | Action impossible : élément introuvable ou accès refusé. |
| `cancel-reservation` | 409 | Cette réservation ne peut plus être annulée (véhicule déjà remis ou réservation déjà clôturée). |
| `update-vehicle` | 400 | Les informations du véhicule n'ont pas pu être validées. |
| `update-vehicle` | 403, 404 | Action impossible : élément introuvable ou accès refusé. |
| `update-vehicle-status` | 403, 404 | Action impossible : élément introuvable ou accès refusé. |
| `update-vehicle-status` | 422 | Ce changement de statut n'est pas possible dans l'état actuel du véhicule. |
| `delete-vehicle` | 403, 404 | Action impossible : élément introuvable ou accès refusé. |
| `delete-vehicle` | 409 | Ce véhicule a des réservations à venir ou en cours : annulez-les avant de le supprimer. |
| `delete-user` | 403, 404 | Action impossible : élément introuvable ou accès refusé. |
| `delete-user` | 409 | Cette action est impossible dans l'état actuel de l'utilisateur. |
| `update-user` | 400 | Les informations de l'utilisateur n'ont pas pu être validées. (en ligne dans la modale, jamais en toast ; affiché en alerte seulement si le corps du 400 est illisible) |
| `update-user` | 403, 404 | Action impossible : élément introuvable ou accès refusé. (après un 404, redirection vers `/users`) |
| `update-user` | 409 | Cette modification est impossible dans l'état actuel de l'utilisateur. (modale laissée ouverte) |

Point à relire : le 409 de `delete-user` est volontairement vague. Depuis B9, l'API renvoie « Vous ne pouvez pas désactiver votre propre compte », mais le front n'affiche jamais le corps de l'API (ADR-0005).

## Intercepteur global

Pour tout statut que l'écran n'a pas déclaré. Ordre d'évaluation de `error.interceptor.ts`.

| Statut | Texte affiché | Remarque |
|---|---|---|
| 401 | aucun (silencieux) | Le refresh de session s'en occupe (`auth.interceptor.ts`) |
| 429 | Trop de tentatives, réessayez dans N secondes (« 1 seconde » au singulier) | Repli : « Trop de tentatives, réessayez plus tard » si `Retry-After` est absent, nul ou non entier. Aucun toast si l'écran le gère (login). Jamais de référence |
| 0, 502, 504 | Serveur injoignable | Jamais de référence, même si un `X-Request-Id` valide est présent. 502 et 504 : réponses de nginx quand l'API est arrêtée (helper `isUnreachable`) |
| autres 5xx (500, 503…) | Erreur serveur interne | Référence `X-Request-Id` ajoutée si l'en-tête est valide. Un 503 de nginx (limitation de débit, maintenance) reste ici |
| 403, 404 non déclarés | Action impossible : élément introuvable ou accès refusé. | Même texte pour les deux : un refus ne révèle pas sa cause |
| autres (400, 409, 422… non déclarés) | Une erreur est survenue | Texte général. Pas de branche 422 propre : voir `lot-1a-reste-a-faire.md` |

Un 0, un 502, un 504 ou un autre 5xx d'une requête « silencieuse » (rechargement des notifications du header) n'est toasté qu'à la première panne.

## Textes en ligne (hors toast, pour mémoire)

| Où | Texte |
|---|---|
| Listes de sélection (véhicule, conducteur, agent), échec de recherche | Recherche impossible. Réessayez. |
| Listes de sélection, recherche sans résultat | **Aucun résultat.** (NOUVEAU, à valider par Franck) |
| Listes de sélection, recherche en cours | Recherche... |
| Menu des notifications, échec | Impossible de charger les notifications. |
| Véhicule, statut inconnu de l'API (badge) | **Statut inconnu** (NOUVEAU, F9 ; la valeur brute n'est jamais affichée) |
| Création d'utilisateur, mot de passe absent | **Le mot de passe est obligatoire.** (NOUVEAU, F9) |
| Création d'utilisateur, mot de passe trop court ou trop long | 12 caractères minimum. / 128 caractères maximum. |
| Création d'utilisateur, mot de passe d'espaces seuls | Le mot de passe ne peut pas être composé uniquement d'espaces. |
| Modale « Modifier » d'un utilisateur, prénom vide | **Le prénom est obligatoire.** (NOUVEAU, F9) |
| Modale « Modifier » d'un utilisateur, nom vide | **Le nom est obligatoire.** (NOUVEAU, F9) |
