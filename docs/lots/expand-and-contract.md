# Plan Expand and Contract du lot 1a

Document rédigé a posteriori (2026-12-17) à partir de l'historique des migrations Flyway V5 à V22.

## Principe

Une évolution de schéma se fait en trois temps, pour que le code déployé reste compatible avec la base à chaque étape :

1. **Expand** : ajouter la nouvelle structure (colonne nullable, table, index) sans rien retirer.
2. **Backfill** : remplir les données existantes, puis poser les contraintes (`NOT NULL`, clés étrangères, `CHECK`).
3. **Contract** : une fois que le code ne lit ni n'écrit plus l'ancienne structure, la supprimer.

Règle du projet (invariant 5) : une migration déjà appliquée ou commitée sur `main` ne se modifie jamais. Chaque étape est une nouvelle migration. Les migrations Contract exigent l'accord explicite de Franck.

## Ce qui a été fait

### Rôles à permissions (ADR-0002)

| Étape | Migration | Contenu |
| ----- | --------- | ------- |
| Expand | V5 | Tables RBAC (rôles, permissions, `user_roles`) |
| Expand | V6 | Tenant par défaut et catalogue de permissions |
| Expand + Backfill | V7 | `users.status` et `users.tenant_id` (nullables, remplis, puis `NOT NULL`), `user_roles` remplie depuis `users.role`, index unique sur `lower(email)` |
| Expand + Backfill | V8 | `tenant_id` sur `vehicles`, `reservations`, `notifications`, colonnes d'audit sur `reservations` |
| Contract (partiel) | V13 | `users.role` supprimée : le rôle n'est plus lu que dans `user_roles` |

### Sessions (cookies HttpOnly, rotation des refresh tokens)

| Étape | Migration | Contenu |
| ----- | --------- | ------- |
| Expand | V9 | `verification_tokens` et `user_sessions` (jetons stockés hachés) |
| Expand | V18 | `tenant_id` sur `user_sessions` (table encore vide : `NOT NULL` direct, sans backfill) |
| Contract | V19 | Table `refresh_tokens` supprimée, remplacée par `user_sessions` |

### Contract final

| Migration | Contenu |
| --------- | ------- |
| V20 | `DEFAULT` temporaires de V7 et V8 retirés (`status`, `tenant_id`) : le code renseigne ces valeurs, `NOT NULL` est conservé |
| V21 | Ancien `UNIQUE` sur `users.email` supprimé, remplacé par `idx_users_email_lower` |
| V22 | `RESERVED` n'est plus stocké pour un véhicule (V14 calcule la disponibilité par période) : contrainte `vehicles_status_check` resserrée |

### Autres évolutions de la période (sans Contract)

V10 (normalisation des emails existants), V11 et V12 (permissions des agents), V14 à V17 (disponibilité par période, annulation, avis de véhicule non rendu, remise des clés).

## Ce qui reste

- **`users.is_active`** : la colonne est encore dans la base (V1) et mappée dans `User.java`, et `UserResponse` l'expose. Elle est remplacée par `users.status` depuis V7. La supprimer demande de retirer d'abord le code qui la lit, puis une migration Contract avec l'accord de Franck. À planifier : lot 1b ou plus tard.

## Pour la suite (lot 1b et au-delà)

- Toute nouvelle colonne de table métier : Expand en nullable, Backfill, puis contraintes, jamais `NOT NULL` direct sur une table non vide.
- Tables du lot 1b (secret TOTP chiffré, codes de secours, journal de sécurité) : nouvelles tables, donc Expand seul. Elles portent un `tenant_id` dès la création (invariant 1).
- Un `DEFAULT` posé pour migrer des données est retiré dans une migration Contract à part, une fois le code à jour.
