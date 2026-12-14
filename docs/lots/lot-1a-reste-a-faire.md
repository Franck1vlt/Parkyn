# Lot 1a : reste à faire (partagé front / back)

Deux sessions Claude Code travaillent en parallèle : une sur le **backend** (`parkyn-api/`), une sur le **frontend** (`parkyn-web/`). Chaque session ne coche et ne modifie que ses propres lignes (Edit ciblé, jamais de réécriture du fichier). Commits séparés : la session backend n'indexe que du backend, la session frontend que du frontend. Ne jamais pousser. Toute décision de sécurité est validée par Franck avant d'agir.

Mise à jour : 2026-12-11 (backend du lot 1a clos : B1 à B11 faits, B7 étapes 2 et 6 hors lot)

Vocabulaire : « D2-4 », « D2-5 », « D2-6 » sont des sous-parties de la tâche D2 (gestion des erreurs front) du lot 1a. Le « lot 4 » de Parkyn (rôles personnalisés, invitations de conducteurs, Row-Level Security) est un autre lot, hors du lot 1a.

## Backend

- [x] B1 `GET /auth/me` expose les permissions de l'utilisateur (`permissions: string[]`), jamais dans le JWT (invariant 3). Fait le 2026-12-09 : codes triés et dédoublonnés via `PermissionService.permissionCodesOf`, `role` inchangé, pas de migration, aucun filtre de scope (PLATFORM traité plus tard par l'équipe Parkyn). Débloque F6
- [x] B1bis (suite de B1) Filtrer par tenant les rôles dans `UserRepository.findPermissionCodesByUserId` (défense en profondeur). Touche aux permissions : plan à valider par Franck avant d'agir. Fait le 2026-12-11 : un rôle ne donne ses permissions que s'il est système (`roles.tenant_id` NULL) ou du même tenant que l'utilisateur ; `findPermissionCodesByUserId` et `findActiveHoldersForUpdate` (comptage des admins, B10) corrigés, `RoleAssignmentService.grants` inchangé (déjà sûr), pas de migration. Contrainte uniquement dans les requêtes (garde à l'écriture ou clé étrangère composée sur `user_roles` : autre tâche)
- [x] B2 Timing d'un compte non actif : contrôler le statut après la vérification du mot de passe (post-checks de `DaoAuthenticationProvider`), pour que compte désactivé ou en attente répondent comme un mauvais mot de passe (même `401`, même durée approximative). Fait le 2026-12-09 : `DaoAuthenticationProvider` explicite dans `SecurityConfig`, `isEnabled` contrôlé après `matches` (même hachage Argon2id, même `401`), pas de re-hachage d'un compte non actif, pas de migration
- [x] B3 Mot de passe de 12 caractères minimum sur `POST /users` (comme l'inscription publique). Fait le 2026-12-09 : `UserRequest.password` en `@NotBlank @Size(min = 12, max = 128)`, message par défaut comme `RegisterRequest` ; le `400` passe avant `403` / `404` et ne révèle rien sur la cible ; le mot de passe n'apparaît jamais dans l'erreur ; pas de migration
- [x] B4 `updateUserById` : email déjà pris (`existsByEmailInAnyTenant`) → `409` au lieu de `500`. Fait le 2026-12-09 : message « Cette adresse email est déjà utilisée », unicité globale (tous tenants, compte désactivé inclus), même `409` pour une course sur `users_email_key` ou `idx_users_email_lower` ; `UserUpdateRequest.email` en `@Email @Size(min = 1)` (vide, blanc, invalide : `400`) ; contrôle après B9 et B10, avant toute modification ; pas de migration ; règle (b) par tenant plus tard en expand-and-contract
- [x] B5 Décidé par Franck (P2, option 2) : un id mal formé (non UUID) sur les endpoints à `{id}` répond `404` avec le même corps que pour un id inexistant. Fait le 2026-12-09 : 15 endpoints (1 session, 1 notification, 5 réservations, 4 utilisateurs, 4 véhicules) ; même statut, même `text/plain` et même corps qu'un UUID inconnu ; query params mal formés toujours en `400` (corps vide) ; `401` sans token ; id mal formé : `404` avant `403` (accepté) ; id blanc : `400`. Messages d'id inconnu unifiés par ressource (`exception/NotFoundMessages`) : `PATCH` / `DELETE /users/{id}` et `PATCH /users/{id}/reactivate` passent de « User not found » / « Inactive user not found » à « Utilisateur introuvable » (corps visible modifié). Handlers `MethodArgumentTypeMismatchException` (seulement `@PathVariable`) et `MissingPathVariableException` dans `GlobalExceptionHandler`. Pas de migration
- [x] B6 Fermé : Franck a choisi la correction côté front (F8, option a). Aucun changement backend, `CsrfTest` inchangé
- [x] B7 FAIT pour le lot 1a le 2026-12-11 ; les étapes 2 et 6 sont HORS lot 1a (décision de Franck, voir « Hors lot 1a ») (étapes 1, 3, 4, 5 : V19 `refresh_tokens` supprimée, V20 `DEFAULT` retirés, V21 `users_email_key` supprimée, V22 `RESERVED` retiré ; suite complète 758 tests, 0 échec). RESTE : étape 2 (`users.is_active`, encore en base et mappé : `User`, `UserResponse`, une vingtaine de tests SQL) et étape 6 (colonnes `reservations.condition_before` / `mileage_start` / `agent_id`, DTO de réservation, `DashboardService`, 5 méthodes de `ReservationRepository` filtrant sur `agent_id` : décision produit préalable sur le remplaçant d'`agent_id` dans le tableau de bord). À vérifier : `user_sessions.last_used_at` « à supprimer au Contract » (oubli ou volontaire ?). Déploiement : V19 irréversible, anciens cookies détruits (reconnexion), sauvegarde de la base avant ; V21 suppose `idx_users_email_lower` présent. Texte d'origine : B7 EN DERNIER, après accord explicite de Franck : Contract Flyway (supprimer `users.is_active`, `refresh_tokens`, `DEFAULT` temporaires de `users.status` et `tenant_id`, ancien `UNIQUE` sensible à la casse sur `users.email`, valeur `RESERVED`, DTO de réservation `conditionBefore` / `mileageStart` / `agentId`). Une migration par étape. À faire seulement après F2 (le front ne les envoie plus)
- [x] B8 E2 : séparer tests unitaires et d'intégration et job backend de la CI. Fait le 2026-12-09 : option B de Franck, profils Maven plutôt que Failsafe ; `@Tag("integration")` sur `@IntegrationTest`, `@RepositoryTest` et `ErrorPageSecurityTest` ; profils `unit` (`excludedGroups`) et `integration` (`groups`) dans `pom.xml`, sans profil tout tourne comme avant ; `-Punit` 13 tests sans Docker, `-Pintegration` 717 tests, total 730 ; `cicd.yml` : bloc `concurrency` et jobs `backend-unit` / `backend-integration` (jobs `backend` et `frontend` inchangés) ; pas de code de production, pas de migration, pas de dépendance
- [x] B9 Un utilisateur ne peut pas se désactiver lui-même (`DELETE /users/{id}` et `PATCH` avec `active: false` sur son propre id) : refus en `409`. Fait le 2026-12-09 : message constant « Vous ne pouvez pas désactiver votre propre compte » (`UserService.rejectSelfDeactivation`), contrôle avant toute modification, après les contrôles 404 et 403 (B10 viendra à la suite)
- [x] B10 Le dernier administrateur actif d'un tenant ne peut ni être désactivé ni perdre son rôle ADMIN : refus en `409`, même corps pour tous les refus. Décision par permissions et `user_roles`, jamais par l'enum `User.Role` (invariant 2). Fait le 2026-12-09 : message constant « Impossible : l'entreprise doit garder au moins un administrateur actif » ; administrateur = utilisateur actif du tenant avec `roles:manage` ; requête JPQL filtrée par tenant avec verrou `PESSIMISTIC_WRITE` (admins actifs triés par id, comptage en Java), pris seulement si l'opération peut retirer un admin ; ordre `404` → `403` politique → `403` attribution → B9 → B10 ; auto-rétrogradation permise s'il reste un autre admin actif ; pas de migration
- [x] B11 Décidé par Franck (révisé le 2026-12-09) : mot de passe de 12 caractères minimum et 128 maximum partout, sur les TROIS entrées : inscription publique (déjà 12 à 128, inchangée), `POST /users` et `UserUpdateRequest.password` (quand le champ est présent) ; règle uniforme, mêmes messages. La limite de 20 caractères envisagée plus tôt est ABANDONNÉE. Mettre à jour les tests concernés. Fait le 2026-12-09 : `UserUpdateRequest.password` en `@Size(min = 12, max = 128)` + `@Pattern(regexp = ".*\S.*")` (message « Le mot de passe ne peut pas être composé uniquement d'espaces ») ; `null` ou absent accepté (hash inchangé), 12 espaces refusés, `""` refusé par `@Size` ; plafond de 20 abandonné ; le `400` passe avant `403` / `404` ; pas de migration

## Frontend

- [x] F1 D2-4 : pages de détail en échec, page 404 dédiée (composant `NotFoundComponent` affiché en place par la page, URL inchangée, retour page précédente ou `/`). Décisions : 403 et 404 → page 404 sans toast ; 0, 5xx et 429 → toast global seul ; un seul état à 3 valeurs par page ; appels morts `loadVehicles()` et `loadUsers()` supprimés s'ils sont inutilisés ; seuls les `console.error` du chargement sont retirés ; pas de traitement du 400 côté front : le backend répond `404` pour un id mal formé (B5)
- [x] F2 D2-5 (fait le 2026-12-03) : actions et modales des pages de détail, écran de remise des clés (kilométrage), le front cesse d'envoyer `conditionBefore`, `mileageStart` et `agentId`, `RESERVED` n'est plus envoyé comme statut, route `**` (URL inconnues, avec `NotFoundComponent`), correctifs ; points relevés en D2-4 : après une suppression réussie `details-vehicle` ne fait plus rien (`details-user` redirige vers `/users`), les actions de `details-vehicle` s'affichent pendant le chargement initial (état `ok` par défaut)
- [x] F3 D2-6 (fait le 2026-12-03) : listes de sélection et notifications du header
- [x] F4 Fin de D2 (fait le 2026-12-09) : intercepteur + header silencieux après panne (Q-P9), textes généraux des refus (Q1, Q3, Q4), accessibilité des modales (`ModalDialogDirective`) et des listes de sélection, tableau des textes `docs/lots/textes-des-toasts.md` à relire par Franck, brouillon `docs/adr/0005-gestion-des-erreurs-cote-front.md` (proposé). Pas de branche 422 dans l'intercepteur : le 422 n'a un texte que pour `update-vehicle-status`, les autres tombent sur « Une erreur est survenue ». Accessibilité des toasts : rôles `alert` / `status` déjà posés en D1, pas de changement. `X-Request-Id` côté front : fait, les toasts d'écran n'affichent pas de référence (seul l'intercepteur global l'ajoute, hors 0 et 429). À confirmer par Franck (Q7). Nouveau texte « Aucun résultat. » (listes de sélection) à valider
- [x] F5 E2 : documentation et job front de la CI
- [x] F6 D3 guards par permission (utilisateur authentifié mais non autorisé : page 404 ; session expirée ou révoquée : `/login`). Dépend de B1
- [x] F7 D4 page « Mes sessions » (dépend de F6 pour le routage) : une carte par appareil (système et navigateur en clair, ex. « Windows · Chrome », « iOS · iPhone · Safari », « Android · Samsung Internet »), « Connecté le », badge « Cet appareil » ; pas d'adresse IP sur la page en production (visible seulement en développement, hors production) ; révocation appareil par appareil ou de tous les autres appareils, avec confirmation ; pas de bouton sur l'appareil courant (logout du menu) ; échec de chargement en ligne, toast si la révocation échoue
- [x] F8 403 « Accès refusé » au premier chargement de `/login` : décision de Franck (option a) : `restoreSession()` n'appelle pas `POST /auth/refresh` quand le cookie `XSRF-TOKEN` est absent (aucune session ne peut exister)
- [x] F9 Alignement front sur le Contract (fait le 2026-12-11, front seul, aucun changement d'API). T1 : mot de passe de `new-user` de 12 à 128 caractères, espaces seuls refusés (« Le mot de passe ne peut pas être composé uniquement d'espaces. »). T2 : `RESERVED` retiré du front (filtre et libellés des véhicules) ; les badges sont conservés et un statut inconnu s'affiche « Statut inconnu ». T3 : `hasRole` / `getRole` supprimés d'`AuthService` ; liste des utilisateurs complète seulement avec `user:roles:assign`, sinon `getDrivers` ; `new-user` : rôle prérempli `DRIVER` sans `user:roles:assign` ; profil : 6 cartes selon les permissions réelles (`vehicle:update`, `reservation:create:all`, `user:create`, `user:update`, `user:status:update`, `roles:manage`), l'AGENT en voit désormais 5. T4 : modale « Modifier » de `details-user` réparée (champs mot de passe retirés, `PATCH` des seuls champs modifiés, `400` en ligne ou en alerte, `403` / `404` en toast `WRITE_DENIED` avec redirection vers `/users` après un `404`, `409` « Cette modification est impossible dans l'état actuel de l'utilisateur. », accessibilité de dialogue, libellé « Rôle », rôle toujours en texte libre, prénom et nom requis, code mort du mot de passe retiré). Le tableau de bord n'est PAS modifié (voir « Hors lot 1a »). Suite front : 61 fichiers, 1409 tests verts, `prettier --check src` OK, `ng build` OK (avertissement de budget 547 kB pour 500 kB, déjà noté). Relecture : validé
- [x] F10 Notifications uniques et recherche après panne (fait le 2026-12-14, front seul, aucun changement d'API ; issu des tests manuels D2-6, voir « Retours des tests manuels (2026-12-14) »). (1) `GET /notifications` part une seule fois au démarrage puis toutes les 2 minutes pour toute l'application : l'état (liste, `loadFailed`, `unreadCount`) et UN SEUL minuteur vivent dans `NotificationService` (racine) ; le header n'est qu'un affichage (`start()` idempotent, `load()` à l'ouverture du menu) ; `reset()` (fin de session) arrête le minuteur et vide l'état ; un compteur de requêtes ignore les réponses périmées (arrivée après `reset()` ou après une réponse plus récente : pas de fuite entre utilisateurs). Règles inchangées : toast à la première panne seulement, arrêt des chargements périodiques après un `403` jusqu'à la réouverture du menu ou `reset()`. (2) `vehicle-select`, `driver-select`, `agent-select` : après un échec de recherche, retaper la même saisie relance la requête (`distinctUntilChanged` remplacé par un filtre sur `lastQuery`, remis à `null` dans `onSearchError`). Le planner n'a pas pu reproduire le blocage à la main : il est attribué à ce mécanisme, À CONFIRMER par Franck en test manuel. Suite front : 62 fichiers, 1429 tests verts (timeouts isolés dus à la charge de la machine, les specs passent seuls), `prettier --check src` OK, `ng build` OK (avertissement de budget connu). Tests des sélecteurs sur les statuts 0 et 500 seulement (le `429` n'est pas géré par les specs voisins). Relecture : validé (1re passe « à reprendre » pour la réponse tardive après `reset()`, corrigée avec 3 tests)

## Décisions de Franck (D2-5, 2026-12-03)

- Route `**` (URL inconnues) : protégée par `AuthGuard` (sans session : `/login`)
- Toasts d'action : un 403 ne révèle jamais sa cause (plusieurs causes) ; 403 et 404 partagent UN texte général « Action impossible : élément introuvable ou accès refusé. » pour les actions de réservation (D2-5) ; à harmoniser pour les actions déjà faites (suppression de véhicule, créations) lors du tour des toasts (F4)
- Modale « Modifier » d'un utilisateur : laissée telle quelle pour l'instant (aucune réparation)
- Annulation d'une réservation : ajoutée à D2-5
- Remise des clés : champ kilométrage libre ; `status` des réservations utilisé seulement pour choisir les actions (pas de badge)
- Protéger côté backend (voir B9 à B11) pour que ces cas n'arrivent pas

## Décisions de Franck (F4, 2026-12-09)

- Q1 : un 403 de création de véhicule ou d'utilisateur (sans identifiant) utilise une seconde constante « Création impossible : accès refusé. » ; create-reservation garde le texte général des actions (WRITE_DENIED)
- Q3 : les 403 de chargement de liste et de recherche gardent « Vous n'avez pas accès à… » (une seule cause possible, aucun identifiant)
- Q4 : le repli de l'intercepteur pour un 403 ou un 404 non géré par un écran affiche UN texte commun (le texte général des actions)
- Q-S7 : option 1 (redirection après un 404 seulement) ; Q-S8 : option b (rechargement des notifications arrêté après un 403) ; Q-P9 : toast du header seulement à la première panne

## Constat F4 (2026-12-09)

- Modale « Modifier » d'un utilisateur : elle lève « Cannot find control with name: 'password' » à l'ouverture (champs absents du formulaire). Laissée telle quelle (décision D2-5) : elle n'a donc ni attributs de dialogue ni test d'accessibilité. À réparer avec Q-S4. Réparée le 2026-12-11 (F9, T4) : champs mot de passe retirés, attributs de dialogue et tests d'accessibilité ajoutés

- Q7 (à confirmer par Franck) : X-Request-Id côté front conclu « fait » ; les toasts d'écran (textes d'action) n'affichent pas de référence, seul le toast de l'intercepteur global en affiche une

## Décisions de Franck (F6, 2026-12-09)

- Mapping route → permission validé : `/users*` `user:read:all` (`/users/new` `user:create`), `/vehicles*` `vehicle:read` (`/vehicles/new` `vehicle:create`), `/reservations*` une parmi `reservation:read:all|own` (`/reservations/new` une parmi `reservation:create:all|own`) ; plusieurs permissions = « une parmi »
- Q2 : `/` reste derrière `AuthGuard` seul (le dashboard gère son 403) ; `/profile` : `AuthGuard` seul
- Refus par `canMatch` (retombée sur `**` = page 404, URL inchangée) ; profil non chargé ou route sans permission déclarée = refus
- UI niveau 1 seulement : liens du header et boutons « Ajouter / Nouveau »
- Q8 : les usages restants de `hasRole` / `getRole` (`users`, `new-user`, `dashboard`, liste « permissions » du profil) et `User.Role` seront supprimés lors de l'étape Contract, avant la fin du lot 1a (à planifier avec B7). Fait le 2026-12-11 (F9) sauf le tableau de bord : `hasRole` / `getRole` sont supprimés, `users`, `new-user` et le profil lisent des permissions ; `DashboardComponent.isAdmin` lit encore `currentUser.role` (une variante par `dashboard:read:all` casse l'AGENT, 3 tests le démontrent), reporté « Hors lot 1a » ; `Role` reste en affichage tant que le backend l'expose

