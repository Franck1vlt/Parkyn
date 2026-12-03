# Lot 1a : tests manuels

Prérequis : `docker compose up -d --build`, puis `docker compose restart nginx` après une reconstruction de l'API. Application sur http://localhost. Ouvrir les outils du navigateur (F12, onglet Network).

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
   Attendu : page « Page introuvable » avec le texte « Cette page est introuvable ou vous n'y avez pas accès. » et les boutons « Retour » et « Accueil » ; URL inchangée ; aucun toast ; pas de contenu ni d'actions du véhicule.
2. Même test pour `/users/<UUID inexistant>` et `/reservations/<UUID inexistant>`.
   Attendu : même page, même absence de toast.
3. Autre tenant : connecté à l'entreprise A, ouvrir le détail d'un véhicule, d'un utilisateur et d'une réservation de l'entreprise B (id copié depuis une session B).
   Attendu : exactement la même page « Page introuvable » que pour un id inexistant, aucun toast, aucune donnée de B visible.
4. Id non UUID : ouvrir `/vehicles/999999`, puis `/users/abc`, `/reservations/abc`.
   Attendu aujourd'hui : le backend répond `400`, le front ne le traite pas : toast générique de l'intercepteur (« Une erreur est survenue »), pas de page 404. Attendu après la tâche backend B5 : `404`, donc la page « Page introuvable » sans toast. Noter la différence constatée.
5. API coupée : `docker compose stop api`, puis ouvrir un détail (véhicule, utilisateur, réservation).
   Attendu : toast « Serveur injoignable » seul ; page vide sous le header (ni page 404, ni contenu, ni actions). Relancer ensuite `docker compose start api` puis `docker compose restart nginx`.
6. Bouton « Retour », arrivée par la liste : depuis `/vehicles`, cliquer sur un véhicule dont l'id a été modifié dans l'URL (ou supprimé entre-temps) pour afficher la page 404, puis « Retour ».
   Attendu : retour à la page précédente (la liste).
7. Bouton « Retour », arrivée par URL directe : ouvrir directement un id inexistant dans un nouvel onglet, cliquer sur « Retour ».
   Attendu : redirection vers `/` (aucune navigation précédente dans l'application).
8. Bouton « Accueil » : depuis la page 404, cliquer sur « Accueil ».
   Attendu : redirection vers `/`.
9. Détail normal : ouvrir le détail d'un véhicule, d'un utilisateur, d'une réservation existants de son entreprise.
   Attendu : aucun toast, toutes les informations et les actions habituelles s'affichent (pour un véhicule : ses réservations aussi).
