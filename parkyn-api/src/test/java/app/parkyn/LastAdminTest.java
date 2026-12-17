package app.parkyn;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.parkyn.model.User;
import app.parkyn.repository.UserRepository;
import app.parkyn.security.JwtService;
import java.util.List;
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
 * Dernier administrateur actif d'un tenant : il ne peut ni être désactivé ni perdre son rôle ADMIN (409).
 * Est administrateur tout utilisateur actif du tenant qui détient la permission roles:manage.
 */
@AutoConfigureMockMvc
@IntegrationTest
class LastAdminTest {

    private static final UUID TENANT_A = UUID.fromString("00000000-0000-0000-0000-00000000000a");
    private static final UUID TENANT_B = UUID.fromString("00000000-0000-0000-0000-00000000000b");
    // Phrase écrite en littéral : le test ne dépend pas de la constante de production
    private static final String LAST_ADMIN_MESSAGE =
            "Impossible : l'entreprise doit garder au moins un administrateur actif";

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

    // --- Le dernier admin ne perd pas son rôle ---

    @Test
    void soleAdminCannotLoseAdminRole() throws Exception {
        User admin = testUsersA.createWithoutPassword("admin@a.test", User.Role.ADMIN);

        patchAs(admin, admin.getId(), "{\"role\":\"DRIVER\"}")
                .andExpect(status().isConflict())
                .andExpect(content().string(LAST_ADMIN_MESSAGE));
        patchAs(admin, admin.getId(), "{\"role\":\"AGENT\"}")
                .andExpect(status().isConflict())
                .andExpect(content().string(LAST_ADMIN_MESSAGE));

        assertEquals(List.of("ADMIN"), roleNamesOf(admin.getId()));
        assertEquals("ACTIVE", statusOf(admin.getId()));
    }

    @Test
    void oneOfTwoAdminsCanLoseAdminRole() throws Exception {
        User admin = testUsersA.createWithoutPassword("admin@a.test", User.Role.ADMIN);
        User otherAdmin = testUsersA.createWithoutPassword("admin2@a.test", User.Role.ADMIN);

        patchAs(admin, admin.getId(), "{\"role\":\"DRIVER\"}").andExpect(status().isOk());

        assertEquals(List.of("DRIVER"), roleNamesOf(admin.getId()));
        assertEquals(List.of("ADMIN"), roleNamesOf(otherAdmin.getId()));
    }

    @Test
    void afterDisablingTheOtherAdminTheRemainingOneIsProtected() throws Exception {
        User adminA = testUsersA.createWithoutPassword("admin@a.test", User.Role.ADMIN);
        User adminB = testUsersA.createWithoutPassword("admin2@a.test", User.Role.ADMIN);

        deleteAs(adminA, adminB.getId()).andExpect(status().isNoContent());
        assertEquals("DISABLED", statusOf(adminB.getId()));

        patchAs(adminA, adminA.getId(), "{\"role\":\"DRIVER\"}")
                .andExpect(status().isConflict())
                .andExpect(content().string(LAST_ADMIN_MESSAGE));

        assertEquals(List.of("ADMIN"), roleNamesOf(adminA.getId()));
    }

    // --- Qui compte comme administrateur ---

    @Test
    void inactiveAdminDoesNotCount() throws Exception {
        User admin = testUsersA.createWithoutPassword("admin@a.test", User.Role.ADMIN);
        User disabledAdmin = testUsersA.createWithoutPassword("admin2@a.test", User.Role.ADMIN);
        jdbc.update("UPDATE users SET status = 'DISABLED' WHERE id = ?", disabledAdmin.getId());

        patchAs(admin, admin.getId(), "{\"role\":\"DRIVER\"}")
                .andExpect(status().isConflict())
                .andExpect(content().string(LAST_ADMIN_MESSAGE));

        assertEquals(List.of("ADMIN"), roleNamesOf(admin.getId()));
    }

    @Test
    void adminOfAnotherTenantDoesNotCount() throws Exception {
        User adminA = testUsersA.createWithoutPassword("admin@a.test", User.Role.ADMIN);
        User adminB = testUsersB.createWithoutPassword("admin@b.test", User.Role.ADMIN);

        patchAs(adminA, adminA.getId(), "{\"role\":\"DRIVER\"}")
                .andExpect(status().isConflict())
                .andExpect(content().string(LAST_ADMIN_MESSAGE));
        patchAs(adminB, adminB.getId(), "{\"role\":\"DRIVER\"}")
                .andExpect(status().isConflict())
                .andExpect(content().string(LAST_ADMIN_MESSAGE));

        assertEquals(List.of("ADMIN"), roleNamesOf(adminA.getId()));
        assertEquals(List.of("ADMIN"), roleNamesOf(adminB.getId()));
    }

