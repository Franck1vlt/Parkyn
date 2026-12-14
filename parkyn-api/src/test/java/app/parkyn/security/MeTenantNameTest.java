package app.parkyn.security;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import app.parkyn.IntegrationTest;
import app.parkyn.TestUsers;
import app.parkyn.model.User;
import app.parkyn.repository.UserRepository;
import app.parkyn.tenant.Tenants;

// GET /api/v1/auth/me expose le nom du tenant de l'utilisateur courant (tenant_name)
@AutoConfigureMockMvc
@IntegrationTest
public class MeTenantNameTest {

    @Autowired MockMvc mockMvc;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired UserRepository userRepository;
    @Autowired PasswordEncoder passwordEncoder;
    @Autowired JwtService jwtService;

    private TestUsers testUsers;
    private String originalDefaultTenantName;

    @BeforeEach
    void setUp() {
        testUsers = new TestUsers(userRepository, jdbcTemplate, passwordEncoder);
        originalDefaultTenantName = jdbcTemplate.queryForObject(
            "SELECT name FROM tenants WHERE id = ?", String.class, Tenants.DEFAULT_ID);
    }

    // Le nettoyage ne touche pas au tenant par défaut : on remet son nom d'origine
    @AfterEach
    void restoreDefaultTenantName() {
        jdbcTemplate.update("UPDATE tenants SET name = ? WHERE id = ?",
            originalDefaultTenantName, Tenants.DEFAULT_ID);
    }

    // Cas 1
    @Test
    void meExposesNameOfCurrentUsersTenant() throws Exception {
        User user = testUsers.createWithoutPassword("driver@parkyn.app", User.Role.DRIVER);
        String expectedName = jdbcTemplate.queryForObject(
            "SELECT name FROM tenants WHERE id = ?", String.class, Tenants.DEFAULT_ID);
        assertNotNull(expectedName);

        me(user)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.tenant_name").value(expectedName));
    }

    // Cas 2
    @Test
    void meNeverExposesAnotherTenantsName() throws Exception {
        jdbcTemplate.update("UPDATE tenants SET name = ? WHERE id = ?", "Company A", Tenants.DEFAULT_ID);
        UUID tenantB = UUID.randomUUID();
        jdbcTemplate.update("INSERT INTO tenants (id, name) VALUES (?, ?)", tenantB, "Company B");

        User userA = testUsers.createWithoutPassword("driver-a@parkyn.app", User.Role.DRIVER);
        User userB = testUsers.inTenant(tenantB)
            .createWithoutPassword("driver-b@parkyn.app", User.Role.DRIVER);

        me(userA)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.tenant_name").value("Company A"))
            .andExpect(content().string(not(containsString("Company B"))));
        me(userB)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.tenant_name").value("Company B"))
            .andExpect(content().string(not(containsString("Company A"))));
    }

    // Cas 3 : le nom renvoyé suit un renommage immédiat (pas de cache)
    @Test
    void meReflectsTenantRenameImmediately() throws Exception {
        jdbcTemplate.update("UPDATE tenants SET name = ? WHERE id = ?", "Before Rename", Tenants.DEFAULT_ID);
        User user = testUsers.createWithoutPassword("driver@parkyn.app", User.Role.DRIVER);

        me(user)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.tenant_name").value("Before Rename"));

        jdbcTemplate.update("UPDATE tenants SET name = ? WHERE id = ?", "After Rename", Tenants.DEFAULT_ID);

        me(user)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.tenant_name").value("After Rename"));
    }

    private ResultActions me(User user) throws Exception {
        return mockMvc.perform(get("/api/v1/auth/me")
            .header("Authorization", "Bearer " + jwtService.generateToken(user))
            .accept(MediaType.APPLICATION_JSON));
    }
}
