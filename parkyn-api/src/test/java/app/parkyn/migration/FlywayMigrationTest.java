package app.parkyn.migration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import app.parkyn.IntegrationTest;
import app.parkyn.tenant.Tenants;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationState;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

@IntegrationTest
class FlywayMigrationTest {

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    Flyway flyway;

    // Insère un utilisateur et renvoie son id (tenant et statut toujours fournis : plus de valeur par défaut)
    private UUID insertUser(String email, String status) {
        return jdbc.queryForObject(
                "INSERT INTO users (tenant_id, first_name, last_name, email, status) VALUES (?, ?, ?, ?, ?) RETURNING id",
                UUID.class,
                Tenants.DEFAULT_ID,
                "Test",
                "User",
                email,
                status);
    }

    private UUID insertUser(String email) {
        return insertUser(email, "ACTIVE");
    }

    @Test
    void allMigrationsAreApplied() {
        assertFalse(Arrays.stream(flyway.info().all())
                .anyMatch(m -> m.getState() == MigrationState.PENDING || m.getState() == MigrationState.FAILED));
    }

    @Test
    void referenceDataIsSeeded() {
        assertEquals(24, jdbc.queryForObject("SELECT COUNT(*) FROM permissions", Integer.class));
        assertEquals(3, jdbc.queryForObject("SELECT COUNT(*) FROM roles WHERE tenant_id IS NULL", Integer.class));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM tenants", Integer.class));
    }

    @Test
    void systemRolesHaveExpectedPermissionCounts() {
        String sql = "SELECT r.name, COUNT(rp.permission_id) AS permission_count "
                + "FROM roles r "
                + "JOIN role_permissions rp ON r.id = rp.role_id "
                + "WHERE r.tenant_id IS NULL "
                + "GROUP BY r.name";
        Map<String, Integer> permissionCounts = new HashMap<>();
        jdbc.queryForList(sql)
                .forEach(row -> permissionCounts.put(
                        (String) row.get("name"), ((Number) row.get("permission_count")).intValue()));

        assertEquals(19, permissionCounts.get("ADMIN"));
        assertEquals(15, permissionCounts.get("AGENT"));
        assertEquals(7, permissionCounts.get("DRIVER"));
    }

    @Test
    void invalidUserStatusIsRejected() {
        DataIntegrityViolationException error =
                assertThrows(DataIntegrityViolationException.class, () -> insertUser("test@parkyn.app", "FOO"));
        assertTrue(error.getMessage().contains("chk_users_status"), error.getMessage());
    }

    @Test
    void emailUniquenessIgnoresCase() {
        insertUser("Jean@parkyn.app");

        DataIntegrityViolationException error =
                assertThrows(DataIntegrityViolationException.class, () -> insertUser("jean@parkyn.app"));
        assertTrue(error.getMessage().contains("idx_users_email_lower"), error.getMessage());
    }

    @Test
    void duplicateSystemRoleIsRejected() {
        // ADMIN existe déjà (V6). L'insertion échoue, donc rien ne reste dans roles.
        assertThrows(
                DataIntegrityViolationException.class,
                () -> jdbc.update("INSERT INTO roles (tenant_id, name) VALUES (NULL, 'ADMIN')"));
    }

    @Test
    void expiredSessionIsRejected() {
        UUID userId = insertUser("test@parkyn.app");

        // tenant_id fourni (NOT NULL depuis V18) : seule la contrainte de dates peut refuser l'insertion
        DataIntegrityViolationException error = assertThrows(
                DataIntegrityViolationException.class,
                () -> jdbc.update(
                        "INSERT INTO user_sessions (tenant_id, user_id, refresh_token_hash, family_id, expires_at) "
                                + "VALUES (?, ?, ?, ?, NOW() - INTERVAL '1 day')",
                        Tenants.DEFAULT_ID,
                        userId,
                        "hash-de-test",
                        UUID.randomUUID()));
        assertTrue(error.getMessage().contains("chk_user_sessions_dates"), error.getMessage());
    }

