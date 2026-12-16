# Lot 1a : tests manuels

Prérequis : `docker compose up -d --build`, puis `docker compose restart nginx` après une reconstruction de l'API. Application sur http://localhost. Ouvrir les outils du navigateur (F12, onglet Network).

## F7 : page « Mes sessions »

Deux navigateurs (ou appareils) connectés au même compte, A et B. Page `/profile/sessions`. Après chaque `docker compose start api`, faire `docker compose restart nginx`.

1. Dans A, ouvrir `/profile/sessions`.
   Attendu : une carte par appareil, libellés lisibles (« Windows · Chrome », etc.), date « Connecté le » ; badge « Cet appareil » sur la carte de A.
2. Observer la carte de A.
   Attendu : aucun bouton de révocation sur l'appareil courant.
3. Dans A, cliquer sur le bouton de révocation de la carte de B.
   Attendu : modale de confirmation.
4. Cliquer sur « Annuler », puis rouvrir et appuyer sur Escape.
   Attendu : la modale se ferme, rien n'est révoqué, le focus revient sur le bouton qui l'a ouverte.
5. Rouvrir, vérifier le focus à l'ouverture, puis confirmer.
   Attendu : focus dans la modale ; la carte de B disparaît. Dans B, la session est coupée au plus tard dans les 15 minutes (durée de l'access token), puis redirection vers `/login`.
6. Reconnecter B, puis dans A cliquer sur « Déconnecter les autres appareils » et confirmer.
   Attendu : confirmation demandée ; seule la carte de A reste. B est déconnecté dans les 15 minutes au plus.
7. En développement (`npm start`), observer les cartes.
   Attendu : l'adresse IP est visible sur chaque carte.
8. Avec un build de production, observer les cartes.
   Attendu : aucune adresse IP affichée (affichage seulement : l'API l'envoie toujours).
9. `docker compose stop api`, puis recharger `/profile/sessions`.
   Attendu : encart d'erreur en ligne « Impossible de charger vos sessions. » à la place de la liste, sans toast (nginx répond 502 ou 504, gérés par l'écran). Relancer ensuite l'API et nginx.


Trois comptes du même tenant : ADMIN, AGENT, DRIVER. Se connecter avec chacun tour à tour (se déconnecter entre deux).

1. ADMIN : observer le header et les pages de liste.
   Attendu : liens utilisateurs, véhicules et réservations visibles ; boutons « Ajouter » / « Nouveau » visibles.
