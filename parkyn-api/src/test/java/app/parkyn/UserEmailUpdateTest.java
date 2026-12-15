package app.parkyn;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.parkyn.model.User;
import app.parkyn.repository.UserRepository;
import app.parkyn.security.JwtService;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Changement d'email par PATCH /users/{id} : l'unicité est globale (tous tenants), un email pris répond 409.
 * L'état est relu par JDBC ; les comptes et sessions sont créés sans passer par le code testé.
 */
@AutoConfigureMockMvc
@IntegrationTest
class UserEmailUpdateTest {

    private static final UUID TENANT_A = UUID.fromString("00000000-0000-0000-0000-00000000000a");
    private static final UUID TENANT_B = UUID.fromString("00000000-0000-0000-0000-00000000000b");
    // Phrase écrite en littéral : le test ne dépend pas de la constante de production
    private static final String EMAIL_TAKEN_MESSAGE = "Cette adresse email est déjà utilisée";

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

    private User adminA;
    private User agentA;
    private User driverA;
    private User otherDriverA;
    private User adminB;
    private User driverB;

    @BeforeEach
    void setUp() {
        jdbc.update(
                "INSERT INTO tenants (id, name) VALUES (?, ?), (?, ?)",
                TENANT_A,
                "Entreprise A",
                TENANT_B,
                "Entreprise B");
        TestUsers testUsers = new TestUsers(userRepository, jdbc, passwordEncoder);
        TestUsers testUsersA = testUsers.inTenant(TENANT_A);
        TestUsers testUsersB = testUsers.inTenant(TENANT_B);

        adminA = testUsersA.createWithoutPassword("admin@a.test", User.Role.ADMIN);
        agentA = testUsersA.createWithoutPassword("agent@a.test", User.Role.AGENT);
        driverA = testUsersA.createWithoutPassword("driver@a.test", User.Role.DRIVER);
        otherDriverA = testUsersA.createWithoutPassword("driver2@a.test", User.Role.DRIVER);
        adminB = testUsersB.createWithoutPassword("admin@b.test", User.Role.ADMIN);
        driverB = testUsersB.createWithoutPassword("driver@b.test", User.Role.DRIVER);
    }

    // --- Email déjà pris : 409 ---

    @Test
    void emailTakenInSameTenantAnswersConflict() throws Exception {
        String before = snapshotOfUsers();

        patchAs(adminA, driverA.getId(), "{\"email\":\"driver2@a.test\"}")
                .andExpect(status().isConflict())
                .andExpect(content().string(EMAIL_TAKEN_MESSAGE));

        assertEquals(before, snapshotOfUsers());
        assertEquals("driver@a.test", emailOf(driverA.getId()));
    }

    @Test
    void emailTakenInOtherTenantAnswersSameConflict() throws Exception {
        String before = snapshotOfUsers();

        String sameTenantBody = patchAs(adminA, driverA.getId(), "{\"email\":\"driver2@a.test\"}")
                .andExpect(status().isConflict())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String otherTenantBody = patchAs(adminA, driverA.getId(), "{\"email\":\"driver@b.test\"}")
                .andExpect(status().isConflict())
                .andExpect(content().string(EMAIL_TAKEN_MESSAGE))
                .andReturn()
                .getResponse()
                .getContentAsString();

        // Le propriétaire de l'email (chez A ou chez B) ne se devine pas à la réponse
        assertEquals(sameTenantBody, otherTenantBody);
        assertEquals(before, snapshotOfUsers());
    }

    @Test
    void emailTakenWithOtherCaseAnswersConflict() throws Exception {
        String before = snapshotOfUsers();

        patchAs(adminA, agentA.getId(), "{\"email\":\"DRIVER@A.TEST\"}")
                .andExpect(status().isConflict())
                .andExpect(content().string(EMAIL_TAKEN_MESSAGE));

        assertEquals(before, snapshotOfUsers());
    }

    @Test
    void conflictChangesNothingInDatabase() throws Exception {
        new TestSessions(jdbc).create(driverA);
        String before = snapshotOfUsers();

        patchAs(
                        adminA,
                        driverA.getId(),
                        "{\"firstname\":\"Pirate\",\"role\":\"AGENT\",\"active\":false,\"email\":\"driver2@a.test\"}")
                .andExpect(status().isConflict())
                .andExpect(content().string(EMAIL_TAKEN_MESSAGE));

        assertEquals(before, snapshotOfUsers());
        assertEquals("ACTIVE", statusOf(driverA.getId()));
        assertEquals("Test", firstNameOf(driverA.getId()));
        assertEquals(1, activeSessionsOf(driverA.getId()));
    }

    @Test
    void emailOfDisabledAccountAnswersConflict() throws Exception {
        jdbc.update("UPDATE users SET status = 'DISABLED', is_active = FALSE WHERE id = ?", otherDriverA.getId());
        String before = snapshotOfUsers();

        patchAs(adminA, driverA.getId(), "{\"email\":\"driver2@a.test\"}")
                .andExpect(status().isConflict())
                .andExpect(content().string(EMAIL_TAKEN_MESSAGE));

        assertEquals(before, snapshotOfUsers());
    }

    // --- Cas qui ne sont pas des conflits ---

