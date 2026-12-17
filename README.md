# Parkyn — Gestion de Flotte & Réservations

Application web full-stack de gestion de flotte de véhicules et de réservations, multi-entreprises (multi-tenant), destinée aux administrateurs, aux agents et aux conducteurs. Elle couvre l'ensemble du cycle de vie d'une réservation : création, modification, annulation, remise des clés, retour du véhicule et historique.

---

## Fonctionnalités clés

| Domaine               | Fonctionnalités                                                                                                                                 |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **Multi-entreprises** | Chaque entreprise (tenant) ne voit que ses propres données                                                                                      |
| **Authentification**  | Inscription, vérification de l'adresse email, access token en mémoire et refresh token en cookie HttpOnly, protection CSRF, limitation de débit |
| **Sessions**          | Liste des sessions actives, révocation d'une session ou de toutes, détection de réutilisation d'un refresh token                                |
| **Autorisations**     | Permissions en base (RBAC), vérifiées côté serveur sur chaque endpoint et côté interface par des guards                                         |
| **Tableau de bord**   | Statistiques de l'entreprise, dernières réservations, véhicules en maintenance, tendances mensuelles                                            |
| **Réservations**      | Création avec date et heure, modification, annulation, remise des clés, retour avec rapport de dommages, véhicule non rendu                     |
| **Véhicules**         | CRUD, statuts (AVAILABLE, MAINTENANCE, RETIRED), disponibilité calculée sur une période                                                         |
| **Utilisateurs**      | Gestion des comptes (ADMIN, AGENT, DRIVER), désactivation, réactivation                                                                         |
| **Notifications**     | Alertes automatiques (nouvelle réservation, fin de réservation imminente, mise en maintenance)                                                  |

---

## Architecture générale

![Architecture générale](img/architecture_generale.png)

---

## Interactions entre les couches

![Interactions entre couches](img/interactions_couches.png)

---

## Backend — `parkyn-api`

### Stack technique

| Composant           | Technologie                                                   |
| ------------------- | ------------------------------------------------------------- |
| Langage             | Java 21                                                       |
| Framework           | Spring Boot 4.0.5                                             |
| Base de données     | PostgreSQL 16                                                 |
| Migrations          | Flyway                                                        |
| Sécurité            | Spring Security + JWT (jjwt 0.12.6), Argon2id (Bouncy Castle) |
| Limitation de débit | Bucket4j + Caffeine                                           |
| Emails              | Spring Mail + Thymeleaf                                       |
| Documentation API   | Springdoc OpenAPI / Swagger UI                                |
| Tests               | JUnit 5, MockMvc, Testcontainers, GreenMail                   |
| Build               | Maven 3.9                                                     |
| Utilitaires         | Lombok, spring-dotenv                                         |

### Architecture applicative

```
parkyn-api/
├── controller/         # Couche REST — endpoints, validation HTTP, @PreAuthorize
├── service/            # Couche métier — règles, logique applicative
├── repository/         # Couche données — Spring Data JPA + Specifications
├── model/              # Entités JPA (User, Vehicle, Reservation, Notification, UserSession)
├── dto/                # Objets de transfert (Request / Response records)
├── security/           # SecurityConfig, JwtAuthFilter, RateLimitFilter, RequestIdFilter, ClientIpResolver
│   └── authorization/  # Politiques d'accès (UserAccessPolicy, ReservationScope)
├── tenant/             # Résolution de l'entreprise courante (TenantContext, CurrentTenantResolver)
├── email/              # Envoi asynchrone des emails (gabarits Thymeleaf)
└── resources/
    └── db/migration/   # Migrations Flyway versionnées (V1 à V22)
```

Architecture **3-couches**. L'API est sans état côté requête : chaque appel protégé porte un **access token** JWT (Bearer). Les sessions (refresh tokens) sont stockées en base, hachées, dans `user_sessions`, ce qui permet de les lister et de les révoquer. Chaque requête est filtrée par `tenant_id`.

Les évolutions de schéma suivent la méthode Expand and Contract : voir [`docs/lots/expand-and-contract.md`](docs/lots/expand-and-contract.md).