    @Test
    void deletingUserDeletesItsRoles() {
        UUID userId = insertUser("bob@parkyn.app");
        UUID driverRoleId =
                jdbc.queryForObject("SELECT id FROM roles WHERE name = 'DRIVER' AND tenant_id IS NULL", UUID.class);
        jdbc.update("INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)", userId, driverRoleId);

        jdbc.update("DELETE FROM users WHERE id = ?", userId);

        assertEquals(
                0, jdbc.queryForObject("SELECT COUNT(*) FROM user_roles WHERE user_id = ?", Integer.class, userId));
    }

    @Test
    void deletingDriverWithReservationIsRefused() {
        UUID driverId = insertUser("bob@parkyn.app");

        UUID vehicleId = jdbc.queryForObject(
                "INSERT INTO vehicles (tenant_id, plate_number, brand, model) VALUES (?, ?, ?, ?) RETURNING id",
                UUID.class,
                Tenants.DEFAULT_ID,
                "AB-123-CD",
                "Renault",
                "Clio");

        jdbc.update(
                "INSERT INTO reservations (tenant_id, vehicle_id, driver_id, start_date, end_date, condition_before, mileage_start) "
                        + "VALUES (?, ?, ?, NOW() + INTERVAL '1 day', NOW() + INTERVAL '2 days', ?, ?)",
                Tenants.DEFAULT_ID,
                vehicleId,
                driverId,
                "GOOD",
                50000);

        // driver_id n'a pas de CASCADE : la suppression du conducteur est refusée pour garder l'historique
        assertThrows(
                DataIntegrityViolationException.class, () -> jdbc.update("DELETE FROM users WHERE id = ?", driverId));

        assertEquals(
                1,
                jdbc.queryForObject("SELECT COUNT(*) FROM reservations WHERE driver_id = ?", Integer.class, driverId));
    }

    // Filet de sécurité des demandes simultanées : la base refuse deux réservations qui se chevauchent
    @Test
    void overlappingReservationsOnSameVehicleAreRejected() {
        UUID driverId = insertUser("bob@parkyn.app");
        UUID vehicleId = insertVehicle("AB-123-CD");
        insertReservation(vehicleId, driverId, "1 day", "3 days");

        var error = assertThrows(
                DataIntegrityViolationException.class,
                () -> insertReservation(vehicleId, driverId, "2 days", "4 days"));
        assertTrue(error.getMostSpecificCause().getMessage().contains("reservations_no_overlap"));
    }

    @Test
    void adjacentReservationsAndOtherVehiclesAreAccepted() {
        UUID driverId = insertUser("bob@parkyn.app");
        UUID vehicleId = insertVehicle("AB-123-CD");
        UUID otherVehicleId = insertVehicle("EF-456-GH");
        insertReservation(vehicleId, driverId, "1 day", "2 days");

        insertReservation(vehicleId, driverId, "2 days", "3 days");
        insertReservation(otherVehicleId, driverId, "1 day", "2 days");

        assertEquals(3, jdbc.queryForObject("SELECT COUNT(*) FROM reservations", Integer.class));
    }

    // N2 : retournée en avance, une réservation ne bloque plus le reste de sa période
    @Test
    void earlyReturnedReservationFreesTheRestOfItsPeriod() {
        UUID driverId = insertUser("bob@parkyn.app");
        UUID vehicleId = insertVehicle("AB-123-CD");
        UUID first = insertReservation(vehicleId, driverId, "1 day", "3 days");
        jdbc.update("UPDATE reservations SET returned_at = NOW() + INTERVAL '2 days' WHERE id = ?", first);

        insertReservation(vehicleId, driverId, "2 days", "4 days");

        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM reservations", Integer.class));
    }

    // Une réservation annulée ne bloque plus son créneau
    @Test
    void cancelledReservationDoesNotBlockItsPeriod() {
        UUID driverId = insertUser("bob@parkyn.app");
        UUID vehicleId = insertVehicle("AB-123-CD");
        UUID cancelled = insertReservation(vehicleId, driverId, "1 day", "3 days");
        jdbc.update("UPDATE reservations SET cancelled_at = NOW() WHERE id = ?", cancelled);

        insertReservation(vehicleId, driverId, "2 days", "4 days");

        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM reservations", Integer.class));
    }

