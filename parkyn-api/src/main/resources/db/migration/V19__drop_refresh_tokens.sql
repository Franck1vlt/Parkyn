-- V19 : Contract final, étape 1. Les sessions vivent dans user_sessions (V9, V18).
--       La table refresh_tokens n'est plus lue ni écrite par le code.

-- supprimer la table refresh_tokens (son index idx_refresh_tokens_token part avec)
DROP TABLE refresh_tokens;