### Rôles & permissions

Les permissions sont **en base** (tables `permissions`, `roles`, `role_permissions`, `user_roles`). Le catalogue est fixé au déploiement par une migration, et chaque endpoint exige une permission précise (`@PreAuthorize("hasAuthority('ressource:action:portée')")`). Les permissions sont chargées côté serveur, jamais stockées dans le JWT. Voir [ADR-0002](docs/adr/0002-rbac-a-permissions.md).

Les trois rôles livrés par défaut :

| Rôle     | Périmètre                                                                                                         |
| -------- | ----------------------------------------------------------------------------------------------------------------- |
| `ADMIN`  | Gestion complète de l'entreprise : utilisateurs, véhicules, réservations, tableau de bord                         |
| `AGENT`  | Gère les conducteurs et les réservations, modifie les véhicules (ne les crée ni ne les supprime), tableau de bord |
| `DRIVER` | Consulte les véhicules, crée et gère ses propres réservations, ses notifications                                  |

La matrice complète endpoint par endpoint est dans [`docs/lots/matrice-caracterisation.md`](docs/lots/matrice-caracterisation.md).

### API REST

Base URL : `http://localhost:8080/api/v1`

#### Authentification

| Méthode  | Endpoint                    | Accès       | Description                                                              |
| -------- | --------------------------- | ----------- | ------------------------------------------------------------------------ |
| `POST`   | `/auth/register`            | Public      | Inscription (compte conducteur, répond toujours `202`)                   |
| `POST`   | `/auth/verify-email`        | Public      | Vérification de l'adresse email par jeton                                |
| `POST`   | `/auth/resend-verification` | Public      | Renvoi du lien de vérification (répond toujours `202`)                   |
| `POST`   | `/auth/login`               | Public      | Connexion : access token dans le corps, refresh token en cookie HttpOnly |
| `POST`   | `/auth/refresh`             | Public      | Nouvel access token (cookie + en-tête CSRF), rotation du refresh token   |
| `POST`   | `/auth/logout`              | Authentifié | Révocation de la session courante                                        |
| `GET`    | `/auth/me`                  | Authentifié | Profil, permissions et entreprise de l'utilisateur connecté              |
| `GET`    | `/auth/sessions`            | Authentifié | Sessions actives de l'utilisateur                                        |
| `DELETE` | `/auth/sessions/{id}`       | Authentifié | Révoquer une session                                                     |
| `DELETE` | `/auth/sessions`            | Authentifié | Révoquer toutes les sessions                                             |

#### Utilisateurs

| Méthode  | Endpoint                 | Permission           | Description                                    |
| -------- | ------------------------ | -------------------- | ---------------------------------------------- |
| `GET`    | `/users`                 | `user:read:all`      | Liste paginée des utilisateurs de l'entreprise |
| `POST`   | `/users`                 | `user:create`        | Créer un utilisateur                           |
| `GET`    | `/users/{id}`            | `user:read:all`      | Détail d'un utilisateur                        |
| `PATCH`  | `/users/{id}`            | `user:update`        | Modifier un utilisateur                        |
| `DELETE` | `/users/{id}`            | `user:status:update` | Désactiver (pas son propre compte)             |
| `PATCH`  | `/users/{id}/reactivate` | `user:status:update` | Réactiver un utilisateur                       |
| `GET`    | `/users/drivers`         | `user:read:all`      | Liste paginée des conducteurs                  |

Un agent ne peut créer, modifier ou désactiver que des conducteurs (`UserAccessPolicy`).

#### Véhicules

| Méthode  | Endpoint                | Permission              | Description                                                        |
| -------- | ----------------------- | ----------------------- | ------------------------------------------------------------------ |
| `GET`    | `/vehicles`             | `vehicle:read`          | Liste paginée avec filtres, ou véhicules libres sur `from` et `to` |
| `POST`   | `/vehicles`             | `vehicle:create`        | Ajouter un véhicule                                                |
| `GET`    | `/vehicles/{id}`        | `vehicle:read`          | Détail d'un véhicule                                               |
| `PATCH`  | `/vehicles/{id}`        | `vehicle:update`        | Modifier un véhicule                                               |
| `DELETE` | `/vehicles/{id}`        | `vehicle:delete`        | Supprimer (soft delete)                                            |
| `PATCH`  | `/vehicles/{id}/status` | `vehicle:status:update` | Changer le statut (AVAILABLE, MAINTENANCE, RETIRED)                |