    @Test
    void cancellationNoticeIsAValidNotificationType() {
        UUID userId = insertUser("bob@parkyn.app");

        jdbc.update(
                "INSERT INTO notifications (tenant_id, user_id, type) VALUES (?, ?, 'RESERVATION_CANCELLED')",
                Tenants.DEFAULT_ID,
                userId);
        jdbc.update(
                "INSERT INTO notifications (tenant_id, user_id, type) VALUES (?, ?, 'RESERVATION_ON_HOLD')",
                Tenants.DEFAULT_ID,
                userId);

        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM notifications", Integer.class));
    }

    private UUID insertVehicle(String plate) {
        return jdbc.queryForObject(
                "INSERT INTO vehicles (tenant_id, plate_number, brand, model) VALUES (?, ?, 'Renault', 'Clio') RETURNING id",
                UUID.class,
                Tenants.DEFAULT_ID,
                plate);
    }

    private String insertVehicleWithStatus(String plate, String status) {
        return jdbc.queryForObject(
                "INSERT INTO vehicles (tenant_id, plate_number, brand, model, status) "
                        + "VALUES (?, ?, 'Renault', 'Clio', ?) RETURNING status",
                String.class,
                Tenants.DEFAULT_ID,
                plate,
                status);
    }

    // Période relative à maintenant : NOW() + start, NOW() + end (ex. "1 day")
    private UUID insertReservation(UUID vehicleId, UUID driverId, String start, String end) {
        return jdbc.queryForObject(
                "INSERT INTO reservations (tenant_id, vehicle_id, driver_id, start_date, end_date, condition_before, mileage_start) "
                        + "VALUES (?, ?, ?, NOW() + CAST(? AS INTERVAL), NOW() + CAST(? AS INTERVAL), 'GOOD', 50000) RETURNING id",
                UUID.class,
                Tenants.DEFAULT_ID,
                vehicleId,
                driverId,
                start,
                end);
    }

    @Test
    void usersTableHasNoLegacyRoleColumn() {
        Integer count = jdbc.queryForObject(
                "SELECT COUNT(*) FROM information_schema.columns "
                        + "WHERE table_name = 'users' AND column_name = 'role'",
                Integer.class);

        assertEquals(0, count, "La colonne users.role doit avoir été supprimée (Contract)");
    }

    // V19 : l'ancienne table des refresh tokens est remplacée par user_sessions
    @Test
    void legacyRefreshTokensTableIsDropped() {
        Integer count = jdbc.queryForObject(
                "SELECT COUNT(*) FROM information_schema.tables "
                        + "WHERE table_schema = current_schema() AND table_name = 'refresh_tokens'",
                Integer.class);

        assertEquals(0, count, "La table refresh_tokens doit avoir été supprimée (Contract)");
    }

    // V20 : plus de valeur par défaut, mais les colonnes restent obligatoires
    @ParameterizedTest
    @CsvSource({
        "users,status",
        "users,tenant_id",
        "vehicles,tenant_id",
        "reservations,tenant_id",
        "notifications,tenant_id"
    })
    void temporaryDefaultsAreDropped(String table, String column) {
        Map<String, Object> row = jdbc.queryForMap(
                "SELECT column_default, is_nullable FROM information_schema.columns "
                        + "WHERE table_schema = current_schema() AND table_name = ? AND column_name = ?",
                table,
                column);

        assertNull(row.get("column_default"), table + "." + column + " a encore une valeur par défaut");
        assertEquals("NO", row.get("is_nullable"), table + "." + column + " doit rester NOT NULL");
    }

    // Le reste de l'insertion est valide : seule l'absence de tenant_id peut la refuser
    @ParameterizedTest
    @ValueSource(strings = {"users", "vehicles", "reservations", "notifications"})
    void insertWithoutTenantIsRejected(String table) {
        UUID driverId = insertUser("bob@parkyn.app");
        UUID vehicleId = insertVehicle("AB-123-CD");

        DataIntegrityViolationException error = assertThrows(
                DataIntegrityViolationException.class, () -> insertWithoutTenant(table, driverId, vehicleId));
        assertTrue(error.getMessage().contains("tenant_id"), error.getMessage());
    }