## Rappels backend (décision de Franck sur Q-S5)

- Rappel B4 (fait le 2026-12-09) : email déjà pris sur `updateUserById` → `409`. Plaque en doublon : toujours hors besoin pour l'instant (décision antérieure de Franck)
- Rappel B5 (fait le 2026-12-09) : un futur contrôleur avec une variable `{id}` doit être ajouté à la table `NOT_FOUND_MESSAGE_BY_CONTROLLER` de `GlobalExceptionHandler`, sinon un id mal formé y répond `400`
- Rappel B5 (information pour la session front, rien modifié côté front) : les textes « User not found » et « Vehicle not found » des mocks de `http-error-messages.spec.ts` ne sont plus ceux de l'API

## Questions en attente de Franck (D2-5)

Sécurité (rien n'est décidé sans lui ; les tâches concernées sont sautées ; [x] = répondu, voir « Décisions ») :
- [x] Q-S1 Route `**` (URL inconnues) : protégée par `AuthGuard` (reco : oui, l'en-tête fait des appels authentifiés) ou page sans en-tête accessible sans session ? Bloque le cycle « route `**` »
- [x] Q-S3 Toasts d'action : textes distincts « pas le droit » (403) et « n'existe plus » (404), comme pour la suppression de véhicule du lot 1 ? Appliqué par défaut (même précédent), à confirmer
- [x] Q-S4 Modale « Modifier » d'un utilisateur : les champs `password` / `confirmPassword` du template n'existent pas dans le formulaire (modale probablement cassée) et le rôle est un champ texte libre. Retirer les deux champs mot de passe et passer le rôle en sélecteur ? (touche aux rôles : invariant 2). Bloque la réparation de cette modale
- [x] Q-S5 Points backend repérés (à décider, hors D2) : email modifiable sans contrôle d'unicité (500 probable, voir B4), un admin peut se désactiver lui-même et rien ne protège le dernier admin, `UserUpdateRequest.password` sans validation, plaque en doublon (500)

- [x] Q-S6 Mot de passe : la limite haute de 20 caractères s'applique-t-elle aussi à l'inscription publique (aujourd'hui 12 à 128) et à `POST /users` ? Un plafond bas refuse les phrases de passe ; les comptes existants dont le mot de passe dépasse 20 caractères ne seraient pas touchés à la connexion → décidé : oui, uniformiser (voir B11)

- [x] Q-S7 Après un 404 d'une action (véhicule, utilisateur), le front redirige vers la liste ; après un 403 il laisse la page. Cet écart permet de distinguer les deux cas (le texte du toast est le même). Redirection aussi sur 403, ou on assume l'écart ? (appliqué par défaut : écart assumé, à trancher) → décidé : option 1, on garde (redirection après 404 seulement)

- [x] Q-S8 Notifications du header : après un 403 sur `GET /notifications`, arrêter le rechargement toutes les 2 minutes pour la session (toast « Accès refusé » une seule fois, rouvrir le menu retente), ou continuer à relancer ? Pas fait tant que non tranché (reco : arrêter) → décidé : option b, arrêter le rechargement après un 403 jusqu'à la réouverture du menu ou au rechargement de la page (F4, cycle header)

Produit :
- [x] Q-P9 Header en panne (API coupée) : toast global à chaque relance (règle validée, appliquée par défaut, un toast fusionné « ×N » toutes les 2 minutes) ou toast seulement à la première panne puis silence jusqu'au retour de l'API (demande un nouveau mécanisme dans l'intercepteur) ? (reco du planner : seulement la première panne) → décidé : seulement à la première panne (F4)
- [x] Q-P3 Bouton « Annuler » une réservation (le 409 de remise y renvoie) : l'ajouter dans D2-5 ? (reco : oui). Pas fait tant que non tranché
- [x] Q-P1 Remise des clés : champ kilométrage libre, message en ligne si inférieur au kilométrage du véhicule (appliqué par défaut)
- [x] Q-P8 Libellés des 6 statuts de réservation : le champ `status` n'est utilisé que pour choisir les actions affichées, aucun badge de statut n'est ajouté (l'affichage du statut reste hors lot 1a)

## Retours des tests manuels (2026-12-14)

FRONT, à faire :
- [x] Bouton de connexion : verrou anti double clic (retour du test manuel F7 : plusieurs clics créaient plusieurs sessions). Fait le 2026-12-14, front seul, aucun changement d'API. Décisions de Franck : verrou (`isSubmitting`) sur toute la chaîne `POST /auth/login` puis `GET /auth/me`, libéré dans tous les cas (succès ou échec) ; bouton `[disabled]`, `aria-busy="true"` seulement pendant l'envoi, libellé « Connexion… ». Option B : login réussi puis `/me` en échec (0 ou 5xx) : `AuthService.logout(true)` révoque la session serveur et vide la session locale, un seul toast (celui de `/me`) grâce à `QUIET_ERRORS` sur le `POST /auth/logout` ; le logout manuel du header est inchangé (`logout()`, non silencieux). Limite assumée : le front ne protège pas contre deux onglets ou un script, la vraie protection est le plafond de 10 sessions du backend. Tests : 141 verts (login, `auth.service`, header), `prettier --check` OK, specs figés inchangés. Relecture : validé
- [x] Tri des sessions : appareil courant en premier, sans doublon, puis du plus récent au plus ancien. Fait le 2026-12-14, front seul, aucun changement d'API. `sortedSessions` (`computed`) : la session `current` en tête (toutes gardées s'il y en a plusieurs, aucune masquée), puis les autres de la plus récente à la plus ancienne selon `signed_in_at` (instants comparés, tri stable), tableau reçu non muté, tri refait à chaque rechargement ; les révocations restent portées par l'objet de session, pas par l'index. Choix assumé : tri sur `signed_in_at` (libellé « Connecté le »), pas sur `last_active_at`. Tests : 48 verts (specs des sessions), `prettier --check` OK, spec figé inchangé. Relecture : validé
- [ ] Page 404 : design, et lien de retour contextuel (« Retour aux véhicules ») pour une page de détail
- [ ] Nom de l'organisation dans le profil (dépend du backend : nom du tenant dans `GET /auth/me`)
- [x] F8 : décidé option a. Le `401` du refresh au F5 est voulu (`XSRF-TOKEN` est recréé par Spring après le logout), rien à changer

BACKEND (confié à la session backend par Franck) :
- [ ] Plafond de 10 sessions par utilisateur, avec révocation de la plus ancienne
- [ ] Pas de réutilisation de session par appareil
- [ ] Jeu de données de dev (profil `dev`) : mot de passe dans `DEV_SEED_PASSWORD`, que Franck met dans `.env` ; exemple dans `.env.example`
- [x] Nom du tenant dans `GET /auth/me`. Fait le 2026-12-14 : champ `tenant_name` (`null` si le tenant est introuvable), lu à chaque appel sans cache, requête sur le nom seul (`TenantRepository`), pas de migration. Débloque le front « Nom de l'organisation dans le profil »
- [ ] Test « une session révoquée garde son access token jusqu'à 15 min »
- [ ] Timeout nginx réduit
- [ ] Vérifier le logout : la session disparaît de la liste
- [ ] IP de session

CLOS :
- [x] « Accès après 15 min » : expliqué par `JWT_EXPIRATION_MS=3600000` dans le `.env` local de Franck (pas un bug)
- [x] Flèche droite dans la modale : rien à changer

IDÉE :
- [ ] Agent `qa-tester` : trouve et documente les bugs et les failles, ne corrige pas ; lié au profil `dev` et à son jeu de données

## Hors lot 1a (noté)

- Front (F10) : `NotificationService.start()` ne vérifie pas la session ; le header n'est monté que derrière `AuthGuard`, donc sans effet aujourd'hui
- Front (F10) : une réponse plus récente en erreur laisse l'ancienne liste affichée avec `loadFailed = true`
- Front (verrou du login, 2026-12-14, mineur de la relecture) : après un `/me` en échec, la session locale n'est effacée qu'à la réponse du `POST /auth/logout` ; si l'utilisateur relance un login qui aboutit avant cette réponse, le `finalize` du logout efface la nouvelle session. Fenêtre très étroite (exige une panne de `/me`), pas de test, non traité
- Budget du bundle initial dépassé : `npm run build` avertit (536,55 kB pour 500 kB, 547 kB après F9), le build passe ; à traiter (découpage ou budget) hors lot 1a
- Front (F9) : `DashboardComponent.isAdmin` lit encore `currentUser.role` ; une variante par `dashboard:read:all` casse l'AGENT (3 tests, démontré). À traiter plus tard : permission dédiée ou indicateur côté backend
- Front (F9) : `UsersService.getDrivers` reste utilisé pour les profils sans `user:roles:assign` (liste des conducteurs seulement, sans pagination ni filtre)
- Front (F9) : le rôle de la modale « Modifier » de `details-user` reste un champ texte libre ; un sélecteur est à décider (touche aux rôles : invariant 2)
- Front (F9) : le mot de passe n'est pas modifiable depuis la modale « Modifier » (champs retirés) ; le backend l'accepte (B11), changement de mot de passe d'un tiers à décider avec le profil (`POST /me/password`)
- Front (F9) : `Role` est conservé en affichage (libellés et couleurs) tant que le backend l'expose dans `UserResponse` et `/auth/me` ; retrait avec B7 étape 2, hors lot 1a

- B7 étape 2 (hors lot 1a, décision de Franck 2026-12-11) : retirer `users.is_active` (encore en base et mappé dans `User` et `UserResponse`, une vingtaine de tests SQL l'utilisent ; dériver `isActive()` de `status`)
- B7 étape 6 (hors lot 1a, décision de Franck 2026-12-11) : retirer `reservations.condition_before` / `mileage_start` / `agent_id`, les DTO de réservation, `DashboardService` et 5 méthodes de `ReservationRepository` ; décision produit préalable : que remplace `agent_id` dans le tableau de bord ?
- `user_sessions.last_used_at` : report volontaire (Franck, 2026-12-11), à supprimer plus tard au Contract
- Messages d'id du corps de requête non unifiés (relevé en B5, hors périmètre) : « Véhicule introuvable » dans `ReservationService`, « Driver not found » dans `DriverAssignmentService`
- Affichage du `status` des réservations (une annulée apparaît « en cours »)
- Recherche de véhicules à réserver par plage `from` / `to` en UTC ; avertissement quand un véhicule passe en maintenance
- Profil : `PATCH /me` et `POST /me/password` avec révocation des autres sessions
- Email unique par entreprise (`(tenant_id, email)`, login par entreprise, compatible SSO) ; plaque unique par tenant
- Vérification d'un `sid` à chaque requête (révocation immédiate de l'access token) : l'access token de 15 minutes est accepté pour l'instant, un appareil révoqué garde son access token jusqu'à 15 minutes
- L'API renvoie l'IP de chaque session (`GET /auth/sessions`) ; le front ne l'affiche qu'en développement
- Page « Mes sessions » (F7) : l'IP masquée en production n'est que de l'affichage, l'API l'envoie toujours (à ne plus envoyer en production, côté backend)
- Page « Mes sessions » (F7) : un iPad récent s'affiche « macOS » (heuristique du user agent)
- Page « Mes sessions » (F7) : après la révocation d'une carte, le focus tombe sur `body` (le bouton qui ouvrait la modale disparaît)
- Page « Mes sessions » (F7) : si le rechargement échoue après une révocation réussie, la liste est vidée
- Page « Mes sessions » (F7) : sur un statut 0 au chargement, l'encart en ligne et le toast global s'affichent tous les deux (doublon)
- Page « Mes sessions » (tri, 2026-12-14, mineur de la relecture) : un `signed_in_at` invalide donnerait `NaN` et un ordre non garanti ; l'API renvoie toujours de l'ISO valide, non traité
- PLATFORM (B10) : la définition d'administrateur (`roles:manage`) ne filtre pas sur `permissions.scope` ; à revoir quand l'équipe Parkyn ajoutera le scope PLATFORM
- La même course d'unicité d'email (vue en B10 pour le dernier administrateur) existe sur `POST /users` : deux créations simultanées avec le même email ; non traitée
- Défaut existant repéré en B10 : `UserAccessPolicy` peut lever une `NullPointerException` si l'acteur n'a qu'un rôle de tenant (`User.getRole()` renvoie `null`) ; non traité
- Mineur (relecture B10) : dans `rejectLastAdminRemoval`, la lecture des permissions de la cible avant le verrou n'est pas protégée contre une course (fenêtre étroite, pire cas : refus inutile) ; correction possible : verrouiller sans pré-lecture
- Révocation des sessions : quand un utilisateur change le mot de passe d'un autre via `PATCH /users/{id}`, les sessions de la cible ne sont pas révoquées (B11) ; à traiter plus tard
- Front (B3, B11) : un formulaire de création ou de modification d'utilisateur doit respecter 12 à 128 caractères pour le mot de passe ; 12 espaces sont refusés avec le message « Le mot de passe ne peut pas être composé uniquement d'espaces » (information pour la session front, rien modifié côté front)
