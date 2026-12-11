-- V21 : Contract final, étape 3. L'unicité de l'email est portée par idx_users_email_lower (V7, sur lower(email)).
--       La contrainte UNIQUE d'origine (V1) fait doublon.

ALTER TABLE users DROP CONSTRAINT users_email_key;
