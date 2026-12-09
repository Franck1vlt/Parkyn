# Matrice de caractérisation : autorisations du lot 1a

- **Photographie de :** code actuel, avant A3 (`hasRole`)
- **Doit repasser à l'identique après :** A3 (`hasAuthority`)
- **Test associé :** `AuthorizationMatrixTest`

## Légende

| Valeur | Signification |
| ------ | ------------- |
| `OK`   | La sécurité laisse passer : statut ni 400, ni 401, ni 403 (un 404 sur un id inexistant compte comme OK) |
| `403`  | Refusé par la sécurité à un utilisateur connecté (permission manquante) |
| `401`  | Refusé par la sécurité à un anonyme (depuis le 2026-11-05 ; `403` avant, voir « Écarts mesurés ») |

Résultat de la première exécution : 104 cas, tous conformes à cette matrice. Les lignes 27 à 31 ont été ajoutées ensuite (nouveaux endpoints).

## Matrice

| #                 | Méthode | URL                                | Corps                  | ADMIN | AGENT | DRIVER | Anonyme | Permission cible |
| ----------------- | ------- | ---------------------------------- | ---------------------- | ----- | ----- | ------ | ------- | --- |
| **Auth**          |
| 1                 | POST    | `/api/v1/auth/login`               | `LoginRequest`         | OK    | OK    | OK     | OK      | aucune (public) |
| 2                 | POST    | `/api/v1/auth/refresh`             | cookie `refresh_token` | OK    | OK    | OK     | OK      | aucune (public) |
| 3                 | POST    | `/api/v1/auth/register`            | `RegisterRequest`      | OK    | OK    | OK     | OK      | aucune (public) |
| 4                 | POST    | `/api/v1/auth/logout`              | -                      | OK    | OK    | OK     | `401`      | `isAuthenticated()` |
| 5                 | GET     | `/api/v1/auth/me`                  | -                      | OK    | OK    | OK     | `401`      | `isAuthenticated()` |
| 30                | POST    | `/api/v1/auth/verify-email`        | `VerifyEmailRequest`   | OK    | OK    | OK     | OK      | aucune (public) |
| 31                | POST    | `/api/v1/auth/resend-verification` | `ResendVerificationRequest` | OK | OK  | OK     | OK      | aucune (public) |
| **Dashboard**     |
| 6                 | GET     | `/api/v1/dashboard`                | -                      | OK    | OK    | `403`     | `401`      | `dashboard:read:all` |
| **Notifications** |
| 7                 | GET     | `/api/v1/notifications`            | -                      | OK    | OK    | OK     | `401`      | `notification:read:own` |
| 8                 | PATCH   | `/api/v1/notifications/{id}/read`  | -                      | OK    | OK    | OK     | `401`      | `notification:read:own` |
| 9                 | PATCH   | `/api/v1/notifications/read-all`   | -                      | OK    | OK    | OK     | `401`      | `notification:read:own` |
| **Réservations**  |
| 10                | GET     | `/api/v1/reservations`             | -                      | OK    | OK    | OK     | `401`      | `reservation:read:all` ou `reservation:read:own` |
| 11                | POST    | `/api/v1/reservations`             | `ReservationRequest`   | OK    | OK    | OK     | `401`      | `reservation:create:all` ou `reservation:create:own` |
| 12                | GET     | `/api/v1/reservations/{id}`        | -                      | OK    | OK    | OK     | `401`      | `reservation:read:all` ou `reservation:read:own` |
| 13                | POST    | `/api/v1/reservations/{id}/return` | `ReturnVehicleRequest` | OK    | OK    | `403`     | `401`      | `reservation:return:all` |
| 27                | PATCH   | `/api/v1/reservations/{id}`        | `ReservationUpdateRequest` | OK | OK  | OK     | `401`      | `reservation:update:all` ou `reservation:update:own` |
| 28                | POST    | `/api/v1/reservations/{id}/cancel` | -                      | OK    | OK    | OK     | `401`      | `reservation:cancel:all` ou `reservation:cancel:own` |
| 29                | POST    | `/api/v1/reservations/{id}/handover` | `HandoverRequest`    | OK    | OK    | `403`  | `401`      | `reservation:handover:all` (V17) |
| **Utilisateurs**  |
| 14                | GET     | `/api/v1/users`                    | -                      | OK    | OK    | `403`     | `401`      | `user:read:all` |
| 15                | POST    | `/api/v1/users`                    | `UserRequest`          | OK    | OK    | `403`     | `401`      | `user:create` |
| 16                | GET     | `/api/v1/users/{id}`               | -                      | OK    | OK    | `403`     | `401`      | `user:read:all` |
| 17                | PATCH   | `/api/v1/users/{id}`               | `UserUpdateRequest`    | OK    | OK    | `403`     | `401`      | `user:update` |
| 18                | DELETE  | `/api/v1/users/{id}`               | -                      | OK    | OK    | `403`     | `401`      | `user:status:update` |
| 19                | PATCH   | `/api/v1/users/{id}/reactivate`    | -                      | OK    | OK    | `403`     | `401`      | `user:status:update` |
| 20                | GET     | `/api/v1/users/drivers`            | -                      | OK    | OK    | `403`     | `401`      | `user:read:all` |
| **Véhicules**     |
| 21                | GET     | `/api/v1/vehicles`                 | -                      | OK    | OK    | OK     | `401`      | `vehicle:read` |
| 22                | POST    | `/api/v1/vehicles`                 | `VehicleRequest`       | OK    | `403` | `403`     | `401`      | `vehicle:create` |
| 23                | GET     | `/api/v1/vehicles/{id}`            | -                      | OK    | OK    | OK     | `401`      | `vehicle:read` |
| 24                | PATCH   | `/api/v1/vehicles/{id}`            | `VehicleUpdateRequest` | OK    | OK    | `403`     | `401`      | `vehicle:update` |
| 25                | DELETE  | `/api/v1/vehicles/{id}`            | -                      | OK    | `403` | `403`     | `401`      | `vehicle:delete` |
| 26                | PATCH   | `/api/v1/vehicles/{id}/status`     | `VehicleStatusRequest` | OK    | OK    | `403`     | `401`      | `vehicle:status:update` |

