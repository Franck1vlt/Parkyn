package app.parkyn.migration;

import static org.junit.jupiter.api.Assertions.assertEquals;

import app.parkyn.IntegrationTest;
import app.parkyn.tenant.Tenants;
import java.util.UUID;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * V22 sur des données existantes : la base de test est neuve, elle n'a aucun véhicule RESERVED.
 * Les migrations sont donc rejouées jusqu'à la V18 dans un schéma à part,
 * les données y sont insérées, puis les suivantes (dont la V22) sont appliquées.
 */
@IntegrationTest
class ContractMigrationTest {

    private static final String SCHEMA = "v22_check";

    @Autowired
    DataSource dataSource;

    @Autowired
    JdbcTemplate jdbc;

    @AfterEach
    void dropSchema() {
        jdbc.execute("DROP SCHEMA IF EXISTS " + SCHEMA + " CASCADE");
    }

    @Test
    void legacyReservedVehiclesBecomeAvailableBeforeContract() {
        migrateTo("18");
        UUID reserved = insertVehicle("AA-111-AA", "RESERVED");
        UUID inMaintenance = insertVehicle("BB-222-BB", "MAINTENANCE");

        migrateToLatest();

        assertEquals("AVAILABLE", statusOf(reserved));
        assertEquals("MAINTENANCE", statusOf(inMaintenance), "Les autres statuts ne doivent pas changer");
    }

    private void migrateTo(String version) {
        Flyway.configure()
                .dataSource(dataSource)
                .schemas(SCHEMA)
                .target(version)
                .load()
                .migrate();
    }

    // Toutes les migrations restantes, jusqu'à la dernière version
    private void migrateToLatest() {
        Flyway.configure().dataSource(dataSource).schemas(SCHEMA).load().migrate();
    }

    // tenant_id fourni tout de même (le tenant par défaut est créé par la V6)
    private UUID insertVehicle(String plate, String status) {
        return jdbc.queryForObject(
                "INSERT INTO " + SCHEMA + ".vehicles (tenant_id, plate_number, brand, model, status) "
                        + "VALUES (?, ?, 'Renault', 'Clio', ?) RETURNING id",
                UUID.class,
                Tenants.DEFAULT_ID,
                plate,
                status);
    }

    private String statusOf(UUID vehicleId) {
        return jdbc.queryForObject("SELECT status FROM " + SCHEMA + ".vehicles WHERE id = ?", String.class, vehicleId);
    }
}
