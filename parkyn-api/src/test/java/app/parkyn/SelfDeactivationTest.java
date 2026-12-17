package app.parkyn;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.parkyn.model.User;
import app.parkyn.repository.UserRepository;
import app.parkyn.security.JwtService;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Auto-désactivation : personne ne peut désactiver son propre compte (DELETE ou PATCH active:false), refus 409.
 * Les sessions sont créées en SQL ; l'état est relu par JDBC.
 */
@AutoConfigureMockMvc
@IntegrationTest
class SelfDeactivationTest {

    private static final UUID TENANT_A = UUID.fromString("00000000-0000-0000-0000-00000000000a");
    private static final UUID TENANT_B = UUID.fromString("00000000-0000-0000-0000-00000000000b");
    // Phrase écrite en littéral : le test ne dépend pas de la constante de production
    private static final String SELF_DEACTIVATION_MESSAGE = "Vous ne pouvez pas désactiver votre propre compte";

    @Autowired
    MockMvc mockMvc;

    @Autowired
    UserRepository userRepository;

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    PasswordEncoder passwordEncoder;

    @Autowired
    JwtService jwtService;

    private TestUsers testUsersA;
    private TestUsers testUsersB;

    @BeforeEach
    void setUp() {
        jdbc.update(
                "INSERT INTO tenants (id, name) VALUES (?, ?), (?, ?)",
                TENANT_A,
                "Entreprise A",
                TENANT_B,
                "Entreprise B");
        TestUsers testUsers = new TestUsers(userRepository, jdbc, passwordEncoder);
        testUsersA = testUsers.inTenant(TENANT_A);
        testUsersB = testUsers.inTenant(TENANT_B);
    }

    // --- Auto-désactivation refusée ---

    @Test
    void adminCannotDeleteOwnAccount() throws Exception {
        User admin = testUsersA.createWithoutPassword("admin@a.test", User.Role.ADMIN);
        // Un autre admin actif : le refus ne peut venir que de la règle d'auto-désactivation
        testUsersA.createWithoutPassword("admin2@a.test", User.Role.ADMIN);
        new TestSessions(jdbc).create(admin);

        deleteAs(admin, admin.getId())
                .andExpect(status().isConflict())
                .andExpect(content().string(SELF_DEACTIVATION_MESSAGE));

        assertEquals("ACTIVE", statusOf(admin.getId()));
        assertEquals(1, activeSessionsOf(admin.getId()));
    }

    @Test
    void adminCannotDeactivateItselfByUpdate() throws Exception {
        User admin = testUsersA.createWithoutPassword("admin@a.test", User.Role.ADMIN);
        testUsersA.createWithoutPassword("admin2@a.test", User.Role.ADMIN);
        new TestSessions(jdbc).create(admin);

        patchAs(admin, admin.getId(), "{\"active\":false}")
                .andExpect(status().isConflict())
                .andExpect(content().string(SELF_DEACTIVATION_MESSAGE));

        assertEquals("ACTIVE", statusOf(admin.getId()));
        assertEquals(1, activeSessionsOf(admin.getId()));
    }

    @Test
    void soleAdminSelfDeleteGetsSelfDeactivationMessage() throws Exception {
        User admin = testUsersA.createWithoutPassword("admin@a.test", User.Role.ADMIN);

        // Seul admin du tenant : la règle d'auto-désactivation passe avant celle du dernier admin
        deleteAs(admin, admin.getId())
                .andExpect(status().isConflict())
                .andExpect(content().string(SELF_DEACTIVATION_MESSAGE));

        assertEquals("ACTIVE", statusOf(admin.getId()));
    }

    // --- Garde-fous : comportements qui ne changent pas ---

    @Test
    void adminCanStillUpdateItsOwnProfile() throws Exception {
        User admin = testUsersA.createWithoutPassword("admin@a.test", User.Role.ADMIN);

        patchAs(admin, admin.getId(), "{\"firstname\":\"Nouveau\",\"active\":true}")
                .andExpect(status().isOk());

        assertEquals(
                "Nouveau",
                jdbc.queryForObject("SELECT first_name FROM users WHERE id = ?", String.class, admin.getId()));
        assertEquals("ACTIVE", statusOf(admin.getId()));
    }

    @Test
    void driverSelfDeleteIsForbiddenNotConflict() throws Exception {
        User driver = testUsersA.createWithoutPassword("driver@a.test", User.Role.DRIVER);

        deleteAs(driver, driver.getId()).andExpect(status().isForbidden());

        assertEquals("ACTIVE", statusOf(driver.getId()));
    }

    @Test
    void agentSelfDeleteIsForbiddenNotConflict() throws Exception {
        User agent = testUsersA.createWithoutPassword("agent@a.test", User.Role.AGENT);

        deleteAs(agent, agent.getId()).andExpect(status().isForbidden());

        assertEquals("ACTIVE", statusOf(agent.getId()));
    }

    // --- Tenant ---

    @Test
    void otherTenantUserStaysNotFoundNotConflict() throws Exception {
        User adminB = testUsersB.createWithoutPassword("admin@b.test", User.Role.ADMIN);
        User driverA = testUsersA.createWithoutPassword("driver@a.test", User.Role.DRIVER);
        new TestSessions(jdbc).create(driverA);

        String deleteBody = deleteAs(adminB, driverA.getId())
                .andExpect(status().isNotFound())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String patchBody = patchAs(adminB, driverA.getId(), "{\"active\":false}")
                .andExpect(status().isNotFound())
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertEquals(false, deleteBody.contains(SELF_DEACTIVATION_MESSAGE));
        assertEquals(false, patchBody.contains(SELF_DEACTIVATION_MESSAGE));
        assertEquals("ACTIVE", statusOf(driverA.getId()));
        assertEquals(1, activeSessionsOf(driverA.getId()));
    }

    // --- Outils ---

    private ResultActions deleteAs(User actor, UUID userId) throws Exception {
        return mockMvc.perform(delete("/api/v1/users/" + userId)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + jwtService.generateToken(actor)));
    }

    private ResultActions patchAs(User actor, UUID userId, String json) throws Exception {
        return mockMvc.perform(patch("/api/v1/users/" + userId)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + jwtService.generateToken(actor))
                .contentType(MediaType.APPLICATION_JSON)
                .content(json));
    }

    private String statusOf(UUID userId) {
        return jdbc.queryForObject("SELECT status FROM users WHERE id = ?", String.class, userId);
    }

    private int activeSessionsOf(UUID userId) {
        return jdbc.queryForObject(
                "SELECT COUNT(*) FROM user_sessions WHERE user_id = ? AND revoked_at IS NULL", Integer.class, userId);
    }
}