**Colonne « Permission cible »** : la permission que l'endpoint exigera après A3.

- **†** : la permission cible **change le comportement** (le DRIVER gagne l'accès aux véhicules et à ses notifications ; l'AGENT perd la création et la suppression de véhicules). Ces endpoints gardent `hasRole` pendant la bascule A3, puis passent à leur permission dans une étape séparée « changements de comportement », avec mise à jour de cette matrice.
- Ligne 14 (`GET /users`) : décision produit, l'AGENT peut voir la liste de tous les comptes (il ne peut créer, modifier ou désactiver que des conducteurs, grâce à `UserAccessPolicy`). Changement de comportement appliqué : l'AGENT est passé de `403` à `OK` (voir « Changements de comportement »).
- `user:create`, `user:update` et `user:status:update` sont accordées à l'AGENT par la V11 : la permission ouvre la gestion des comptes, `UserAccessPolicy` la limite aux conducteurs.

## Changements de comportement

Modifications volontaires de la matrice, décidées après la bascule A3. Chaque case modifiée est listée ici.

| Date | Lignes | Case | Avant | Après | Raison |
| ---- | ------ | ---- | ----- | ----- | ------ |
| 2026-10-21 | 7, 8, 9 (notifications) | DRIVER | `403` | OK | Le conducteur a un espace personnel et reçoit ses propres notifications (`notification:read:own`). La portée est garantie par `findByIdAndUserId` et le filtre par utilisateur |
| 2026-10-21 | 21, 23 (lecture des véhicules) | DRIVER | `403` | OK | Le conducteur consulte les véhicules pour réserver (`vehicle:read`) |
| 2026-10-21 | 14 (`GET /users`) | AGENT | `403` | OK | L'agent consulte la liste de tous les comptes (`user:read:all`). Il ne crée, modifie ou désactive que des conducteurs (`UserAccessPolicy`). La réponse ne contient aucune donnée sensible (pas de hash de mot de passe) |
| 2026-10-21 | 22 (`POST /vehicles`) | AGENT | OK | `403` | Seul l'ADMIN ajoute des véhicules au parc (`vehicle:create` retirée à l'AGENT par la V12) |
| 2026-10-21 | 25 (`DELETE /vehicles/{id}`) | AGENT | OK | `403` | Seul l'ADMIN retire un véhicule du parc (`vehicle:delete`, réservée à l'ADMIN depuis la V11). L'AGENT garde la modification et le statut |
| 2026-10-22 | 10, 12 (lecture des réservations) | DRIVER | `403` | OK | Espace réservations du conducteur (`reservation:read:own`). La portée est appliquée dans la requête SQL par `ReservationScope` : le DRIVER ne voit que ses réservations, et la réservation d'un autre répond `404`, comme un id inexistant (`ReservationScopeTest`) |
| 2026-10-22 | 11 (`POST /reservations`) | DRIVER | `403` | OK | Le conducteur réserve pour lui-même (`reservation:create:own`) : conducteur = utilisateur du token, pas d'agent référent, `400` s'il désigne un conducteur. Pour tous : état et kilométrage au départ repris du véhicule, `agentId` ignoré (AGENT/ADMIN = agent référent) |
| 2026-10-23 | 27, 28 (nouveaux endpoints) | tous | - | OK (anonyme `403`) | Modification et annulation d'une réservation. Portée dans la requête SQL (`ReservationScope`, action `update` / `cancel`) : le DRIVER sur ses réservations, avant leur début ; l'AGENT et l'ADMIN sur tout le tenant (annulation avant le début, modification tant qu'elle n'est pas retournée). Hors portée : `404` (`ReservationChangeTest`) |
| 2026-10-29 | 30 (nouvel endpoint) | tous | - | OK | Vérification de l'adresse email (B3) : public, comme l'inscription, et ignoré par `JwtAuthFilter` (`PUBLIC_AUTH_PATHS`). Le jeton est envoyé dans le corps JSON, jamais dans l'URL. Jeton valide : `200` et compte `ACTIVE` ; inconnu, déjà utilisé ou compte qui n'est plus en attente (`DISABLED` compris) : même `400` ; expiré : `410` (`EmailVerificationTest`). Dans la matrice, un jeton expiré créé dans `setUp()` donne `410`, car un jeton inconnu répondrait `400`, compté comme un refus |
| 2026-10-29 | 31 (nouvel endpoint) | tous | - | OK | Renvoi du lien de vérification (B3) : public, ignoré par `JwtAuthFilter` (`PUBLIC_AUTH_PATHS`). Toujours `202` sans corps, que le compte existe ou non (pas d'énumération) ; seul un compte en attente reçoit un nouveau lien, les anciens jetons non consommés sont supprimés (`EmailVerificationTest`) |
| 2026-10-23 | 29 (nouvel endpoint) | ADMIN, AGENT | - | OK | Remise du véhicule (état des lieux de départ et remise des clés) : kilométrage saisi, état repris du véhicule, à partir du rendez-vous de début et jusqu'au rendez-vous de fin. Permission `reservation:handover:all` (V17), refusée au DRIVER (`ReservationHandoverTest`) |
| 2026-10-30 | 2 (`POST /auth/refresh`) | tous | OK | OK | Cases inchangées, contrat modifié (C1) : le refresh token n'est plus dans le corps mais dans le cookie `HttpOnly` `refresh_token` (`Path=/api/v1/auth/refresh`). La matrice l'envoie par `CookieOption.REFRESH_TOKEN` ; sans cookie, la ligne répondrait `401`, compté comme un refus. Un token envoyé dans le corps est ignoré, tous les refus donnent le même `401` (`RefreshCookieTest`) |
| 2026-10-30 | 1, 4 (login, logout) | tous | OK | OK | Cases inchangées (C1) : le login pose le cookie et ne renvoie plus `refresh_token` dans le JSON ; le logout révoque les refresh tokens et efface le cookie (`Max-Age=0`). Logout anonyme toujours `403` |
| 2026-11-03 | 2 (`POST /auth/refresh`) | tous | OK | OK | Cases inchangées, contrat modifié (C2) : le refresh exige l'en-tête `X-XSRF-TOKEN` égal au cookie `XSRF-TOKEN` (double-submit), sinon `403` sans consommer le refresh token (`CsrfTest`). La matrice l'envoie par `TestRequests.csrfToken()` dans la branche `CookieOption.REFRESH_TOKEN`. Le refresh token est désormais à usage unique même en cas de requêtes simultanées : une seule réussit, les autres reçoivent le même `401` (`RefreshCookieTest`) |
| 2026-11-03 | 1 (`POST /auth/login`) | tous | OK | OK | Cases inchangées (C2) : le login pose aussi le cookie `XSRF-TOKEN`. Il n'est pas protégé par le CSRF (corps JSON exigé, `415` sinon) |
| 2026-11-03 | tous les endpoints authentifiés | ADMIN, AGENT, DRIVER | - | - | Hors matrice (C2) : un access token mal formé, mal signé ou vide répondait `500` ; il répond maintenant `401`, comme un token expiré (`JwtAuthFilterTest`). Ce `401` n'a pas de corps, alors que le refresh renvoie « Session expirée… » et qu'un appel anonyme reçoit `403` : contrat à unifier plus tard |
| 2026-11-05 | 1, 2, 4 (login, refresh, logout) | tous | OK | OK | Cases inchangées, stockage modifié (C3) : les sessions sont dans `user_sessions` (empreinte SHA-256, famille, tenant), `refresh_tokens` n'est plus utilisée. Refresh : rotation dans la même famille ; réutilisation d'un token révoqué depuis plus de 10 s : toute la famille est révoquée, même `401`. Logout : révoque toutes les sessions de l'utilisateur. La matrice crée la session de l'ADMIN par `TestSessions` (`UserSessionTest`) |
| 2026-11-05 | 4 (`POST /auth/logout`) | tous | OK | OK | Case inchangée, comportement modifié (C4) : le logout ne révoque plus toutes les sessions de l'utilisateur, seulement la famille du cookie `refresh_token` (désormais envoyé sur `/api/v1/auth`), si elle lui appartient. Access token toujours exigé, anonyme toujours `403` (`ActiveSessionsTest`) |
| 2026-11-05 | 32, 33, 34 (nouveaux endpoints) | tous | - | OK (anonyme `403`) | Sessions actives (C4) : `GET /auth/sessions`, `DELETE /auth/sessions/{id}`, `DELETE /auth/sessions`, en `isAuthenticated()` (exception assumée, ADR-0002), limités au compte connecté. Famille inconnue, d'un autre utilisateur ou d'un autre tenant : `404` « Session introuvable ». Dans la matrice, la famille aléatoire donne `404`, compté comme accès accordé ; ces lignes passaient donc avant le code, les preuves sont dans `ActiveSessionsTest` |
| 2026-11-05 | tous les endpoints authentifiés | Anonyme | `403` | `401` | `authenticationEntryPoint` (`HttpStatusEntryPoint`) : un appel sans authentification valide reçoit `401` ; un utilisateur connecté sans la permission garde `403`, le refus CSRF aussi. Concerne aussi le token d'un compte désactivé ou en attente (`AccountStatusTest`) et les URL hors `/api/v1` (`SecurityConfigTest`). Prépare la phase D : sans access token en mémoire (rechargement de la page), le `401` déclenche le refresh |
| 2026-11-05 | tous les endpoints authentifiés | ADMIN, AGENT, DRIVER | - | - | Hors matrice : un access token valide dont l'email ne correspond plus à aucun compte (compte supprimé, email modifié) faisait remonter `UsernameNotFoundException` (`500`) ; il répond maintenant `401`, comme un token invalide (`JwtAuthFilterTest`) |
| 2026-11-06 | tous les endpoints `@Valid` | tous | - | - | Hors matrice, contrat HTTP modifié : le `400` de validation Bean Validation renvoie du JSON `{"errors":{"<champ JSON>":["message", ...]}}` (`application/json`) au lieu d'un texte brut `champ : message, ...`. Clés = noms JSON des champs (`@JsonProperty`, sinon nom Java), erreurs sans champ sous `_global`, messages triés. Messages en français quelle que soit la langue du navigateur (`spring.web.locale=fr`, résolveur fixe : ils sortaient en anglais). Les autres handlers (`401` login, `ResponseStatusException`, `429`) sont inchangés (`ValidationErrorTest`, `GlobalExceptionHandlerTest`) |
| 2026-11-06 | toutes les réponses | tous | - | - | Hors matrice, contrat HTTP : chaque réponse (200, 4xx, 401, 403, 429) porte l'en-tête `X-Request-Id` (UUID ou identifiant de nginx), repris du client seulement s'il respecte `[A-Za-z0-9-]{8,64}`. Chaque réponse `4xx`/`5xx` laisse une ligne `ERROR` (méthode, chemin sans query, statut) avec `requestId`, `tenantId` et `userId` dans le MDC (`RequestIdTest`, ADR-0004) |
| 2026-11-24 | aucun | tous | - | - | Aucune règle d'autorisation modifiée. Front seul (D2, étape 1) : la page d'inscription valide les champs localement, affiche les `400` par champ, le `429` en ligne et le succès sur la même page. Aucun changement d'API |
| 2026-11-24 | 30 (`POST /auth/verify-email`) | tous | - | OK | Cases inchangées, comportement modifié : l'API retire les blancs (`strip()` : espaces, tabulations, retours à la ligne) autour du jeton avant le SHA-256, donc un jeton valide copié avec des blancs active le compte (`200`). Un jeton de blancs seulement reste refusé en `400`. `@Size(max = 64)` du DTO s'applique au jeton brut, avant le `strip()` ; NBSP non géré ; réponses d'erreur inchangées (`EmailVerificationTest`) |
| 2026-11-24 | aucun | tous | - | - | Aucune règle d'autorisation modifiée. Front seul (D2, étape 3) : page publique `/resend-verification` sur `POST /auth/resend-verification` (ligne 31, déjà publique et déjà dans la matrice). `202` neutre, `400` sous le champ, `429` en ligne, statut `0` et `5xx` en toast global. Liens d'accès : login et état « expiré » de `/verify-email`. Aucun changement d'API |
| 2026-11-25 | aucun | tous | - | - | Aucune règle d'autorisation modifiée. Front seul (D2, étape 4) : le toast d'erreur affiche la référence `X-Request-Id` de la réponse (copiable), sauf pour le `429` et le statut `0`. Aucun changement d'API |
| 2026-11-26 | aucun | tous | - | - | Aucune règle d'autorisation modifiée. Front seul (D2, lot 1) : le toast global de l'intercepteur ne couvre plus les `4xx` de la liste des véhicules ; l'écran affiche lui-même un message propre à l'action (`GET /vehicles` : message en ligne en cas d'échec de chargement, toast propre au `403` ; `DELETE /vehicles/{id}` : `404` et `403` en toast). `0`, `5xx`, `401` et `429` restent à l'intercepteur. Aucun changement d'API |
| 2026-11-26 | 25 (`DELETE /vehicles/{id}`) | tous | - | OK | Cases d'autorisation inchangées (ADMIN OK, AGENT et DRIVER `403`, `401` sans jeton). Comportement modifié : `409` (nouveau) si le véhicule du tenant a une réservation non retournée et non annulée (`UPCOMING`, `AWAITING_HANDOVER`, `ON_HOLD`, `IN_PROGRESS`), corps texte brut « Ce véhicule a des réservations à venir ou en cours : annulez-les avant de le supprimer ». `RETURNED` et `CANCELLED` ne bloquent pas (`204`). Ordre `403`, `404`, `409`. Autre tenant : `404`, jamais `409`, et une réservation d'un autre tenant n'est jamais comptée. `TenantIsolationTest` ajusté (`409` chez A, `404` chez B) ; `VehicleDeletionTest` ajouté (12 tests). Aucun nouvel endpoint : `AuthorizationMatrixTest` inchangé |
| 2026-11-26 | aucun | tous | - | - | Aucune règle d'autorisation modifiée. Front seul (D2, lot 1, suite) : `DELETE /vehicles/{id}` répondant `409` (contexte backend, ligne 25), l'écran affiche en toast « Ce véhicule a des réservations à venir ou en cours : annulez-les avant de le supprimer. », sans rechargement de la liste ; l'intercepteur ne double pas le toast. Aucun changement d'API |
| 2026-11-26 | aucun | tous | - | - | Aucune règle d'autorisation modifiée. Front seul (D2, lot 2) : le toast global de l'intercepteur ne couvre plus le `403` des chargements des utilisateurs, des réservations et du tableau de bord (actions `load-users`, `load-reservations`, `load-dashboard`, seul le `403` déclaré). Utilisateurs et réservations : message en ligne sous les en-têtes ; tableau de bord : un message par zone (réservations, maintenance, conducteurs, agents pour ADMIN, statistiques pour non-ADMIN). Plus de faux « 0 résultats » ; `0`, `5xx`, `401` et `429` restent à l'intercepteur. Aucun changement d'API |
| 2026-11-26 | aucun | tous | - | - | Aucune règle d'autorisation modifiée. Front seul (D2, lot 3) : formulaires de création `POST /vehicles`, `POST /users`, `POST /reservations` (actions `create-vehicle`, `create-user`, `create-reservation`). `400` géré par l'écran (erreurs par champ en ligne, alerte de formulaire) ; `403` en toast d'action ; `create-reservation` : `404` et `409` en toast d'action ; `create-user` : `409` en ligne sous l'email ; `0` et `5xx` restent à l'intercepteur. Côté données envoyées : `mileageStart` min 1 (aligné sur `@Positive`), date de début du jour envoyée à l'instant présent (local) au lieu de minuit UTC. `console.*` retirés (le payload de réservation, avec données personnelles du conducteur, n'est plus journalisé). Dette notée : l'email de `POST /users` est unique dans toute la base (un ADMIN apprend l'existence d'une adresse dans un autre tenant), cible `(tenant_id, email)`. Aucun changement d'API |
| 2026-12-03 | aucun | tous | - | - | Aucune règle d'autorisation modifiée. Front seul (F8) : au démarrage, `restoreSession()` n'appelle plus `POST /auth/refresh` (ligne 2) quand `document.cookie` n'a pas de cookie nommé exactement `XSRF-TOKEN` (posé au login) : aucune session ne peut exister, la session locale est vidée sans requête, sans toast ni redirection. Évite le `403` CSRF que le serveur renvoyait avant d'examiner le refresh token et le toast « Accès refusé » au premier chargement de `/login`. Un cookie `XSRF-TOKEN` à valeur vide compte comme présent : le serveur tranche. Aucun changement d'API |
| 2026-12-03 | aucun | tous | - | - | Aucune règle d'autorisation modifiée. Front seul (D2-4) : pages de détail `GET /vehicles/{id}`, `GET /users/{id}`, `GET /reservations/{id}` (actions `load-vehicle`, `load-user`, `load-reservation`). `403` et `404` du chargement principal donnent la même page « Page introuvable » (`NotFoundComponent`, URL inchangée) et aucun toast, donc un id d'un autre tenant est indiscernable d'un id inexistant (invariant 1). `0`, `5xx` et `429` : toast global seul, contenu masqué. L'appel secondaire `GET /vehicles/{id}/reservations` part après le succès du véhicule. Un id mal formé répond encore `400` côté API (non traité par le front) ; `404` prévu par la tâche backend B5. Aucun changement d'API |
| 2026-12-03 | aucun | tous | - | - | Aucune règle d'autorisation modifiée. Front seul (D2-5) : actions des pages de détail (remise des clés, clôture, annulation de réservation ; modification, suppression et changement de statut de véhicule ; suppression d'utilisateur). Règle de sécurité décidée par Franck : un `403` ne révèle jamais sa cause ; `403` et `404` d'une action partagent un texte général unique (« Action impossible : élément introuvable ou accès refusé. »), sauf `delete-vehicle` et les créations (textes des lots 1 et 3), `409` de `delete-user` en texte propre. Les actions affichées dépendent de `status` (aucun badge). `POST /reservations` : le front n'envoie plus `conditionBefore`, `mileageStart` ni `agentId` (le serveur les remplit). Route `**` (URL inconnues) PROTÉGÉE par `AuthGuard` : sans session, redirection vers `/login`, sinon page 404 ; aucune URL inconnue n'est accessible sans session. Question ouverte Q-S7 : un `404` d'action redirige vers la liste, un `403` laisse la page. Aucun changement d'API |
| 2026-12-03 | aucun | tous | - | - | Aucune règle d'autorisation modifiée. Front seul (D2-6) : recherches des listes de sélection (`GET /vehicles`, `GET /users` conducteurs et agents ; actions `search-vehicles`, `search-drivers`, `search-agents`) : une erreur ne tue plus le flux, message en ligne « Recherche impossible. Réessayez. », seul le `403` déclaré (texte général), `0` et `5xx` au toast global, `401` sans toast. Notifications du header (`GET /notifications`, `PATCH /notifications/{id}/read` et lecture de toutes) : le rechargement de 2 minutes est arrêté à la destruction du header (plus de requêtes fantômes après un changement de page, un logout ou sur `/login`), message d'erreur à la place du faux « Aucune notification », `0` et `5xx` au toast global à chaque relance, `403` « Accès refusé » avec rechargement continu. Question ouverte Q-S8 : arrêter ou non le rechargement après un `403`. Aucun changement d'API |
| 2026-12-09 | 5 (`GET /auth/me`) | tous | OK | OK | Cases inchangées (`isAuthenticated()`, anonyme `401`), contrat modifié (B1) : la réponse gagne `permissions` (`string[]`, codes triés et dédoublonnés des rôles de l'utilisateur), chargées côté serveur à chaque appel et jamais dans le JWT (invariant 3). `role` inchangé, aucun filtre de scope, pas de migration. DRIVER : ses 7 codes exacts ; AGENT : aucune permission d'administration ; sans rôle : `[]` (`MePermissionsTest`, `AuthControllerTest`). Aucun nouvel endpoint : `AuthorizationMatrixTest` inchangé |
| 2026-12-09 | 17 (`PATCH /users/{id}`), 18 (`DELETE /users/{id}`) | ADMIN | OK | OK | Cases inchangées (la matrice teste d'autres cibles), comportement modifié (B9) : sur son propre id, `DELETE` et `PATCH` avec `active: false` répondent `409` « Vous ne pouvez pas désactiver votre propre compte » (avant : `204` et `200`). Règle dans `UserService` (`rejectSelfDeactivation`), après `404`, `403` de la politique et `403` d'attribution de rôle, avant toute modification. Un AGENT et un DRIVER sur eux-mêmes gardent le `403` de la politique ; un utilisateur d'un autre tenant reste `404`. Mise à jour du profil par l'ADMIN sans `active: false` inchangée. Aucun nouvel endpoint, pas de migration (`SelfDeactivationTest`) |
| 2026-12-09 | aucun | tous | - | - | Aucune règle d'autorisation modifiée. Front seul (F4, fin de D2) : un 403 ne révèle jamais sa cause, le corps de l'API n'est jamais affiché. Les 403 et 404 d'actions et le repli de l'intercepteur partagent un texte général ; un 403 de création (véhicule, utilisateur) affiche « Création impossible : accès refusé. » ; les 403 de chargement de liste et de recherche gardent « Vous n'avez pas accès à… » (aucun identifiant). Un 0 ou 5xx d'un rechargement silencieux n'est toasté qu'à la première panne. Accessibilité des modales et des listes de sélection. Textes listés dans `docs/lots/textes-des-toasts.md`, règles dans l'ADR-0005 (proposé). Aucun changement d'API |
| 2026-12-09 | 17 (`PATCH /users/{id}`), 18 (`DELETE /users/{id}`) | ADMIN | OK | OK | Cases inchangées, comportement modifié (B10) : désactiver un utilisateur (`DELETE`, ou `PATCH` avec `active: false`) ou lui retirer le rôle ADMIN quand il est le dernier administrateur actif du tenant répond `409` « Impossible : l'entreprise doit garder au moins un administrateur actif » (message constant). Administrateur = utilisateur actif du tenant ayant la permission `roles:manage`, jamais `User.Role` ; aucun filtre sur `permissions.scope`. Ordre des contrôles : `404` → `403` politique → `403` attribution de rôle → B9 → B10, avant toute modification. Les admins actifs du tenant sont lus avec un verrou `PESSIMISTIC_WRITE` (triés par id) seulement si l'opération peut retirer un admin, ce qui sérialise deux retraits simultanés. Un admin peut se rétrograder s'il en reste un autre actif. Aucun nouvel endpoint, pas de migration (`LastAdminTest`, `LastAdminServiceTest`) |
| 2026-12-09 | 17 (`PATCH /users/{id}`) | ADMIN | OK | OK | Cases inchangées, comportement modifié (B4) : un `email` déjà pris répond `409` « Cette adresse email est déjà utilisée » au lieu de `500`. Unicité globale, tous tenants (index global) : même corps quel que soit le tenant du propriétaire, compte désactivé inclus. Un email inchangé ou en autre casse n'est pas un conflit. Course : une violation de `users_email_key` ou `idx_users_email_lower` (seules ces deux contraintes) donne le même `409`. `email` vide, blanc, invalide ou avec espaces : `400` (`@Email @Size(min = 1)`) ; absent ou `null` accepté. Ordre des contrôles : `404` → `403` politique → `403` attribution → B9 → B10 → email, avant toute modification. Aucun nouvel endpoint, pas de migration (`UserEmailUpdateTest`, `UserEmailRaceTest`, ligne ajoutée à `TenantIsolationTest`) |

Remarque : aujourd'hui, `NotificationService` ne crée de notifications que pour les ADMIN et les AGENT. Un DRIVER obtient donc une liste vide tant qu'aucune notification ne lui est destinée.

Plus aucune case n'est marquée † : tous les endpoints protégés utilisent une permission, sauf `/auth/me`, `/auth/logout` et les sessions actives (`GET /auth/sessions`, `DELETE /auth/sessions/{id}`, `DELETE /auth/sessions`), en `isAuthenticated()` (exception assumée, ADR-0002).

À prévoir côté frontend (phase D3) : masquer « Ajouter un véhicule » et « Supprimer » pour l'AGENT, qui reçoit désormais `403`.

## Failles connues (contrôle sur l'objet, hors matrice)

La matrice ne mesure que l'accès à l'endpoint. Ces cas sont couverts par des tests dédiés.

| #   | Scénario | Avant correction | Après correction | Statut | Test |
| --- | -------- | ---------------- | ---------------- | ------ | ---- |
| F1  | AGENT modifie un compte ADMIN (`PATCH /users/{id}`) | `200` : la modification est appliquée (mot de passe, rôle...) | `403`, et l'ADMIN est inchangé en base | Corrigée | `UserControllerTest.testAgentUpdateUserById` |
| F2  | AGENT modifie un DRIVER avec `"role": "ADMIN"` | `200` : le DRIVER devient ADMIN (escalade de privilèges) | `403`, et le DRIVER reste DRIVER en base | Corrigée | `UserControllerTest.testAgentUpdateDriverWithAdminRole` |

Cause commune : `UserService.updateUserById` ne recevait pas l'utilisateur courant et ne contrôlait ni la cible ni le rôle demandé, contrairement à `addUser` et `deleteUserById`.

Correction : `UserAccessPolicy` centralise les deux contrôles sur l'objet et les applique à la lecture, la création, la modification, la suppression et la réactivation :

- `decide(actor, action, target)` : un AGENT n'agit que sur des comptes DRIVER (lecture de tous les comptes autorisée, comme avant) ;
- `decideRoleAssignment(actor, requestedRole)` : un AGENT n'attribue que le rôle DRIVER, et un rôle absent de la requête n'est pas une attribution.

`UserService` traduit la décision (`AccessDecision`, interface scellée) : `Denied` donne `403`, `NotFound` donne `404`. La matrice des 104 cas est restée identique après la correction.

### Changement de comportement à traiter

Depuis la correction, un AGENT ne peut plus modifier **son propre** compte (la cible n'est pas un DRIVER). Décision produit : un AGENT doit pouvoir modifier son nom et son mot de passe, mais pas son rôle, que seul un ADMIN peut changer. À implémenter dans `UserAccessPolicy` (cas où l'acteur est la cible), avec un test dédié, puis à exprimer par une permission `user:update:own` lors de A3.

## Écarts constatés

### Prédictions faites avant le test

- **Anonyme : `403` et non `401`.** `SecurityConfig` ne déclare aucun `authenticationEntryPoint`, ni `httpBasic`, ni `formLogin`. Dans ce cas, Spring Security utilise par défaut `Http403ForbiddenEntryPoint` : un appel sans token devrait recevoir `403` partout, y compris sur `/auth/logout` et `/auth/me` (ouverts par `permitAll` au niveau URL, puis refusés par `@PreAuthorize("isAuthenticated()")`). Confirmé par le test.
- **Corps invalide avant sécurité.** La validation `@Valid @RequestBody` s'exécute avant `@PreAuthorize`. Un DRIVER qui envoie un corps invalide sur un endpoint interdit reçoit `400` au lieu de `403`. Le test doit donc envoyer des corps valides pour les lignes 1, 2, 3, 11, 13, 15, 17, 22, 24 et 26.

### Divergence entre le code actuel et le catalogue de l'ADR-0002

Aujourd'hui, le DRIVER n'a accès qu'à `/auth/me` et `/auth/logout`. Le catalogue de permissions (V6) lui donne pourtant `vehicle:read`, `reservation:read:own`, `reservation:create:own`, `reservation:update:own`, `reservation:cancel:own`, `user:read:own` et `notification:read:own`.

Conséquence pour A3 : la bascule `hasRole` → `hasAuthority` doit d'abord reproduire **exactement** cette matrice (refactoring sans changement de comportement). L'ouverture des endpoints au DRIVER est un changement de comportement volontaire, à faire dans une étape séparée, en mettant à jour cette matrice et en documentant chaque case modifiée.

### Écarts mesurés

Première exécution de `AuthorizationMatrixTest` : 104 cas (26 endpoints × 4 acteurs).

| Constat | Explication | Suite donnée |
| --- | --- | --- |
| Anonyme refusé avec `403`, jamais `401` | Prédiction confirmée : aucun `authenticationEntryPoint` configuré, Spring Security utilise `Http403ForbiddenEntryPoint` | Colonne Anonyme passée à `403`. La sémantique HTTP voudrait `401` : traité le 2026-11-05, colonne passée à `401` |
| DRIVER sur `POST /reservations` : `400` au lieu de `403` | Corps de test invalide (`vehicleId` nul : `@MethodSource` est appelé avant `@BeforeEach`). La validation passe avant `@PreAuthorize` | Corps corrigé (UUID constant). Un `400` fait désormais échouer tout cas `OK` |
| AGENT sur `POST /users` : `403` alors que l'endpoint lui est ouvert | `403` levé par la règle métier de `UserService.addUser` (« un AGENT ne crée que des DRIVER »), indiscernable d'un refus de sécurité | Corps de test avec `role = DRIVER` |
| ADMIN et AGENT sur `PATCH /notifications/{id}/read` : erreur `500` | `NotificationService.markAsRead` levait une `RuntimeException` non traitée | Corrigé : `404`. La portée était déjà correcte (`findByIdAndUserId`) |
| `/auth/login` et `/auth/refresh` : `401` | Réponse métier (identifiants ou token inconnus), pas un refus de sécurité | Données valides créées dans `setUp()` à partir de constantes |
