# Lot 1a : reste à faire (partagé front / back)

Deux sessions Claude Code travaillent en parallèle : une sur le **backend** (`parkyn-api/`), une sur le **frontend** (`parkyn-web/`). Chaque session ne coche et ne modifie que ses propres lignes (Edit ciblé, jamais de réécriture du fichier). Commits séparés : la session backend n'indexe que du backend, la session frontend que du frontend. Ne jamais pousser. Toute décision de sécurité est validée par Franck avant d'agir.

Mise à jour : 2026-12-03

Vocabulaire : « D2-4 », « D2-5 », « D2-6 » sont des sous-parties de la tâche D2 (gestion des erreurs front) du lot 1a. Le « lot 4 » de Parkyn (rôles personnalisés, invitations de conducteurs, Row-Level Security) est un autre lot, hors du lot 1a.

## Backend

- [ ] B1 `GET /auth/me` expose les permissions de l'utilisateur (`permissions: string[]`), jamais dans le JWT (invariant 3). Tests : avec et sans permission, autre tenant ; ligne dans `AuthorizationMatrixTest` et la matrice. Débloque F6
- [ ] B2 Timing d'un compte non actif : contrôler le statut après la vérification du mot de passe (post-checks de `DaoAuthenticationProvider`), pour que compte désactivé ou en attente répondent comme un mauvais mot de passe (même `401`, même durée approximative)
- [ ] B3 Mot de passe de 12 caractères minimum sur `POST /users` (comme l'inscription publique)
- [ ] B4 `updateUserById` : email déjà pris (`existsByEmailInAnyTenant`) → `409` au lieu de `500`
- [ ] B5 Décidé par Franck (P2, option 2) : un id mal formé (non UUID) sur les endpoints à `{id}` (véhicules, utilisateurs, réservations, notifications, sessions…) répond `404` avec le même corps que pour un id inexistant (aujourd'hui Spring répond `400` par défaut : pas de handler `MethodArgumentTypeMismatchException` dans `GlobalExceptionHandler`). Tests : un id non UUID donne `404` identique à un id inconnu ; ligne dans `AuthorizationMatrixTest` si utile
- [x] B6 Fermé : Franck a choisi la correction côté front (F8, option a). Aucun changement backend, `CsrfTest` inchangé
- [ ] B7 EN DERNIER, après accord explicite de Franck : Contract Flyway (supprimer `users.is_active`, `refresh_tokens`, `DEFAULT` temporaires de `users.status` et `tenant_id`, ancien `UNIQUE` sensible à la casse sur `users.email`, valeur `RESERVED`, DTO de réservation `conditionBefore` / `mileageStart` / `agentId`). Une migration par étape. À faire seulement après F2 (le front ne les envoie plus)
- [ ] B8 E2 : séparer tests unitaires et d'intégration (Surefire / Failsafe) et job backend de la CI

## Frontend

- [x] F1 D2-4 : pages de détail en échec, page 404 dédiée (composant `NotFoundComponent` affiché en place par la page, URL inchangée, retour page précédente ou `/`). Décisions : 403 et 404 → page 404 sans toast ; 0, 5xx et 429 → toast global seul ; un seul état à 3 valeurs par page ; appels morts `loadVehicles()` et `loadUsers()` supprimés s'ils sont inutilisés ; seuls les `console.error` du chargement sont retirés ; pas de traitement du 400 côté front : le backend répond `404` pour un id mal formé (B5)
- [ ] F2 D2-5 : actions et modales des pages de détail, écran de remise des clés (kilométrage), le front cesse d'envoyer `conditionBefore`, `mileageStart` et `agentId`, `RESERVED` n'est plus envoyé comme statut, route `**` (URL inconnues, avec `NotFoundComponent`), correctifs ; points relevés en D2-4 : après une suppression réussie `details-vehicle` ne fait plus rien (`details-user` redirige vers `/users`), les actions de `details-vehicle` s'affichent pendant le chargement initial (état `ok` par défaut)
- [ ] F3 D2-6 : listes de sélection et notifications du header
- [ ] F4 Fin de D2 : branche 422 de l'intercepteur, tableau des textes de toasts à relire par Franck, accessibilité des toasts, brouillon d'ADR « action = toast, champ = en ligne, ressource absente = page 404 », diagnostic `X-Request-Id` côté front
- [ ] F5 E2 : documentation et job front de la CI
- [ ] F6 D3 guards par permission (utilisateur authentifié mais non autorisé : page 404 ; session expirée ou révoquée : `/login`). Dépend de B1
- [ ] F7 D4 page « Mes sessions » (dépend de F6 pour le routage) : une carte par appareil (système et navigateur en clair, ex. « Windows · Chrome », « iOS · iPhone · Safari », « Android · Samsung Internet »), « Connecté le », badge « Cet appareil » ; pas d'adresse IP sur la page en production (visible seulement en développement, hors production) ; révocation appareil par appareil ou de tous les autres appareils, avec confirmation ; pas de bouton sur l'appareil courant (logout du menu) ; échec de chargement en ligne, toast si la révocation échoue
- [x] F8 403 « Accès refusé » au premier chargement de `/login` : décision de Franck (option a) : `restoreSession()` n'appelle pas `POST /auth/refresh` quand le cookie `XSRF-TOKEN` est absent (aucune session ne peut exister)

## Hors lot 1a (noté)

- Affichage du `status` des réservations (une annulée apparaît « en cours »)
- Recherche de véhicules à réserver par plage `from` / `to` en UTC ; avertissement quand un véhicule passe en maintenance
- Profil : `PATCH /me` et `POST /me/password` avec révocation des autres sessions
- Email unique par entreprise (`(tenant_id, email)`, login par entreprise, compatible SSO) ; plaque unique par tenant
- Vérification d'un `sid` à chaque requête (révocation immédiate de l'access token) : l'access token de 15 minutes est accepté pour l'instant, un appareil révoqué garde son access token jusqu'à 15 minutes
- L'API renvoie l'IP de chaque session (`GET /auth/sessions`) ; le front ne l'affiche qu'en développement
