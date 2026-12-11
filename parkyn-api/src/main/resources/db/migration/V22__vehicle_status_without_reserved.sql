-- V22 : Contract final, étape 4. RESERVED n'est plus stocké : la disponibilité se calcule par période (V14).
--       Les véhicules encore marqués RESERVED redeviennent AVAILABLE avant de resserrer la contrainte.

UPDATE vehicles SET status = 'AVAILABLE' WHERE status = 'RESERVED';

ALTER TABLE vehicles DROP CONSTRAINT vehicles_status_check;
ALTER TABLE vehicles ADD CONSTRAINT vehicles_status_check
    CHECK (status IN ('AVAILABLE','MAINTENANCE','RETIRED'));
