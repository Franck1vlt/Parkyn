package app.parkyn.security;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.parkyn.IntegrationTest;
import app.parkyn.TestUsers;
import app.parkyn.model.User;
import app.parkyn.repository.UserRepository;
import app.parkyn.service.PermissionService;
import java.util.List;
import java.util.Set;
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
 * Un rôle ne donne ses permissions que s'il est système (sans tenant) ou du même tenant que l'utilisateur.
 */
@AutoConfigureMockMvc
@IntegrationTest
class RolePermissionTenantTest {

    private static final UUID TENANT_A = UUID.fromString("00000000-0000-0000-0000-00000000000a");
    private static final UUID TENANT_B = UUID.fromString("00000000-0000-0000-0000-00000000000b");
    // Phrase écrite en littéral : le test ne dépend pas de la constante de production
    private static final String LAST_ADMIN_MESSAGE =
            "Impossible : l'entreprise doit garder au moins un administrateur actif";

    // Codes du seed pour le rôle système DRIVER
    private static final Set<String> DRIVER_PERMISSIONS = Set.of(
            "vehicle:read",
            "reservation:read:own",
            "reservation:create:own",
            "reservation:update:own",
            "reservation:cancel:own",
            "user:read:own",
            "notification:read:own");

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

    @Autowired
    PermissionService permissionService;

    private TestUsers testUsersA;

    @BeforeEach
    void setUp() {
        jdbc.update(
                "INSERT INTO tenants (id, name) VALUES (?, ?), (?, ?)",
                TENANT_A,
                "Entreprise A",
                TENANT_B,
                "Entreprise B");
        testUsersA = new TestUsers(userRepository, jdbc, passwordEncoder).inTenant(TENANT_A);
    }

    // --- Un rôle d'un autre tenant ne donne rien ---

    @Test
    void foreignTenantRolePermissionsAreIgnoredByPermissionService() {
        User driver = testUsersA.createWithoutPassword("driver@a.test", User.Role.DRIVER);
        giveRole(driver.getId(), createTenantRole(TENANT_B, "FLEET_VIEWER", "dashboard:read:all"));

        Set<String> permissions = permissionService.permissionCodesOf(driver.getId());

        assertFalse(permissions.contains("dashboard:read:all"));
        assertEquals(DRIVER_PERMISSIONS, permissions);
    }

    @Test
    void foreignTenantRolePermissionsAreAbsentFromMe() throws Exception {
        User driver = testUsersA.createWithoutPassword("driver@a.test", User.Role.DRIVER);
        giveRole(driver.getId(), createTenantRole(TENANT_B, "FLEET_VIEWER", "dashboard:read:all"));

        getAs(driver, "/api/v1/auth/me")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.permissions", not(hasItem("dashboard:read:all"))));
    }

    @Test
    void foreignTenantRoleDoesNotOpenProtectedEndpoint() throws Exception {
        User driver = testUsersA.createWithoutPassword("driver@a.test", User.Role.DRIVER);
        giveRole(driver.getId(), createTenantRole(TENANT_B, "FLEET_VIEWER", "dashboard:read:all"));

        getAs(driver, "/api/v1/dashboard").andExpect(status().isForbidden());
    }

    // --- Garde-fous : les rôles valides continuent de fonctionner ---

    @Test
    void systemRolePermissionsStillApply() throws Exception {
        User driver = testUsersA.createWithoutPassword("driver@a.test", User.Role.DRIVER);

        assertEquals(DRIVER_PERMISSIONS, permissionService.permissionCodesOf(driver.getId()));
        getAs(driver, "/api/v1/auth/me").andExpect(status().isOk());
    }

    @Test
    void sameTenantRolePermissionsStillApply() throws Exception {
        User driver = testUsersA.createWithoutPassword("driver@a.test", User.Role.DRIVER);
        giveRole(driver.getId(), createTenantRole(TENANT_A, "FLEET_VIEWER", "dashboard:read:all"));

        getAs(driver, "/api/v1/auth/me")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.permissions", hasItem("dashboard:read:all")));
        getAs(driver, "/api/v1/dashboard").andExpect(status().isOk());
    }

    @Test
    void mixedRolesKeepOnlyValidRolePermissions() {
        User driver = testUsersA.createWithoutPassword("driver@a.test", User.Role.DRIVER);
        giveRole(driver.getId(), createTenantRole(TENANT_A, "FLEET_EDITOR", "vehicle:update"));
        giveRole(driver.getId(), createTenantRole(TENANT_B, "FLEET_VIEWER", "dashboard:read:all"));

        Set<String> permissions = permissionService.permissionCodesOf(driver.getId());

        assertTrue(permissions.contains("vehicle:update"));
        assertTrue(permissions.containsAll(DRIVER_PERMISSIONS));
        assertFalse(permissions.contains("dashboard:read:all"));
    }

    // --- Dernier administrateur ---

    @Test
    void foreignRoleWithRolesManageDoesNotCountAsAdmin() throws Exception {
        User admin = testUsersA.createWithoutPassword("admin@a.test", User.Role.ADMIN);
        User impostor = testUsersA.createWithoutPassword("impostor@a.test", User.Role.DRIVER);
        // Rôle d'un autre tenant portant roles:manage : il ne doit pas faire de l'imposteur un admin
        giveRole(impostor.getId(), createTenantRole(TENANT_B, "FOREIGN_ADMIN", "roles:manage"));

        patchAs(admin, admin.getId(), "{\"role\":\"DRIVER\"}")
                .andExpect(status().isConflict())
                .andExpect(content().string(LAST_ADMIN_MESSAGE));

        assertEquals(List.of("ADMIN"), roleNamesOf(admin.getId()));
    }

    @Test
    void grantsResolvesOnlySystemRoleByName() throws Exception {
        User admin = testUsersA.createWithoutPassword("admin@a.test", User.Role.ADMIN);
        User other = testUsersA.createWithoutPassword("other@a.test", User.Role.DRIVER);
        // Rôle du tenant nommé ADMIN, sans roles:manage : il ne doit pas être pris pour le rôle système
        giveRole(other.getId(), createTenantRole(TENANT_A, "ADMIN", "dashboard:read:all"));

        patchAs(admin, admin.getId(), "{\"role\":\"ADMIN\",\"firstname\":\"X\"}")
                .andExpect(status().isOk());
        patchAs(admin, admin.getId(), "{\"role\":\"DRIVER\"}")
                .andExpect(status().isConflict())
                .andExpect(content().string(LAST_ADMIN_MESSAGE));

        assertEquals(List.of("ADMIN"), roleNamesOf(admin.getId()));
    }

    // --- Outils ---

    private ResultActions getAs(User user, String url) throws Exception {
        return mockMvc.perform(get(url).header(HttpHeaders.AUTHORIZATION, "Bearer " + jwtService.generateToken(user))
                .accept(MediaType.APPLICATION_JSON));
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

    private List<String> roleNamesOf(UUID userId) {
        return jdbc.queryForList(
                "SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ? ORDER BY r.name",
                String.class,
                userId);
    }
}