Le statut `RESERVED` n'est plus stocké : l'API l'affiche quand les clés sont remises et que le véhicule n'est pas rentré.

#### Réservations

| Méthode | Endpoint                      | Permission                                           | Description                                              |
| ------- | ----------------------------- | ---------------------------------------------------- | -------------------------------------------------------- |
| `GET`   | `/reservations`               | `reservation:read:all` ou `reservation:read:own`     | Liste paginée, filtrable par statut                      |
| `POST`  | `/reservations`               | `reservation:create:all` ou `reservation:create:own` | Créer une réservation (date et heure de début et de fin) |
| `GET`   | `/reservations/{id}`          | `reservation:read:all` ou `reservation:read:own`     | Détail d'une réservation                                 |
| `PATCH` | `/reservations/{id}`          | `reservation:update:all` ou `reservation:update:own` | Modifier une réservation                                 |
| `POST`  | `/reservations/{id}/cancel`   | `reservation:cancel:all` ou `reservation:cancel:own` | Annuler                                                  |
| `POST`  | `/reservations/{id}/handover` | `reservation:handover:all`                           | Remettre les clés (état des lieux de départ)             |
| `POST`  | `/reservations/{id}/return`   | `reservation:return:all`                             | Enregistrer le retour                                    |

Statuts d'une réservation : `UPCOMING`, `AWAITING_HANDOVER`, `ON_HOLD` (véhicule non rendu), `IN_PROGRESS`, `RETURNED`, `CANCELLED`. La portée `own` limite l'accès aux réservations de l'utilisateur.

#### Notifications & Dashboard

| Méthode | Endpoint                   | Permission              | Description                    |
| ------- | -------------------------- | ----------------------- | ------------------------------ |
| `GET`   | `/notifications`           | `notification:read:own` | Notifications de l'utilisateur |
| `PATCH` | `/notifications/{id}/read` | `notification:read:own` | Marquer comme lue              |
| `PATCH` | `/notifications/read-all`  | `notification:read:own` | Tout marquer comme lu          |
| `GET`   | `/dashboard`               | `dashboard:read:all`    | Données tableau de bord        |

### Flux d'authentification

1. `POST /auth/register` crée un compte conducteur dans l'entreprise par défaut, puis envoie un email de vérification. Le compte est actif après `POST /auth/verify-email`. La création d'une entreprise et les invitations viendront au lot 4.
2. `POST /auth/login` renvoie l'**access token** dans le corps de la réponse. Le **refresh token** est posé dans un cookie `HttpOnly`, `Secure`, `SameSite=Strict`. Le cookie `XSRF-TOKEN` sert à la protection CSRF.
3. Chaque requête protégée : `Authorization: Bearer <access_token>`. Angular garde l'access token en mémoire, jamais dans `localStorage`.
4. À expiration (15 min par défaut) : `POST /auth/refresh` avec le cookie et l'en-tête `X-XSRF-TOKEN`. Le refresh token est remplacé à chaque appel ; la réutilisation d'un ancien jeton révoque la famille de sessions.
5. `POST /auth/logout` révoque la session courante. `/auth/sessions` permet de voir et de révoquer les autres.

Un même message d'erreur `401` répond à tous les échecs de connexion. Les routes d'authentification sont soumises à une limitation de débit par adresse IP. Détails : [ADR-0001](docs/adr/0001-tokens-en-cookies-httponly.md) et diagrammes dans [`docs/diagrams/`](docs/diagrams/).

### Schéma base de données

Toute table métier porte un `tenant_id` (clé étrangère vers `tenants`). Schéma détaillé : [`docs/diagrams/schema-1a.md`](docs/diagrams/schema-1a.md).