2. AGENT : même observation.
   Attendu : liens et boutons conformes à ses permissions (pas de bouton d'ajout de véhicule, `vehicle:create` lui est retirée).
3. DRIVER : même observation.
   Attendu : seuls les liens et boutons permis par ses permissions (réservations, véhicules en lecture) ; aucun lien utilisateurs.
4. Connecté en DRIVER, taper à la main `http://localhost/users`.
   Attendu : page « Page introuvable », URL inchangée, aucun toast.
5. Connecté en AGENT, taper à la main `http://localhost/vehicles/new`.
   Attendu : même page 404, URL inchangée.
6. Connecté sans `user:create` (AGENT sur `/users/new` si la permission manque, sinon DRIVER), taper `http://localhost/users/new`.
   Attendu : page 404, et non un écran de détail ou de création.
7. Sans session (fenêtre privée), taper `http://localhost/vehicles`.
   Attendu : redirection vers `/login`.
8. Chaque compte : ouvrir `http://localhost/profile`.
   Attendu : la page s'affiche pour tous.
9. Chaque compte : F5 sur une page autorisée.
   Attendu : la page reste affichée (pas de 404 le temps du chargement du profil).

## Connexion : verrou anti double envoi (2026-12-14)

Onglet Network ouvert (filtre `auth`). Après chaque `docker compose start api`, faire `docker compose restart nginx`.

1. Sur `/login`, saisir des identifiants valides, puis cliquer très vite plusieurs fois sur « Se connecter » (ou Entrée répétée).
   Attendu : un seul `POST /api/v1/auth/login` et un seul `GET /auth/me` ; pendant l'envoi le bouton est grisé avec le libellé « Connexion… ». Dans `/profile/sessions`, une seule nouvelle session pour cet appareil.
2. Saisir un mauvais mot de passe, puis cliquer sur le bouton.
   Attendu : message d'erreur en ligne, bouton de nouveau actif et libellé « Se connecter ».
3. Avec un throttling lent (outils du navigateur), observer le bouton pendant la requête.
   Attendu : bouton désactivé, libellé « Connexion… », puis redirection vers `/`.
4. Bloquer `GET /auth/me` (outils du navigateur : blocage de l'URL, ou API coupée juste après le login), puis se connecter avec des identifiants valides.
   Attendu : retour sur `/login` sans session fantôme (rechargement : toujours sur `/login`) ; un seul toast (celui de `/me`, pas de second toast pour le logout) ; un `POST /auth/logout` part dans l'onglet Network ; la session n'apparaît plus dans « Mes sessions » après reconnexion normale. Débloquer ensuite.
5. Après l'étape 4, bouton « Se connecter » de nouveau utilisable.
   Attendu : le bouton n'est plus grisé et une nouvelle tentative fonctionne.

## Tri des sessions (2026-12-14)

Au moins trois navigateurs ou appareils connectés au même compte, à des moments différents (A le plus ancien, puis B, puis C le plus récent). Page `/profile/sessions`.

1. Dans A, ouvrir `/profile/sessions`.
   Attendu : la carte « Cet appareil » (A) apparaît une seule fois, en première position ; puis C, puis B (ordre décroissant de « Connecté le »).
2. Dans C, ouvrir `/profile/sessions`.
   Attendu : la carte « Cet appareil » (C) est en premier, puis B, puis A.
3. Dans C, révoquer la carte de B, puis confirmer.
   Attendu : la carte de B disparaît ; l'ordre reste « Cet appareil » (C) en premier, puis A.
4. Dans A, se déconnecter (bouton du header, la page n'a pas de bouton sur l'appareil courant), se reconnecter, puis rouvrir `/profile/sessions`.
   Attendu : la nouvelle session de A est en premier (une seule fois), suivie des autres par ordre décroissant de connexion ; l'ordre reste correct après la déconnexion.

## F8 : plus de refresh sans cookie XSRF

1. Ouvrir une fenêtre privée, onglet Network ouvert, juste après `docker compose up`, et aller sur `http://localhost/login`.
   Attendu : aucun toast « Accès refusé » ; aucun appel `POST /api/auth/refresh` dans la liste.
2. Se connecter, se déconnecter, puis recharger la page (F5).
   Attendu : la page de login s'affiche, sans toast ni erreur.
3. Se connecter, puis F5 sur une page protégée (par exemple `/vehicles`).
   Attendu : la session est conservée, la page reste affichée, aucun retour au login.

## D2-4 : pages de détail en échec et page 404

Les ids ci-dessous sont à prendre dans la liste (clic sur une ligne) ou en base. Pour un jeu de données multi-tenant, il faut deux entreprises avec au moins un véhicule, un utilisateur et une réservation chacune.

1. Véhicule inexistant : ouvrir `http://localhost/vehicles/<UUID valide inexistant>` (ex. `00000000-0000-4000-8000-000000000000`).
   Attendu : page « Page introuvable » (carte centrée) avec le texte « Cette page est introuvable ou vous n'y avez pas accès. » et le lien « Retour aux véhicules » ; URL inchangée ; aucun toast ; pas de contenu ni d'actions du véhicule.
2. Même test pour `/users/<UUID inexistant>` et `/reservations/<UUID inexistant>`.
   Attendu : même page, même absence de toast ; le lien est « Retour aux utilisateurs » (vers `/users`) puis « Retour aux réservations » (vers `/reservations`).
3. Autre tenant : connecté à l'entreprise A, ouvrir le détail d'un véhicule, d'un utilisateur et d'une réservation de l'entreprise B (id copié depuis une session B).
   Attendu : exactement la même page « Page introuvable » que pour un id inexistant, aucun toast, aucune donnée de B visible.
4. Id non UUID : ouvrir `/vehicles/999999`, puis `/users/abc`, `/reservations/abc`.
   Attendu aujourd'hui : le backend répond `400`, le front ne le traite pas : toast générique de l'intercepteur (« Une erreur est survenue »), pas de page 404. Attendu après la tâche backend B5 : `404`, donc la page « Page introuvable » sans toast. Noter la différence constatée.
5. API coupée : `docker compose stop api`, puis ouvrir un détail (véhicule, utilisateur, réservation).
   Attendu : toast « Serveur injoignable » seul ; page vide sous le header (ni page 404, ni contenu, ni actions). Relancer ensuite `docker compose start api` puis `docker compose restart nginx`.
6. Lien contextuel, détail véhicule : afficher la page 404 d'un véhicule inexistant, cliquer sur « Retour aux véhicules ».
   Attendu : redirection vers `/vehicles` (même résultat en arrivant par la liste ou par URL directe ; il n'y a plus de retour à l'historique).
7. Lien contextuel, détail utilisateur et réservation : même test avec `/users/<UUID inexistant>` puis `/reservations/<UUID inexistant>`.
   Attendu : « Retour aux utilisateurs » mène à `/users`, « Retour aux réservations » mène à `/reservations`.
8. Lien « Retour à l'accueil » : ouvrir `/route-inconnue`, cliquer sur « Retour à l'accueil ».
   Attendu : redirection vers `/`. Un utilisateur sans la permission de la liste visée peut voir une seconde page introuvable (comportement voulu, sans fuite).
9. Détail normal : ouvrir le détail d'un véhicule, d'un utilisateur, d'une réservation existants de son entreprise.
   Attendu : aucun toast, toutes les informations et les actions habituelles s'affichent (pour un véhicule : ses réservations aussi).
10. Nom de l'organisation (2026-12-15) : se connecter en ADMIN, puis en AGENT, puis en DRIVER, et ouvrir `/profile`.
    Attendu : sous l'e-mail, une ligne « Organisation » suivie du nom de l'entreprise de l'utilisateur, pour les trois rôles.
11. Nom très long : donner à l'entreprise un nom de plus de 100 caractères (en base), recharger `/profile`.
    Attendu : le nom est tronqué avec des points de suspension, sans casser la mise en page ; survoler le nom affiche le nom complet en info-bulle.
12. Sans nom : obtenir un `tenant_name` vide ou `null` (onglet Network : réponse de `GET /api/auth/me` modifiée avec les outils du navigateur, ou tenant introuvable).
    Attendu : aucune ligne « Organisation » (ni libellé seul), le reste du profil est inchangé.

## D2-5 : actions des pages de détail, remise des clés, annulation, route `**`

Connecté en ADMIN, avec un véhicule `AVAILABLE` sans réservation, un véhicule avec une réservation à venir ou en cours, une réservation `AWAITING_HANDOVER`, une réservation `IN_PROGRESS` et un utilisateur sans importance (pas le sien).

Remise des clés (`/reservations/<id>` d'une réservation `AWAITING_HANDOVER`) :

1. Ouvrir la réservation.
   Attendu : bouton « Remettre les clés » visible ; kilométrage de départ affiché (tiret s'il est nul).
2. Cliquer sur « Remettre les clés », saisir `-1`, puis `10,5` (ou `10.5`).
   Attendu : valeur refusée (message ou bouton de validation inactif), aucun appel `PATCH` dans l'onglet Network.
3. Saisir un kilométrage inférieur à celui du véhicule, valider.
   Attendu : message en ligne dans la modale (modale toujours ouverte), pas de toast d'erreur du serveur.
4. Saisir `0` sur un véhicule dont le kilométrage est 0 (ou un kilométrage valide ≥ celui du véhicule), valider.
   Attendu : `0` est accepté par le formulaire ; en cas de succès, la modale se ferme, le statut passe à « En cours » et le bouton « Clôturer » remplace « Remettre les clés ».

Clôture (réservation `IN_PROGRESS`) :

5. Cliquer sur « Clôturer », laisser les champs obligatoires vides ou saisir une valeur invalide.
   Attendu : validations côté client, envoi bloqué.
6. Remplir correctement et valider.
   Attendu : la réservation passe à terminée, plus d'action « Clôturer ».

Annulation (réservation `UPCOMING`, `ON_HOLD` ou `AWAITING_HANDOVER`) :

7. Cliquer sur « Annuler » (réservation).
   Attendu : demande de confirmation ; refuser la confirmation ne change rien.
8. Confirmer.
   Attendu : succès sans erreur ; plus aucune action d'annulation ni de remise des clés ensuite. Connu : le badge peut afficher encore « En cours » (affichage du statut hors lot 1a).

Création de réservation :

9. Ouvrir le formulaire de création d'une réservation.
   Attendu : plus de champ état du véhicule, kilométrage ni agent. Onglet Network : le corps du `POST /reservations` ne contient ni `condition_before`, ni `mileage_start`, ni `agent_id`.

Véhicule (`/vehicles/<id>`) :

10. Pendant le chargement (ralentir le réseau dans les outils du navigateur), observer la page.
    Attendu : aucune action (Modifier, Supprimer, statut) tant que le véhicule n'est pas chargé.
11. Supprimer le véhicule qui a une réservation à venir ou en cours.
    Attendu : toast « Ce véhicule a des réservations à venir ou en cours : annulez-les avant de le supprimer. » ; on reste sur la page.
12. Supprimer le véhicule sans réservation.
    Attendu : redirection vers `/vehicles`, le véhicule n'est plus dans la liste.
13. Modifier un véhicule en saisissant une valeur refusée par le serveur (par exemple une plaque vide ou un kilométrage invalide si le formulaire le permet).
    Attendu : message en ligne sous le champ (ou alerte en haut de la modale pour une clé inconnue), modale ouverte.
14. Passer un véhicule en maintenance, puis le remettre disponible.
    Attendu : le statut change à chaque fois, sans toast d'erreur.

Utilisateur (`/users/<id>`) :

15. Supprimer (désactiver) un autre utilisateur.
    Attendu : redirection vers `/users` ; un double clic rapide n'envoie qu'une seule requête.
16. Se supprimer soi-même. EN ATTENTE de la tâche backend B9 (aujourd'hui l'API accepte, l'ADMIN se désactive lui-même). Attendu après B9 : `409` et toast « Cette action est impossible dans l'état actuel de l'utilisateur. ». À rejouer après B9 et noter la différence.

URL inconnues (route `**`) :

17. Sans session (fenêtre privée), ouvrir `http://localhost/n-importe-quoi`.
    Attendu : redirection vers `/login` (aucune page 404 visible sans session).
18. Connecté, ouvrir `http://localhost/n-importe-quoi`.
    Attendu : header, puis page « Page introuvable » avec le lien « Retour à l'accueil », URL inchangée.
19. Au clavier : arriver sur la page 404 (URL inconnue, puis un id inexistant `/vehicles/00000000-0000-4000-8000-000000000000`, idem pour `/users/...` et `/reservations/...`), appuyer sur Tab.
    Attendu : le focus est sur le titre « Page introuvable » à l'arrivée (contour visible ou lecteur d'écran qui l'annonce) ; le premier Tab atteint le lien de retour (contour visible), Entrée l'active.
20. Mobile : afficher la page 404 sur un écran étroit (mode appareil du navigateur, ~375 px).
    Attendu : la carte reste centrée et lisible, sans défilement horizontal, le lien de retour est entièrement visible et cliquable.

API coupée :

20. `docker compose stop api`, puis, avec une modale ouverte (ex. remise des clés, modification du véhicule), valider.
    Attendu : toast « Serveur injoignable », modale toujours ouverte, saisie conservée. Relancer ensuite `docker compose start api` puis `docker compose restart nginx`.

## D2-6 : listes de sélection et notifications du header

Connecté en ADMIN (ou AGENT), avec quelques véhicules et conducteurs existants. Après chaque `docker compose start api`, faire `docker compose restart nginx`.

Listes de sélection (`/reservations/new`, « Nouvelle réservation ») :

1. Ouvrir le formulaire, puis `docker compose stop api`.
2. Taper quelques lettres dans la recherche de véhicule.
   Attendu : texte « Recherche impossible. Réessayez. » sous le champ, plus de « Recherche... » bloqué, aucun ancien résultat cliquable ; un seul toast global « Serveur injoignable ».
3. Même test dans la recherche de conducteur.
   Attendu : même message, mêmes résultats vidés.
4. `docker compose start api`, puis `docker compose restart nginx`. Sans recharger la page, modifier le texte de recherche (véhicule, puis conducteur).
   Attendu : le message disparaît, les résultats s'affichent, le choix d'un résultat fonctionne.

Notifications du header :

5. `docker compose stop api`, puis ouvrir le menu des notifications.
   Attendu : « Impossible de charger les notifications. », pas « Aucune notification ».
6. `docker compose start api`, `docker compose restart nginx`, rouvrir le menu (ou attendre le rechargement de 2 minutes).
   Attendu : la liste des notifications est revenue, sans message d'erreur.
7. Onglet Network filtré sur `notifications`, vider la liste, puis naviguer sur 5 pages différentes (tableau de bord, véhicules, utilisateurs, réservations, un détail) en moins de 2 minutes, puis attendre.
   Attendu : une seule requête `/notifications` toutes les 2 minutes (et non 5), quel que soit le nombre de pages visitées.
8. Se déconnecter, onglet Network ouvert sur `/login`, attendre plus de 2 minutes.
   Attendu : aucune requête `/notifications` ne part sur `/login`.
9. Avec une notification non lue, `docker compose stop api`, puis la marquer comme lue.
   Attendu : toast global « Serveur injoignable », la notification reste non lue. Idem pour « Tout marquer comme lu ».
10. Après un `403` sur les notifications (Q-S8, option b), le rechargement automatique s'arrête jusqu'à la réouverture du menu ou au rechargement de la page. Pas de test possible sans changer les droits ; couvert par les tests automatiques.
11. (F10, 2026-12-14) Recharger la page, onglet Network filtré sur `notifications`, puis naviguer entre plusieurs pages pendant plus de 2 minutes.
    Attendu : une seule requête `/notifications` au chargement, puis une toutes les 2 minutes, quelles que soient les pages visitées.
12. (F10) Reprendre les étapes 1 et 2 (API coupée, recherche en échec), `docker compose start api` puis `docker compose restart nginx`, puis retaper exactement la même recherche (véhicule, conducteur) sans la modifier.
    Attendu : la requête repart et les résultats s'affichent (à confirmer : le blocage d'origine n'a pas pu être reproduit).
13. (F10) Se déconnecter, puis se connecter avec un autre utilisateur.
    Attendu : aucune notification de l'utilisateur précédent, ni dans le menu ni dans le compteur.

## F4 : toasts d'erreur, header silencieux, accessibilité

Connecté en ADMIN. Textes de référence : `docs/lots/textes-des-toasts.md`. Après chaque `docker compose start api`, faire `docker compose restart nginx`.

Toasts selon le statut :

1. Ouvrir un véhicule dans un onglet, le supprimer depuis un second onglet, puis le supprimer dans le premier.
   Attendu : toast « Action impossible : élément introuvable ou accès refusé. » (même texte que pour un refus de droit), pas de corps d'API affiché.
2. Créer un utilisateur avec un email déjà utilisé.
   Attendu : message en ligne sous l'email (pas de toast).
3. Créer une réservation sur une période où le véhicule est déjà pris.
   Attendu : toast « Ce véhicule n'est pas disponible sur cette période. ».
4. Connecté en AGENT, ouvrir `/vehicles`, puis l'URL directe `/vehicles/new`.
   Attendu : depuis la migration V12, l'AGENT n'a plus `vehicle:create` ; il n'y a pas de bouton « Ajouter » et `/vehicles/new` affiche la page « Page introuvable » (guard de F6), pas le toast « Création impossible : accès refusé. » (ce toast est couvert par les tests automatiques).
5. `docker compose stop api` (nginx reste up), puis déclencher une action.
   Attendu : toast « Serveur injoignable » (502 ou 504 de nginx), sans référence ; modale ouverte et saisie conservée. Même résultat en coupant nginx lui-même (`docker compose stop nginx`, statut 0). Relancer ensuite `docker compose start api` puis `docker compose restart nginx`.
6. Provoquer un `500` réel : en ADMIN, créer deux véhicules avec la même plaque (le doublon répond `500`).
   Attendu : toast « Erreur serveur interne », avec référence copiable.
6 bis. `docker compose stop api` (nginx reste up), puis ouvrir ou recharger `/profile/sessions`.
   Attendu : bandeau « Impossible de charger vos sessions. », pas de toast d'intercepteur. Relancer ensuite `docker compose start api` puis `docker compose restart nginx`.

Header silencieux après une panne :

7. `docker compose stop api` avec le menu des notifications fermé, attendre deux rechargements (4 minutes).
   Attendu : un seul toast « Serveur injoignable » (première panne), pas de nouveau toast aux relances suivantes.
8. `docker compose start api`, `restart nginx`, attendre le rechargement, puis recouper l'API.
   Attendu : la reprise est silencieuse, la panne suivante est de nouveau toastée une fois.

Modales au clavier (remise des clés, modification de véhicule, annulation) :

9. Ouvrir la modale avec Entrée sur son bouton.
   Attendu : le focus arrive dans le premier champ prévu (ou le bouton d'action), Tab reste utilisable dans la modale.
10. Appuyer sur Escape.
    Attendu : la modale se ferme et le focus revient sur le bouton qui l'a ouverte.
11. Lancer l'envoi (API arrêtée ou lente) et appuyer sur Escape pendant l'envoi.
    Attendu : la modale ne se ferme pas.
12. Avec un lecteur d'écran si possible (NVDA) : à l'ouverture, annonce d'une boîte de dialogue ; le contenu derrière n'est pas lu (`aria-modal`).
13. Modale « Modifier » d'un utilisateur : réparée en F9, voir la section « F9 ».

Menus de sélection au clavier (`/reservations/new` : véhicule, conducteur, agent) :

14. Taper quelques lettres, puis flèche bas.
    Attendu : la première option devient active, flèche haut revient, sans sortir de la liste.
15. Entrée sur une option active.
    Attendu : l'option est choisie ; Entrée sans option active ne choisit rien.
16. Avec un lecteur d'écran si possible : le champ est annoncé comme liste déroulante avec saisie, l'option active est annoncée à chaque flèche, « Recherche... », « Aucun résultat. » et « Recherche impossible. Réessayez. » sont annoncés.
17. Taper un texte qui ne correspond à rien.
    Attendu : « Aucun résultat. » sous le champ (texte NOUVEAU, à valider par Franck).

## F9 : alignement sur le Contract (mot de passe, statuts, permissions, modale « Modifier »)

Trois comptes du même tenant : ADMIN, AGENT, DRIVER, plus un utilisateur sans importance (ni vous-même, ni le dernier admin). Après chaque `docker compose start api`, faire `docker compose restart nginx`.

Création d'utilisateur (`/users/new`, en ADMIN) :

1. Saisir un mot de passe de 11 caractères, puis quitter le champ.
   Attendu : « 12 caractères minimum. » sous le champ, bouton de création inactif.
2. Saisir 12 espaces, puis quitter le champ.
   Attendu : « Le mot de passe ne peut pas être composé uniquement d'espaces. » ; aucun appel `POST /users` dans l'onglet Network.
3. Saisir 129 caractères.
   Attendu : « 128 caractères maximum. ».
4. Vider le champ puis le quitter.
   Attendu : « Le mot de passe est obligatoire. ».
5. Saisir 12 caractères valides, confirmer, remplir le reste, valider.
   Attendu : redirection vers `/users`, le nouvel utilisateur est dans la liste.
6. Ouvrir `/users/new` en ADMIN, puis en AGENT.
   Attendu : ADMIN, le champ rôle est vide et à choisir ; AGENT, le rôle est prérempli « DRIVER » (permission `user:roles:assign` absente).

Véhicules :

7. Ouvrir `/vehicles` et déplier le filtre de statut.
   Attendu : aucune option « Réservé » ; les autres statuts et leurs badges sont inchangés.
8. Impossible en base (contrainte CHECK `vehicles_status_check`, V22), couvert par les tests automatiques : à sauter.

Liste des utilisateurs (`/users`) :

9. En ADMIN : ouvrir la liste.
   Attendu : la liste complète (ADMIN, AGENT, DRIVER) avec pagination ; le filtre de rôle est présent et fonctionne.
10. En AGENT : ouvrir la liste.
    Attendu : conducteurs seulement, pas de filtre de rôle ; aucun toast.

Profil (`/profile`) :

11. En ADMIN : observer les cartes.
    Attendu : 6 cartes.
12. En AGENT : observer les cartes.
    Attendu : 5 cartes (celle de la gestion des rôles, `roles:manage`, disparaît).
13. En DRIVER : se connecter, puis observer les cartes de `/profile`.
    Attendu : après la connexion, le DRIVER arrive sur `/` avec la carte « Mes dernières réservations » (plus de page de refus, voir la section « Accueil du conducteur (2026-12-16) ») ; `/profile` s'affiche sans erreur ; seules les cartes dont la permission est détenue sont actives (`reservation:create:all`, `user:create`, etc. ne sont pas accordées au DRIVER). À noter si une carte ne correspond pas aux permissions de `GET /auth/me`.

Modale « Modifier » (`/users/<id>`, en ADMIN) :

14. Cliquer sur « Modifier ».
    Attendu : la modale s'ouvre sans erreur dans la console (plus de « Cannot find control with name: 'password' ») ; champs Prénom, Nom, Email, Rôle préremplis ; aucun champ mot de passe ; le focus est dans la modale.
15. Modifier le seul prénom, valider.
    Attendu : un seul `PATCH` dont le corps ne contient que `firstname` ; la modale se ferme, la page affiche le nouveau prénom.
16. Valider sans rien modifier.
    Attendu : la modale se ferme sans requête.
17. Saisir l'email d'un autre utilisateur, valider.
    Attendu (`409`) : toast « Cette modification est impossible dans l'état actuel de l'utilisateur. » ; modale ouverte, saisies conservées.
18. Vider le prénom, quitter le champ, valider.
    Attendu : « Le prénom est obligatoire. » sous le champ ; aucun `PATCH`. Même test pour le nom : « Le nom est obligatoire. ».
19. Saisir un email invalide (ex. `abc`), valider.
    Attendu (`400`) : message sous le champ email ; modale ouverte ; corriger le champ efface son message.
20. `403` / `404` : difficiles à provoquer à la main (ils demandent une permission retirée ou un utilisateur disparu entre l'ouverture et l'envoi) ; couverts par les tests, à rejouer à la main si un jeu de données le permet.
    Attendu : toast « Action impossible : élément introuvable ou accès refusé. » ; après un `404`, redirection vers `/users`.
21. Cliquer sur « Annuler ».
    Attendu : la modale se ferme, rien n'est modifié, le focus revient sur le bouton « Modifier ». Rouvrir : les champs sont ceux de l'utilisateur, pas les saisies abandonnées.
22. Au clavier : ouvrir avec Entrée, Tab dans la modale, Escape.
    Attendu : Tab reste dans la modale ; Escape ferme et rend le focus au bouton ; Escape ne ferme pas pendant l'envoi (API lente ou arrêtée).
23. `docker compose stop api`, valider une modification.
    Attendu : toast « Serveur injoignable », modale ouverte, saisie conservée.

## Statuts : réservations et véhicules (2026-12-15)

Remplace l'étape 7 de F9 : l'option « Réservé » du filtre des véhicules revient, sous le libellé « En cours d'utilisation ». Prévoir une réservation annulée, une réservation à venir et un véhicule dont les clés sont remises sans retour. Après chaque `docker compose start api`, faire `docker compose restart nginx`.

1. Ouvrir `/reservations` avec une réservation annulée.
   Attendu : badge « Annulée » (plus « Actif » ni « Statut inconnu »).
2. Ouvrir le détail de cette réservation.
   Attendu : badge « Annulée ».
3. Ouvrir le détail d'une réservation retournée.
   Attendu : badge « Retournée » et ligne « Retourné le … ».
4. Déplier le filtre de statut de la liste.
   Attendu : « Tous » et 6 statuts (À venir, En attente de remise, Véhicule non rendu, En cours, Retournée, Annulée) ; pas d'option « Actif ».
5. Choisir chaque statut à tour de rôle.
   Attendu : seules les réservations de ce statut restent affichées ; « Tous » les réaffiche.
6. Remettre les clés d'un véhicule sans le rendre, puis ouvrir `/vehicles`.
   Attendu : la carte affiche « En cours d'utilisation » ; le détail aussi.
7. Dans le filtre de statut de `/vehicles`, choisir « En cours d'utilisation ».
   Attendu : ce véhicule apparaît ; aucune erreur dans la console.
8. Ouvrir un véhicule qui n'a qu'une réservation à venir.
   Attendu : « Disponible » (carte et détail).
9. Dans l'onglet Network, modifier le statut d'un véhicule.
   Attendu : le `PATCH` n'envoie jamais `RESERVED`.

## Heures de la réservation (2026-12-16)

Prévoir un véhicule disponible et une réservation existante sur ce véhicule, pour une plage connue. Après chaque `docker compose start api`, faire `docker compose restart nginx`.

1. Ouvrir `/reservations/new`.
   Attendu : début et fin sont deux champs date et heure, vides au départ.
2. Saisir une date et une heure de début, puis de fin, choisir un véhicule et valider.
   Attendu : la réservation est créée ; dans l'onglet Network, `start_date` et `end_date` sont envoyés en ISO (heure locale convertie en UTC, secondes à 00).
3. Ouvrir `/reservations`, le détail de la réservation, le détail du véhicule et le tableau de bord.
   Attendu : les dates s'affichent `jj/mm/aaaa hh:mm` ; « Retourné le … » reste en date seule.
4. Saisir une fin avant le début.
   Attendu : message « La fin doit être après le début. » ; aucune requête n'est envoyée à la validation.
5. Saisir un début dans le passé.
   Attendu : message « Le début ne peut pas être dans le passé. » ; aucune requête envoyée.
6. Saisir la plage d'une réservation existante sur le véhicule A, puis ouvrir le sélecteur de véhicule.
   Attendu : le véhicule A n'est plus proposé ; un véhicule libre sur cette plage l'est (la requête `GET /vehicles` contient `from` et `to`).
7. Choisir un véhicule, puis changer une des deux dates.
   Attendu : le véhicule choisi est vidé et la recherche se relance sur la nouvelle plage.
8. Créer une réservation dont le début est dans 2 jours, puis ouvrir le détail du véhicule.
   Attendu : le véhicule reste « Disponible » ; le bouton « Remettre les clés » n'apparaît qu'à partir de l'heure de début.
9. Saisir comme début la minute courante exacte (ex. 12:00 alors qu'il est 12:00:30), puis valider.
   Attendu : message « Le début ne peut pas être dans le passé. » sous le champ ; aucune requête n'est envoyée.
10. Choisir un début proche (dans 2 ou 3 minutes), un véhicule, laisser le formulaire ouvert quelques minutes jusqu'à ce que le début soit passé, puis valider.
    Attendu : même message sous le champ début, véhicule choisi oublié ; aucune requête n'est envoyée.

## Accueil du conducteur (2026-12-16)

Trois comptes du même tenant : ADMIN, AGENT, DRIVER. Prévoir un DRIVER avec plus de 5 réservations et un DRIVER sans réservation. Après chaque `docker compose start api`, faire `docker compose restart nginx`.

1. Se connecter en DRIVER avec réservations, arriver sur `/`.
   Attendu : pas de page de refus ; titre « Accueil » (lisible par un lecteur d'écran seulement) et carte « Mes dernières réservations » ; dans l'onglet Network, `GET /reservations?page=0&size=5&sort=startDate,desc`.
2. Compter et ordonner les lignes.
   Attendu : 5 lignes au plus, du début le plus récent au plus ancien ; chaque ligne affiche le véhicule « Marque Modèle (PLAQUE) », la période `jj/mm/aaaa hh:mm → jj/mm/aaaa hh:mm` et le badge de statut.
3. Cliquer sur une ligne.
   Attendu : ouverture du détail `/reservations/<id>`.
4. Se connecter en DRIVER sans réservation.
   Attendu : « Aucune réservation pour le moment. » et, si le compte peut créer une réservation, le lien « Nouvelle réservation » qui mène au formulaire.
5. Se connecter en ADMIN, puis en AGENT.
   Attendu : le tableau de bord habituel, inchangé ; pas de carte « Mes dernières réservations ».
6. `docker compose stop api`, recharger `/` en DRIVER (session encore valide ou connexion préalable).
   Attendu : message en ligne « Impossible de charger la liste. Rechargez la page. » et un seul toast.