    @Test
    void sameEmailIsNotAConflict() throws Exception {
        patchAs(adminA, driverA.getId(), "{\"firstname\":\"Nouveau\",\"email\":\"driver@a.test\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("driver@a.test"));

        assertEquals("driver@a.test", emailOf(driverA.getId()));
        assertEquals("Nouveau", firstNameOf(driverA.getId()));
    }

    @Test
    void sameEmailInOtherCaseIsNotAConflict() throws Exception {
        patchAs(adminA, driverA.getId(), "{\"email\":\"DRIVER@A.TEST\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("driver@a.test"));

        assertEquals("driver@a.test", emailOf(driverA.getId()));
    }

    @Test
    void freeEmailIsUpdated() throws Exception {
        patchAs(adminA, driverA.getId(), "{\"email\":\"Free@A.test\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("free@a.test"));

        assertEquals("free@a.test", emailOf(driverA.getId()));
        assertEquals(0, countUsersWithEmail("driver@a.test"));
    }

    // --- Refus d'accès et tenant : plus prioritaires que le conflit ---

    @Test
    void policyDenialComesBeforeEmailConflict() throws Exception {
        String before = snapshotOfUsers();

        // Un agent ne gère pas un administrateur : 403, même si l'email demandé est pris
        patchAs(agentA, adminA.getId(), "{\"email\":\"driver2@a.test\"}").andExpect(status().isForbidden());

        assertEquals(before, snapshotOfUsers());
    }

    @Test
    void driverWithoutPermissionGets403NotConflict() throws Exception {
        String before = snapshotOfUsers();

        patchAs(driverA, otherDriverA.getId(), "{\"email\":\"admin@a.test\"}").andExpect(status().isForbidden());

        assertEquals(before, snapshotOfUsers());
    }

    @Test
    void otherTenantTargetAnswersNotFoundBeforeConflict() throws Exception {
        String before = snapshotOfUsers();

        String otherTenantBody = patchAs(adminB, driverA.getId(), "{\"email\":\"driver2@a.test\"}")
                .andExpect(status().isNotFound())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String unknownIdBody = patchAs(adminB, UUID.randomUUID(), "{\"email\":\"driver2@a.test\"}")
                .andExpect(status().isNotFound())
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertEquals(unknownIdBody, otherTenantBody);
        assertFalse(otherTenantBody.contains(EMAIL_TAKEN_MESSAGE));
        assertEquals(before, snapshotOfUsers());
    }

    // --- Validation : 400 ---

    @ParameterizedTest(name = "[{0}]")
    @ValueSource(strings = {"", "   "})
    void blankEmailIsRejected(String email) throws Exception {
        String before = snapshotOfUsers();

        patchAs(adminA, driverA.getId(), "{\"email\":\"" + email + "\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.email").isNotEmpty());

        assertEquals(before, snapshotOfUsers());
    }

    @ParameterizedTest(name = "[{0}]")
    @ValueSource(strings = {"pas-un-email", " free@a.test "})
    void invalidEmailIsRejected(String email) throws Exception {
        String before = snapshotOfUsers();

        patchAs(adminA, driverA.getId(), "{\"email\":\"" + email + "\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.email").isNotEmpty());

        assertEquals(before, snapshotOfUsers());
    }

    // Champ absent ou null : l'email n'est pas modifié (les autres champs le sont)
    @ParameterizedTest(name = "{0}")
    @ValueSource(strings = {"{\"firstname\":\"Nouveau\"}", "{\"firstname\":\"Nouveau\",\"email\":null}"})
    void absentOrNullEmailLeavesEmailUnchanged(String body) throws Exception {
        patchAs(adminA, driverA.getId(), body)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("driver@a.test"));

        assertEquals("driver@a.test", emailOf(driverA.getId()));
        assertEquals("Nouveau", firstNameOf(driverA.getId()));
    }

    // --- Outils ---

    private ResultActions patchAs(User actor, UUID userId, String json) throws Exception {
        return mockMvc.perform(patch("/api/v1/users/" + userId)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + jwtService.generateToken(actor))
                .contentType(MediaType.APPLICATION_JSON)
                .content(json));
    }

    // État de tous les comptes (tous tenants), rôles compris
    private String snapshotOfUsers() {
        return jdbc.queryForList("SELECT u.id, u.tenant_id, u.email, u.first_name, u.last_name, u.status, u.is_active, "
                        + "(SELECT string_agg(r.name, ',') FROM user_roles ur JOIN roles r ON r.id = ur.role_id "
                        + "WHERE ur.user_id = u.id) AS roles "
                        + "FROM users u ORDER BY u.email")
                .toString();
    }

    private String emailOf(UUID userId) {
        return jdbc.queryForObject("SELECT email FROM users WHERE id = ?", String.class, userId);
    }

    private String firstNameOf(UUID userId) {
        return jdbc.queryForObject("SELECT first_name FROM users WHERE id = ?", String.class, userId);
    }

    private String statusOf(UUID userId) {
        return jdbc.queryForObject("SELECT status FROM users WHERE id = ?", String.class, userId);
    }

    private int countUsersWithEmail(String email) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE email = ?", Integer.class, email);
    }

    private int activeSessionsOf(UUID userId) {
        return jdbc.queryForObject(
                "SELECT COUNT(*) FROM user_sessions WHERE user_id = ? AND revoked_at IS NULL", Integer.class, userId);
    }
}