```
tenants                     users
├── id (UUID PK)            ├── id (UUID PK)
└── name                    ├── tenant_id → tenants
                            ├── first_name / last_name
                            ├── email (unique, insensible à la casse)
                            ├── hashed_pwd (Argon2id)
                            ├── status (PENDING_EMAIL_VERIFICATION|ACTIVE|DISABLED)
                            ├── is_active (ancienne colonne, à supprimer)
                            └── created_at

permissions / roles / role_permissions / user_roles
└── catalogue de permissions, rôles et attributions (pas de rôle en dur)

verification_tokens         user_sessions
├── user_id → users         ├── user_id → users
├── token_hash              ├── tenant_id → tenants
├── expires_at              ├── refresh_token_hash / family_id
└── consumed_at             ├── user_agent / ip / last_used_at
                            └── expires_at / revoked_at

vehicles
├── id (UUID PK) / tenant_id → tenants
├── plate_number (unique si actif)
├── brand / model / year / mileage_km
├── condition (EXCELLENT|GOOD|FAIR|POOR)
├── status (AVAILABLE|MAINTENANCE|RETIRED)
└── commissioned_at / deleted_at / created_at

reservations
├── id (UUID PK) / tenant_id → tenants
├── vehicle_id → vehicles
├── driver_id → users / agent_id → users (nullable)
├── start_date / end_date (date et heure)
├── handed_over_at / handed_over_by (remise des clés)
├── returned_at / cancelled_at / cancelled_by
├── condition_before / condition_after
├── mileage_start / mileage_end
├── damage_reported / damage_details
└── created_by / updated_by / updated_at / created_at

notifications
├── id (UUID PK) / tenant_id → tenants
├── user_id → users
├── reservation_id → reservations (nullable)
├── type (NEW_RESERVATION|RESERVATION_ENDING_SOON|VEHICLE_MAINTENANCE)
├── is_read
└── created_at
```

Deux réservations d'un même véhicule ne peuvent pas se chevaucher (contrainte d'exclusion en base).

### Tests

```bash
cd parkyn-api
./mvnw clean test              # tout (Docker requis)
./mvnw test -Punit             # sans Docker
./mvnw test -Pintegration      # tests d'intégration seuls
```

Les tests d'intégration utilisent **Testcontainers** (PostgreSQL) et GreenMail pour les emails — Docker doit être disponible. Chaque endpoint est ajouté à `AuthorizationMatrixTest`.

### Documentation Swagger UI

Accessible sur : `http://localhost:8080/swagger-ui/index.html`  
Aucune authentification requise pour consulter la documentation.

---

## Frontend — `parkyn-web`

### Stack technique

| Composant  | Technologie                             |
| ---------- | --------------------------------------- |
| Framework  | Angular 21                              |
| Style      | Tailwind CSS 4                          |
| Icons      | Heroicons                               |
| Réactivité | Signals, computed()                     |
| HTTP       | HttpClient + intercepteurs fonctionnels |
| Routing    | Angular Router (lazy loading)           |
| Build      | Angular CLI / @angular/build            |

### Architecture applicative

```
parkyn-web/src/app/
├── core/
│   ├── components/         # Header, Toast, erreur en ligne, page 404
│   ├── guards/             # AuthGuard, guards par permission (canMatch)
│   ├── interceptors/       # AuthInterceptor (Bearer, CSRF, refresh), ErrorInterceptor (toasts)
│   ├── errors/             # Messages d'erreur par action et par statut HTTP
│   ├── services/           # AuthService, VehiclesService, ReservationsService, SessionsService...
│   └── utils/              # Dates locales, navigation clavier, user-agent
├── features/
│   ├── dashboard/          # Tableau de bord de l'entreprise
│   ├── home/               # Accueil du conducteur (ses dernières réservations)
│   ├── reservations/       # Liste, création, détail, remise, retour, annulation
│   ├── vehicles/           # Liste, détail, gestion des statuts
│   ├── users/              # Gestion des utilisateurs
│   ├── sessions/           # Mes sessions actives
│   └── profile/            # Profil, entreprise, permissions
├── auth/                   # Connexion, inscription, vérification d'email
└── shared/
```

