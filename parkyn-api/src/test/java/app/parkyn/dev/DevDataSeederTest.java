package app.parkyn.dev;

import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.parkyn.IntegrationTest;
import app.parkyn.TestUsers;
import app.parkyn.dto.LoginRequest;
import app.parkyn.dto.LoginResponse;
import app.parkyn.model.User;
import app.parkyn.repository.UserRepository;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

// Le profil "test" (propriétés de test) se combine avec "dev" (le seeder n'existe qu'avec lui)
@AutoConfigureMockMvc
@IntegrationTest
@ActiveProfiles({"test", "dev"})
@TestPropertySource(properties = "parkyn.dev-seed.password=" + DevDataSeederTest.PASSWORD)
@ExtendWith(OutputCaptureExtension.class)
public class DevDataSeederTest {

    static final String PASSWORD = "Seed-Dev-Pwd-2026";

    private static final UUID RENT_ID = UUID.fromString("00000000-0000-0000-0000-000000000d01");
    private static final UUID LOGISTICS_ID = UUID.fromString("00000000-0000-0000-0000-000000000d02");
    private static final String RENT_DOMAIN = "rent.parkyn.test";
    private static final String LOGISTICS_DOMAIN = "logistics.parkyn.test";

    // Plaques attendues : uniques sur toute la base (V2), donc différentes d'un tenant à l'autre
    private static final List<String> RENT_PLATES = List.of("RE-101-NT", "RE-102-NT", "RE-103-NT", "RE-104-NT");
    private static final List<String> LOGISTICS_PLATES = List.of("LG-201-TC", "LG-202-TC", "LG-203-TC");

    private static final int SEED_VEHICLES = 7;
    // Une réservation par statut utile et par tenant : à venir, en cours, terminée, annulée
    private static final int RESERVATIONS_PER_TENANT = 4;

    @Autowired
    DevDataSeeder seeder;

    @Autowired
    MockMvc mockMvc;

    @Autowired
    ObjectMapper objectMapper;

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    UserRepository userRepository;

    @Autowired
    PasswordEncoder passwordEncoder;

    @Test
    public void seedsTwoTenantsWithAdminAgentDriver() throws Exception {
        seeder.run();

        assertEquals("Parkyn Rent", tenantName(RENT_ID));
        assertEquals("Parkyn Logistics", tenantName(LOGISTICS_ID));
        assertSystemRolesAndRolesManage(RENT_ID, RENT_DOMAIN);
        assertSystemRolesAndRolesManage(LOGISTICS_ID, LOGISTICS_DOMAIN);

        // Pas de rôle propre à un tenant : seuls les rôles système sont attribués
        assertEquals(0, count("SELECT COUNT(*) FROM roles WHERE tenant_id IN (?, ?)", RENT_ID, LOGISTICS_ID));
        assertEquals(6, count("SELECT COUNT(*) FROM users WHERE tenant_id IN (?, ?)", RENT_ID, LOGISTICS_ID));
    }

    @Test
    public void seededAccountsAreActiveVerifiedAndHashed() throws Exception {
        seeder.run();

        // Sans ce garde-fou, une base vide passerait toutes les vérifications suivantes
        assertEquals(6, count("SELECT COUNT(*) FROM users WHERE tenant_id IN (?, ?)", RENT_ID, LOGISTICS_ID));

        for (Map<String, Object> account : jdbc.queryForList(
                "SELECT email, status, is_active, hashed_pwd FROM users WHERE tenant_id IN (?, ?)",
                RENT_ID,
                LOGISTICS_ID)) {
            String email = (String) account.get("email");
            assertEquals(email.toLowerCase(), email, "L'email doit être en minuscules");
            assertEquals("ACTIVE", account.get("status"), email);
            assertEquals(true, account.get("is_active"), email);

            String hash = (String) account.get("hashed_pwd");
            assertTrue(hash.startsWith("{argon2}"), "Hash Argon2id attendu pour " + email);
            assertNotEquals(PASSWORD, hash, email);
        }

        // Comptes déjà vérifiés : aucun jeton de vérification d'email n'est créé
        assertEquals(0, count("SELECT COUNT(*) FROM verification_tokens"));
    }

