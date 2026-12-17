-- V20 : Contract final, étape 2. Les DEFAULT posés par V7 et V8 pour la migration des données existantes sont retirés.
--       Le code renseigne le statut et le tenant ; NOT NULL est conservé.

ALTER TABLE users         ALTER COLUMN status    DROP DEFAULT;
ALTER TABLE users         ALTER COLUMN tenant_id DROP DEFAULT;
ALTER TABLE vehicles      ALTER COLUMN tenant_id DROP DEFAULT;
ALTER TABLE reservations  ALTER COLUMN tenant_id DROP DEFAULT;
ALTER TABLE notifications ALTER COLUMN tenant_id DROP DEFAULT;