### Points techniques notables

- **Signals** : état réactif via `signal()` et `computed()` — pas de NgRx. Application sans zone (zoneless)
- **Session** : l'access token vit dans un signal d'`AuthService`, jamais dans `localStorage` ; la session est restaurée au démarrage par un refresh (cookie HttpOnly + en-tête CSRF)
- **Intercepteurs fonctionnels** : `AuthInterceptor` (Bearer, refresh transparent sur `401`), `ErrorInterceptor` (toast pour les erreurs non gérées par l'écran, référence `X-Request-Id` pour le support). Voir [ADR-0005](docs/adr/0005-gestion-des-erreurs-cote-front.md)
- **Autorisation par permission** : les menus, les routes (`canMatch`) et les boutons dépendent des permissions renvoyées par `/auth/me`, pas du rôle. Le serveur reste l'autorité
- **Contrôle de flux moderne** : syntaxe `@if` / `@for` (Angular 17+)
- **Tests** : Vitest (`npm test`), Prettier (`npx prettier --check src`)

---

## DevOps — Docker & Reverse Proxy

### Services Docker Compose

| Service   | Image / Build                             | Rôle                                                | Réseau             |
| --------- | ----------------------------------------- | --------------------------------------------------- | ------------------ |
| `db`      | `postgres:16`                             | Base de données PostgreSQL                          | Interne uniquement |
| `api`     | `./parkyn-api` (multi-stage Maven)        | API Spring Boot                                     | Interne            |
| `web`     | `./parkyn-web` (multi-stage Node + Nginx) | Serveur fichiers statiques Angular                  | Interne            |
| `nginx`   | `nginx:alpine`                            | Reverse proxy — point d'entrée unique               | **:80 exposé**     |
| `mailpit` | `axllent/mailpit`                         | Boîte mail de développement (http://localhost:8025) | Local              |

### Reverse proxy Nginx

Nginx est le **seul point d'entrée public** (port 80). Il route le trafic vers les bons containers :

```
http://localhost/          →  web:80    (Angular)
http://localhost/api/...   →  api:8080  (Spring Boot)
```

Configuration : [`nginx/nginx.conf`](nginx/nginx.conf)

### Dockerfiles

- **`parkyn-api/Dockerfile`** : multi-stage (Maven build → JRE 21 Alpine), utilisateur non-root
- **`parkyn-web/Dockerfile`** : multi-stage (`npm ci` + `ng build` → Nginx Alpine)

---

## Guide d'installation

### Prérequis

- [Docker](https://www.docker.com/) & Docker Compose

### 1. Cloner le dépôt

```bash
git clone <url-du-repo>
cd parkyn
```

### 2. Configurer les variables d'environnement

```bash
cp .env.example .env
```

Renseigner le fichier `.env` :

| Variable                                                                   | Description                                   | Défaut             |
| -------------------------------------------------------------------------- | --------------------------------------------- | ------------------ |
| `POSTGRES_DB`                                                              | Nom de la base de données                     | —                  |
| `POSTGRES_USER`                                                            | Utilisateur PostgreSQL                        | —                  |
| `POSTGRES_PASSWORD`                                                        | Mot de passe PostgreSQL                       | —                  |
| `JWT_SECRET`                                                               | Clé secrète JWT (Base64, min. 256 bits)       | —                  |
| `JWT_EXPIRATION_MS`                                                        | Durée de vie access token (ms)                | `900000` (15 min)  |
| `REFRESH_EXPIRATION_DAYS`                                                  | Durée de vie refresh token (jours)            | `1`                |
| `CORS_ALLOWED_ORIGINS`                                                     | Origines autorisées                           | `http://localhost` |
| `API_URL`                                                                  | URL de l'API vue par le frontend              | —                  |
| `FRONTEND_URL`                                                             | URL du frontend (liens des emails)            | —                  |
| `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM`    | Serveur SMTP (Mailpit en local)               | —                  |
| `MAIL_SMTP_AUTH`, `MAIL_SMTP_STARTTLS`                                     | Options SMTP                                  | `true`             |
| `MAIL_ASYNC_CORE_SIZE`, `MAIL_ASYNC_MAX_SIZE`, `MAIL_ASYNC_QUEUE_CAPACITY` | Pool d'envoi des emails (ne pas laisser vide) | `2`, `4`, `100`    |
| `VERIFICATION_TOKEN_TTL`                                                   | Validité du lien de vérification (ISO-8601)   | `PT48H` (48 h)     |

Générer un `JWT_SECRET` sécurisé :

```bash
openssl rand -base64 64
```

### 3. Démarrer la stack complète

```bash
docker compose up -d --build
```

| URL                                           | Service                   |
| --------------------------------------------- | ------------------------- |
| `http://localhost`                            | Application Angular       |
| `http://localhost:8080/swagger-ui/index.html` | Documentation API Swagger |
| `http://localhost:8025`                       | Mailpit (emails de dev)   |

#### Jeu de données de dev (optionnel, local seulement)

Pour semer deux entreprises de démonstration au démarrage, renseigner dans `.env` (jamais en production) :

```bash
SPRING_PROFILES_ACTIVE=dev
DEV_SEED_PASSWORD=<12 à 128 caractères>
```

Puis reconstruire l'API : `docker compose up -d --build api`, et `docker compose restart nginx`.

| Entreprise         | Comptes (mot de passe : `DEV_SEED_PASSWORD`)                                                 |
| ------------------ | -------------------------------------------------------------------------------------------- |
| `Parkyn Rent`      | `admin@rent.parkyn.test`, `agent@rent.parkyn.test`, `driver@rent.parkyn.test`                |
| `Parkyn Logistics` | `admin@logistics.parkyn.test`, `agent@logistics.parkyn.test`, `driver@logistics.parkyn.test` |

Le semis est idempotent : une entreprise déjà présente est ignorée, et un mot de passe modifié plus tard n'est pas appliqué (réinitialiser la base avec `docker compose down -v`). Un mot de passe vide ou hors de 12 à 128 caractères empêche le démarrage.

### 4. Arrêter

```bash
docker compose down          # Arrêter les containers
docker compose down -v       # Arrêter + supprimer les volumes (⚠️ efface la DB)
```

### Développement local (sans Docker)

```bash
# Terminal 1 — API (PostgreSQL requis séparément)
cd parkyn-api
mvn spring-boot:run

# Terminal 2 — Frontend
cd parkyn-web
ng serve
```

---

## Images

### Login

![Login](img/login.png)

### Register

![Register](img/register.png)

### Dashboard

#### Dashboard Admin

![Dashboard Admin](img/dashboard_admin.png)

#### Dashboard Agent

![Dashboard Agent](img/dashboard_agent.png)

### Réservations

#### Liste des réservations

![Liste réservations](img/liste_reservations.png)

#### Créer une nouvelle réservation

![Nouvelle réservation](img/create_reservation.png)

#### Détails d'une réservation

![Détails réservation](img/detail_reservation_par_id.png)

### Véhicules

#### Liste des véhicules

![Liste véhicules](img/liste_vehicules.png)

#### Ajouter un nouveau véhicule

![Nouveau véhicule](img/create_vehicle.png)

#### Détails d'un véhicule

![Details véhicule](img/details_vehicule_par_id.png)

#### Mettre un véhicule véhicule en maintenance

![Maintenance véhicule](img/maintenance_vehicule.png)

### Utilisateurs

#### Liste des utilisateurs

![Liste utilisateurs](img/liste_users.png)

#### Créer un nouvel utilisateur

![Nouvel utilisateur](img/create_user.png)

#### Détails d'un utilisateur

![Détail utilisateur](img/details_user_par_id.png)

### Profil

#### Profil d'un ADMIN

![Profil Admin](img/profil_admin.png)

#### Profil d'un AGENT

![Profil Agent](img/profil_agent.png)

### Notifications

![Notifications](img/notifications.png)