    @Test
    public void seededAccountsCanLogInWithConfiguredPassword() throws Exception {
        seeder.run();

        for (String email : seedEmails()) {
            String body = login(email, PASSWORD)
                    .andExpect(status().isOk())
                    .andReturn()
                    .getResponse()
                    .getContentAsString();
            String accessToken =
                    objectMapper.readValue(body, LoginResponse.class).accessToken();
            assertTrue(accessToken != null && !accessToken.isBlank(), "Jeton d'accès attendu pour " + email);
        }

        // Un mot de passe valide en forme mais faux reste refusé
        login("admin@" + RENT_DOMAIN, PASSWORD + "-wrong").andExpect(status().isUnauthorized());
    }

    @Test
    public void vehiclesAndReservationsStayInTheirTenant() throws Exception {
        seeder.run();

        // Effectifs attendus : sans eux, les contrôles de cohérence ci-dessous passeraient sur des tables vides
        assertEquals(RENT_PLATES.size(), count("SELECT COUNT(*) FROM vehicles WHERE tenant_id = ?", RENT_ID));
        assertEquals(LOGISTICS_PLATES.size(), count("SELECT COUNT(*) FROM vehicles WHERE tenant_id = ?", LOGISTICS_ID));
        assertEquals(RESERVATIONS_PER_TENANT, count("SELECT COUNT(*) FROM reservations WHERE tenant_id = ?", RENT_ID));
        assertEquals(
                RESERVATIONS_PER_TENANT, count("SELECT COUNT(*) FROM reservations WHERE tenant_id = ?", LOGISTICS_ID));

        // Plaques propres à chaque tenant, donc distinctes entre tenants
        assertEquals(sorted(RENT_PLATES), plates(RENT_ID));
        assertEquals(sorted(LOGISTICS_PLATES), plates(LOGISTICS_ID));

        // Un véhicule en maintenance par tenant
        assertEquals(1, count("SELECT COUNT(*) FROM vehicles WHERE tenant_id = ? AND status = 'MAINTENANCE'", RENT_ID));
        assertEquals(
                1, count("SELECT COUNT(*) FROM vehicles WHERE tenant_id = ? AND status = 'MAINTENANCE'", LOGISTICS_ID));

        // Véhicule, conducteur et agent de chaque réservation appartiennent au tenant de la réservation
        assertEquals(
                0,
                count("SELECT COUNT(*) FROM reservations r "
                        + "JOIN vehicles v ON v.id = r.vehicle_id "
                        + "JOIN users d ON d.id = r.driver_id "
                        + "LEFT JOIN users a ON a.id = r.agent_id "
                        + "WHERE r.tenant_id <> v.tenant_id OR r.tenant_id <> d.tenant_id "
                        + "OR (a.id IS NOT NULL AND r.tenant_id <> a.tenant_id)"));

        // Les quatre statuts utiles existent dans chaque tenant
        for (UUID tenantId : List.of(RENT_ID, LOGISTICS_ID)) {
            assertEquals(
                    1,
                    count(
                            "SELECT COUNT(*) FROM reservations WHERE tenant_id = ? " + "AND cancelled_at IS NOT NULL",
                            tenantId),
                    "annulée");
            assertEquals(
                    1,
                    count(
                            "SELECT COUNT(*) FROM reservations WHERE tenant_id = ? "
                                    + "AND cancelled_at IS NULL AND returned_at IS NOT NULL",
                            tenantId),
                    "terminée");
            assertEquals(
                    1,
                    count(
                            "SELECT COUNT(*) FROM reservations WHERE tenant_id = ? "
                                    + "AND cancelled_at IS NULL AND returned_at IS NULL AND handed_over_at IS NOT NULL",
                            tenantId),
                    "en cours");
            assertEquals(
                    1,
                    count(
                            "SELECT COUNT(*) FROM reservations WHERE tenant_id = ? "
                                    + "AND cancelled_at IS NULL AND returned_at IS NULL AND handed_over_at IS NULL "
                                    + "AND start_date > NOW()",
                            tenantId),
                    "à venir");
        }
    }

