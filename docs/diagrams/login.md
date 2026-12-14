# Séquence : login

```mermaid
sequenceDiagram
actor Navigateur
participant Angular
participant API as API Spring
participant BDD

    Navigateur->>Angular: Saisit email + mot de passe
    Angular->>API: POST /api/v1/auth/login
    API->>BDD: Recherche utilisateur par email
    BDD-->>API: User + password_hash + statut

    API->>API: Vérifie le mot de passe (DelegatingPasswordEncoder : BCrypt ou Argon2id)

    alt Utilisateur inconnu, mot de passe invalide ou compte non actif
        API-->>Angular: 401 Unauthorized (même réponse dans tous les cas)
        Angular-->>Navigateur: Affiche l'erreur
    else Authentification réussie
        opt Hash BCrypt (ancien format)
            API->>API: Re-hash du mot de passe saisi avec Argon2id
            API->>BDD: UPDATE password_hash
        end

        API->>API: Génère access token
        API->>API: Génère refresh token aléatoire
        API->>API: Hash le refresh token
        API->>BDD: INSERT user_sessions
        Note right of BDD: user_id<br/>refresh_token_hash<br/>expires_at<br/>created_at<br/>revoked_at = NULL

        API-->>Navigateur: Set-Cookie refresh_token
        Note right of Navigateur: HttpOnly<br/>Secure<br/>SameSite=Strict<br/>Path = /api/v1/auth<br/>Max-Age = durée du refresh token
        API-->>Navigateur: Set-Cookie XSRF-TOKEN
        Note right of Navigateur: Lisible par JavaScript (pas HttpOnly)<br/>Secure, SameSite=Strict, Path = /<br/>Angular le recopie dans X-XSRF-TOKEN au refresh

        API-->>Angular: 200 OK + access token (pas de refresh token dans le JSON)
        Angular->>Angular: Garde l'access token en mémoire (pas de localStorage)
        Angular-->>Navigateur: Session authentifiée
    end
```

## État de la mise en œuvre

- **Fait (C1) :** cookie `refresh_token` posé au login avec ces attributs, corps sans refresh token.
- **Fait (C2) :** cookie `XSRF-TOKEN` posé au login (`CsrfCookieFilter`). Le login lui-même n'est pas protégé par le CSRF : il exige un corps JSON (`415` sinon).
- **Fait (C3) :** le login crée une `user_session` (empreinte SHA-256 du token, nouvelle famille, user agent, IP via `ClientIpResolver`, tenant de l'utilisateur).
- **Fait (D1) :** Angular garde l'access token dans un signal et l'utilisateur courant en mémoire (rechargé par `GET /auth/me` après le login et au démarrage) ; plus rien dans `localStorage`. Les anciennes clés `parkyn_access_token`, `parkyn_refresh_token` et `parkyn_user` sont supprimées une à une à la construction d'`AuthService`.
- **Fait (verrou du login, 2026-12-14) :** côté Angular, un seul envoi par tentative : le bouton est désactivé (« Connexion… ») pendant toute la chaîne `POST /auth/login` puis `GET /auth/me`, libéré dans tous les cas. Si `GET /auth/me` échoue (0 ou 5xx) après un login réussi, Angular appelle `POST /auth/logout` (sans second toast) pour révoquer la session serveur, puis revient sur `/login`. Le front ne protège pas contre deux onglets ou un script : le plafond de sessions par utilisateur est côté API.
