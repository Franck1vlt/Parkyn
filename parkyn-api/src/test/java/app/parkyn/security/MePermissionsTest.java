package app.parkyn.security;

import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasItems;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.parkyn.IntegrationTest;
import app.parkyn.TestUsers;
import app.parkyn.model.User;
import app.parkyn.repository.UserRepository;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

// B1 : GET /api/v1/auth/me expose les permissions effectives de l'utilisateur courant
@AutoConfigureMockMvc
@IntegrationTest
public class MePermissionsTest {

    @Autowired
    MockMvc mockMvc;

    @Autowired
    JdbcTemplate jdbcTemplate;

    @Autowired
    UserRepository userRepository;

    @Autowired
    PasswordEncoder passwordEncoder;

    @Autowired
    JwtService jwtService;

    private TestUsers testUsers;

    // Codes réels du seed (V6, V11, V12, V17), triés par ordre alphabétique
    private static final List<String> DRIVER_PERMISSIONS = sorted(
            "vehicle:read",
            "reservation:read:own",
            "reservation:create:own",
            "reservation:update:own",
            "reservation:cancel:own",
            "user:read:own",
            "notification:read:own");

    private static final List<String> AGENT_PERMISSIONS = sorted(
            "reservation:read:all",
            "reservation:create:all",
            "reservation:update:all",
            "reservation:cancel:all",
            "reservation:return:all",
            "reservation:handover:all",
            "vehicle:read",
            "vehicle:update",
            "vehicle:status:update",
            "user:read:all",
            "user:create",
            "user:update",
            "user:status:update",
            "notification:read:own",
            "dashboard:read:all");

    @BeforeEach
    void setUp() {
        testUsers = new TestUsers(userRepository, jdbcTemplate, passwordEncoder);
    }

    // Cas 1
    @Test
    void driverGetsExactlyItsPermissions() throws Exception {
        User driver = testUsers.createWithoutPassword("driver@parkyn.app", User.Role.DRIVER);

        me(driver).andExpect(status().isOk()).andExpect(jsonPath("$.permissions", is(DRIVER_PERMISSIONS)));
    }

    // Cas 2
    @Test
    void agentDoesNotGetAdminPermissions() throws Exception {
        User agent = testUsers.createWithoutPassword("agent@parkyn.app", User.Role.AGENT);

        me(agent)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.permissions", hasItems("user:create", "reservation:handover:all")))
                .andExpect(jsonPath("$.permissions", not(hasItem("vehicle:delete"))))
                .andExpect(jsonPath("$.permissions", not(hasItem("vehicle:create"))))
                .andExpect(jsonPath("$.permissions", not(hasItem("roles:manage"))));
    }

    // Cas 3
    @Test
    void userWithoutRoleGetsEmptyPermissions() throws Exception {
        User user = testUsers.createWithoutPassword("norole@parkyn.app", User.Role.DRIVER);
        jdbcTemplate.update("DELETE FROM user_roles WHERE user_id = ?", user.getId());

        me(user).andExpect(status().isOk())
                .andExpect(jsonPath("$.permissions").isArray())
                .andExpect(jsonPath("$.permissions", empty()))
                .andExpect(jsonPath("$.role").value(nullValue()));
    }

    // Cas 4 : garde-fou de non-régression (la requête actuelle donne déjà ce résultat)
    @Test
    void permissionsComeFromTheUsersOwnRolesOnly() throws Exception {
        UUID tenantB = UUID.randomUUID();
        jdbcTemplate.update("INSERT INTO tenants (id, name) VALUES (?, ?)", tenantB, "Company B");

        User driverA = testUsers.createWithoutPassword("driver-a@parkyn.app", User.Role.DRIVER);
        User driverB = testUsers.inTenant(tenantB).createWithoutPassword("driver-b@parkyn.app", User.Role.DRIVER);

        // Rôle personnalisé du tenant B portant vehicle:delete, attribué au conducteur de B seulement
        UUID customRole = UUID.randomUUID();
        jdbcTemplate.update(
                "INSERT INTO roles (id, tenant_id, name) VALUES (?, ?, ?)", customRole, tenantB, "FLEET_CLEANER");
        jdbcTemplate.update(
                "INSERT INTO role_permissions (role_id, permission_id) SELECT ?, id FROM permissions WHERE code = ?",
                customRole,
                "vehicle:delete");
        jdbcTemplate.update("INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)", driverB.getId(), customRole);

        me(driverA)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.permissions", is(DRIVER_PERMISSIONS)))
                .andExpect(jsonPath("$.permissions", not(hasItem("vehicle:delete"))));
        me(driverB).andExpect(status().isOk()).andExpect(jsonPath("$.permissions", hasItem("vehicle:delete")));
    }

    // Cas 5
    @Test
    void permissionsAreSortedAndDistinct() throws Exception {
        User user = testUsers.createWithoutPassword("both@parkyn.app", User.Role.DRIVER);
        jdbcTemplate.update(
                "INSERT INTO user_roles (user_id, role_id) SELECT ?, id FROM roles WHERE name = ? AND tenant_id IS NULL",
                user.getId(),
                "AGENT");

        // DRIVER et AGENT partagent vehicle:read et notification:read:own
        List<String> expected = java.util.stream.Stream.concat(DRIVER_PERMISSIONS.stream(), AGENT_PERMISSIONS.stream())
                .distinct()
                .sorted()
                .toList();

        me(user).andExpect(status().isOk()).andExpect(jsonPath("$.permissions", is(expected)));
    }

    private ResultActions me(User user) throws Exception {
        return mockMvc.perform(get("/api/v1/auth/me")
                .header("Authorization", "Bearer " + jwtService.generateToken(user))
                .accept(MediaType.APPLICATION_JSON));
    }

    private static List<String> sorted(String... codes) {
        return java.util.Arrays.stream(codes).sorted().toList();
    }
}