    @Test
    public void adminSeesOnlyItsOwnTenantVehicles() throws Exception {
        seeder.run();

        assertAdminSeesOnly("admin@" + RENT_DOMAIN, RENT_PLATES);
        assertAdminSeesOnly("admin@" + LOGISTICS_DOMAIN, LOGISTICS_PLATES);
    }

    @Test
    public void secondRunCreatesNoDuplicates() throws Exception {
        seeder.run();

        // Effectifs attendus après le premier passage, avant de comparer avec le second
        assertEquals(6, count("SELECT COUNT(*) FROM users WHERE tenant_id IN (?, ?)", RENT_ID, LOGISTICS_ID));
        assertEquals(2, count("SELECT COUNT(*) FROM tenants WHERE id IN (?, ?)", RENT_ID, LOGISTICS_ID));
        assertEquals(6, count("SELECT COUNT(*) FROM user_roles"));
        assertEquals(SEED_VEHICLES, count("SELECT COUNT(*) FROM vehicles"));
        assertEquals(2 * RESERVATIONS_PER_TENANT, count("SELECT COUNT(*) FROM reservations"));
        List<String> snapshot = snapshot();

        seeder.run();

        assertEquals(6, count("SELECT COUNT(*) FROM users"));
        assertEquals(2, count("SELECT COUNT(*) FROM tenants WHERE id IN (?, ?)", RENT_ID, LOGISTICS_ID));
        assertEquals(6, count("SELECT COUNT(*) FROM user_roles"));
        assertEquals(SEED_VEHICLES, count("SELECT COUNT(*) FROM vehicles"));
        assertEquals(2 * RESERVATIONS_PER_TENANT, count("SELECT COUNT(*) FROM reservations"));
        // Mêmes identifiants et mêmes hash : rien n'a été recréé ni écrasé
        assertEquals(snapshot, snapshot());
    }

    @Test
    public void existingNonSeedUserIsLeftUntouched() throws Exception {
        User existing = new TestUsers(userRepository, jdbc, passwordEncoder)
                .create("existing.admin@parkyn.app", "Existing-Pwd-123", User.Role.ADMIN);
        Map<String, Object> before = userRow(existing.getId());

        seeder.run();

        // Les comptes du seed sont bien créés à côté du compte existant
        assertEquals(6, count("SELECT COUNT(*) FROM users WHERE tenant_id IN (?, ?)", RENT_ID, LOGISTICS_ID));
        assertEquals(7, count("SELECT COUNT(*) FROM users"));

        // Le compte existant n'est ni modifié ni supprimé
        assertEquals(before, userRow(existing.getId()));
        assertEquals(1, count("SELECT COUNT(*) FROM user_roles WHERE user_id = ?", existing.getId()));
    }

    @Test
    public void passwordNeverAppearsInLogs(CapturedOutput output) throws Exception {
        seeder.run();

        // Le seed a bien tourné : sans cela, l'absence du mot de passe ne prouverait rien
        assertEquals(6, count("SELECT COUNT(*) FROM users WHERE tenant_id IN (?, ?)", RENT_ID, LOGISTICS_ID));

        assertFalse(output.getAll().contains(PASSWORD), "Le mot de passe configuré ne doit jamais être journalisé");
    }

    // --- Aides ---