    @Test
    void roleNamedAdminWithoutPermissionDoesNotCount() throws Exception {
        User admin = testUsersA.createWithoutPassword("admin@a.test", User.Role.ADMIN);
        User impostor = testUsersA.createWithoutPassword("impostor@a.test", User.Role.DRIVER);
        // Rôle du tenant nommé ADMIN, sans roles:manage : seul le nom le ferait passer pour admin
        UUID fakeAdminRole = createTenantRole(TENANT_A, "ADMIN", "dashboard:read:all");
        giveRole(impostor.getId(), fakeAdminRole);

        patchAs(admin, admin.getId(), "{\"role\":\"DRIVER\"}")
                .andExpect(status().isConflict())
                .andExpect(content().string(LAST_ADMIN_MESSAGE));

        assertEquals(List.of("ADMIN"), roleNamesOf(admin.getId()));
    }

    @Test
    void roleWithAdminPermissionCounts() throws Exception {
        User admin = testUsersA.createWithoutPassword("admin@a.test", User.Role.ADMIN);
        User manager = testUsersA.createWithoutPassword("manager@a.test", User.Role.DRIVER);
        // Rôle de nom quelconque mais portant roles:manage : il compte comme administrateur
        UUID managerRole = createTenantRole(TENANT_A, "FLEET_MANAGER", "roles:manage");
        giveRole(manager.getId(), managerRole);

        patchAs(admin, admin.getId(), "{\"role\":\"DRIVER\"}").andExpect(status().isOk());

        assertEquals(List.of("DRIVER"), roleNamesOf(admin.getId()));
    }

    // --- Garde-fous : comportements qui ne changent pas ---

    @Test
    void agentCannotTouchSoleAdminGets403NotConflict() throws Exception {
        User admin = testUsersA.createWithoutPassword("admin@a.test", User.Role.ADMIN);
        User agent = testUsersA.createWithoutPassword("agent@a.test", User.Role.AGENT);

        String patchRoleBody = patchAs(agent, admin.getId(), "{\"role\":\"DRIVER\"}")
                .andExpect(status().isForbidden())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String patchActiveBody = patchAs(agent, admin.getId(), "{\"active\":false}")
                .andExpect(status().isForbidden())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String deleteBody = deleteAs(agent, admin.getId())
                .andExpect(status().isForbidden())
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertFalse(patchRoleBody.contains(LAST_ADMIN_MESSAGE));
        assertFalse(patchActiveBody.contains(LAST_ADMIN_MESSAGE));
        assertFalse(deleteBody.contains(LAST_ADMIN_MESSAGE));
        assertEquals("ACTIVE", statusOf(admin.getId()));
        assertEquals(List.of("ADMIN"), roleNamesOf(admin.getId()));
    }

    @Test
    void soleAdminKeepingAdminRoleIsAccepted() throws Exception {
        User admin = testUsersA.createWithoutPassword("admin@a.test", User.Role.ADMIN);

        patchAs(admin, admin.getId(), "{\"role\":\"ADMIN\",\"firstname\":\"Nouveau\"}")
                .andExpect(status().isOk());

        assertEquals(List.of("ADMIN"), roleNamesOf(admin.getId()));
        assertEquals(
                "Nouveau",
                jdbc.queryForObject("SELECT first_name FROM users WHERE id = ?", String.class, admin.getId()));
        assertEquals("ACTIVE", statusOf(admin.getId()));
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

    // Crée un rôle propre au tenant et lui attache une permission du catalogue
    private UUID createTenantRole(UUID tenantId, String name, String permissionCode) {
        UUID roleId = jdbc.queryForObject(
                "INSERT INTO roles (tenant_id, name) VALUES (?, ?) RETURNING id", UUID.class, tenantId, name);
        jdbc.update(
                "INSERT INTO role_permissions (role_id, permission_id) SELECT ?, id FROM permissions WHERE code = ?",
                roleId,
                permissionCode);
        return roleId;
    }

    private void giveRole(UUID userId, UUID roleId) {
        jdbc.update("INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)", userId, roleId);
    }

    private String statusOf(UUID userId) {
        return jdbc.queryForObject("SELECT status FROM users WHERE id = ?", String.class, userId);
    }

    private List<String> roleNamesOf(UUID userId) {
        return jdbc.queryForList(
                "SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ? ORDER BY r.name",
                String.class,
                userId);
    }
}