    private void insertWithoutTenant(String table, UUID driverId, UUID vehicleId) {
        switch (table) {
            case "users" ->
                jdbc.update("INSERT INTO users (first_name, last_name, email, status) "
                        + "VALUES ('Test', 'User', 'other@parkyn.app', 'ACTIVE')");
            case "vehicles" ->
                jdbc.update(
                        "INSERT INTO vehicles (plate_number, brand, model) VALUES ('EF-456-GH', 'Renault', 'Clio')");
            case "reservations" ->
                jdbc.update(
                        "INSERT INTO reservations (vehicle_id, driver_id, start_date, end_date, condition_before, mileage_start) "
                                + "VALUES (?, ?, NOW() + INTERVAL '1 day', NOW() + INTERVAL '2 days', 'GOOD', 50000)",
                        vehicleId,
                        driverId);
            case "notifications" ->
                jdbc.update("INSERT INTO notifications (user_id, type) VALUES (?, 'NEW_RESERVATION')", driverId);
            default -> throw new IllegalArgumentException(table);
        }
    }

    @Test
    void userInsertWithoutStatusIsRejected() {
        DataIntegrityViolationException error = assertThrows(
                DataIntegrityViolationException.class,
                () -> jdbc.update(
                        "INSERT INTO users (tenant_id, first_name, last_name, email) VALUES (?, 'Test', 'User', 'nostatus@parkyn.app')",
                        Tenants.DEFAULT_ID));
        assertTrue(error.getMessage().contains("status"), error.getMessage());
    }

    // V21 : l'unicité de l'email ne repose plus que sur l'index insensible à la casse
    @Test
    void legacyEmailUniqueConstraintIsDropped() {
        Integer count = jdbc.queryForObject(
                "SELECT COUNT(*) FROM pg_constraint WHERE conrelid = 'users'::regclass AND conname = 'users_email_key'",
                Integer.class);

        assertEquals(0, count, "La contrainte users_email_key doit avoir été supprimée (Contract)");
    }

    @Test
    void emailUniquenessRestsOnLowerIndex() {
        List<String> definitions = jdbc.queryForList(
                "SELECT indexdef FROM pg_indexes "
                        + "WHERE schemaname = current_schema() AND tablename = 'users' AND indexname = 'idx_users_email_lower'",
                String.class);

        assertEquals(1, definitions.size(), "idx_users_email_lower doit exister");
        assertTrue(definitions.get(0).contains("UNIQUE"), definitions.get(0));
        assertTrue(definitions.get(0).contains("lower("), definitions.get(0));
    }

    // Doublon exact : c'est l'index insensible à la casse qui doit le refuser
    @Test
    void duplicateEmailIsRefusedByLowerIndex() {
        insertUser("jean@parkyn.app");

        DataIntegrityViolationException error =
                assertThrows(DataIntegrityViolationException.class, () -> insertUser("jean@parkyn.app"));
        assertTrue(error.getMessage().contains("idx_users_email_lower"), error.getMessage());
    }

    // V22 : RESERVED n'est plus stocké (calculé à partir des réservations)
    @Test
    void vehicleStatusCheckExcludesReserved() {
        List<String> definitions = jdbc.queryForList(
                "SELECT pg_get_constraintdef(oid) FROM pg_constraint "
                        + "WHERE conrelid = 'vehicles'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%status%'",
                String.class);

        assertEquals(
                1, definitions.size(), "Une seule contrainte CHECK doit porter sur vehicles.status : " + definitions);
        String definition = definitions.get(0);
        assertFalse(definition.contains("RESERVED"), definition);
        assertTrue(definition.contains("AVAILABLE"), definition);
        assertTrue(definition.contains("MAINTENANCE"), definition);
        assertTrue(definition.contains("RETIRED"), definition);
    }

    @Test
    void reservedStatusIsRefusedInSql() {
        DataIntegrityViolationException error = assertThrows(
                DataIntegrityViolationException.class, () -> insertVehicleWithStatus("AB-123-CD", "RESERVED"));
        assertTrue(error.getMessage().contains("vehicles_status_check"), error.getMessage());
    }

    @ParameterizedTest
    @ValueSource(strings = {"AVAILABLE", "MAINTENANCE", "RETIRED"})
    void storedVehicleStatusesAreStillAccepted(String status) {
        assertEquals(status, insertVehicleWithStatus("AB-123-CD", status));
    }
}