    private static List<String> seedEmails() {
        return List.of(
                "admin@" + RENT_DOMAIN,
                "agent@" + RENT_DOMAIN,
                "driver@" + RENT_DOMAIN,
                "admin@" + LOGISTICS_DOMAIN,
                "agent@" + LOGISTICS_DOMAIN,
                "driver@" + LOGISTICS_DOMAIN);
    }

    private org.springframework.test.web.servlet.ResultActions login(String email, String password) throws Exception {
        return mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new LoginRequest(email, password)))
                .accept(MediaType.APPLICATION_JSON));
    }

    private void assertAdminSeesOnly(String adminEmail, List<String> expectedPlates) throws Exception {
        String body = login(adminEmail, PASSWORD)
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String token = objectMapper.readValue(body, LoginResponse.class).accessToken();

        mockMvc.perform(get("/api/v1/vehicles")
                        .header("Authorization", "Bearer " + token)
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.page.totalElements").value(expectedPlates.size()))
                .andExpect(jsonPath("$.content[*].plateNumber", containsInAnyOrder(expectedPlates.toArray())));
    }

    private void assertSystemRolesAndRolesManage(UUID tenantId, String domain) {
        assertEquals(List.of("ADMIN"), systemRolesOf("admin@" + domain, tenantId));
        assertEquals(List.of("AGENT"), systemRolesOf("agent@" + domain, tenantId));
        assertEquals(List.of("DRIVER"), systemRolesOf("driver@" + domain, tenantId));

        // L'ADMIN du tenant, actif, détient roles:manage par son rôle système
        assertEquals(
                1,
                count(
                        "SELECT COUNT(*) FROM users u "
                                + "JOIN user_roles ur ON ur.user_id = u.id "
                                + "JOIN role_permissions rp ON rp.role_id = ur.role_id "
                                + "JOIN permissions p ON p.id = rp.permission_id "
                                + "WHERE u.email = ? AND u.tenant_id = ? AND u.status = 'ACTIVE' AND p.code = 'roles:manage'",
                        "admin@" + domain,
                        tenantId));
    }

    // Rôles système (tenant_id NULL) du compte, à l'exclusion de tout autre rôle
    private List<String> systemRolesOf(String email, UUID tenantId) {
        return jdbc.queryForList(
                "SELECT r.name FROM users u "
                        + "JOIN user_roles ur ON ur.user_id = u.id "
                        + "JOIN roles r ON r.id = ur.role_id "
                        + "WHERE u.email = ? AND u.tenant_id = ? AND r.tenant_id IS NULL",
                String.class,
                email,
                tenantId);
    }

    private String tenantName(UUID tenantId) {
        List<String> names = jdbc.queryForList("SELECT name FROM tenants WHERE id = ?", String.class, tenantId);
        return names.isEmpty() ? null : names.get(0);
    }

    private List<String> plates(UUID tenantId) {
        return jdbc.queryForList(
                "SELECT plate_number FROM vehicles WHERE tenant_id = ? ORDER BY plate_number", String.class, tenantId);
    }

    private static List<String> sorted(List<String> values) {
        return values.stream().sorted().toList();
    }

    private Map<String, Object> userRow(UUID userId) {
        return jdbc.queryForMap(
                "SELECT id, tenant_id, email, first_name, last_name, hashed_pwd, status, is_active FROM users WHERE id = ?",
                userId);
    }

    // Identifiants et hash de toutes les lignes seed : deux instantanés égaux = rien recréé ni écrasé
    private List<String> snapshot() {
        return jdbc.queryForList(
                "SELECT 'u:' || id || ':' || hashed_pwd FROM users "
                        + "UNION ALL SELECT 'v:' || id || ':' || status FROM vehicles "
                        + "UNION ALL SELECT 'r:' || id || ':' || start_date FROM reservations "
                        + "UNION ALL SELECT 'ur:' || user_id || ':' || role_id FROM user_roles "
                        + "ORDER BY 1",
                String.class);
    }

    private int count(String sql, Object... args) {
        return jdbc.queryForObject(sql, Integer.class, args);
    }
}
