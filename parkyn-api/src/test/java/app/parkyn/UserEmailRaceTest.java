package app.parkyn;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doReturn;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.parkyn.model.User;
import app.parkyn.repository.UserRepository;
import app.parkyn.security.JwtService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Course sur l'email : deux requêtes passent le contrôle d'unicité en même temps, la seconde échoue sur l'index unique.
 * Classe à part : le spy change le contexte Spring, il ne doit pas toucher les autres tests.
 */
@AutoConfigureMockMvc
@IntegrationTest
class UserEmailRaceTest {

    private static final String EMAIL_TAKEN_MESSAGE = "Cette adresse email est déjà utilisée";

    @Autowired
    MockMvc mockMvc;

    @MockitoSpyBean
    UserRepository userRepository;

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    PasswordEncoder passwordEncoder;

    @Autowired
    JwtService jwtService;

    private User admin;
    private User driver;

    @BeforeEach
    void setUp() {
        TestUsers testUsers = new TestUsers(userRepository, jdbc, passwordEncoder);
        admin = testUsers.createWithoutPassword("admin@a.test", User.Role.ADMIN);
        driver = testUsers.createWithoutPassword("driver@a.test", User.Role.DRIVER);
        testUsers.createWithoutPassword("driver2@a.test", User.Role.DRIVER);
    }

    @Test
    void raceOnEmailAnswersSameConflict() throws Exception {
        // Le contrôle répond « libre » alors que l'email existe : seul l'index unique de la base peut refuser
        doReturn(false).when(userRepository).existsByEmailInAnyTenant(anyString());

        mockMvc.perform(patch("/api/v1/users/" + driver.getId())
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + jwtService.generateToken(admin))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"firstname\":\"Course\",\"email\":\"driver2@a.test\"}"))
                .andExpect(status().isConflict())
                .andExpect(content().string(EMAIL_TAKEN_MESSAGE));

        assertEquals(
                "driver@a.test",
                jdbc.queryForObject("SELECT email FROM users WHERE id = ?", String.class, driver.getId()));
        assertEquals(
                "Test", jdbc.queryForObject("SELECT first_name FROM users WHERE id = ?", String.class, driver.getId()));
        assertEquals(
                1, jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE email = 'driver2@a.test'", Integer.class));
    }
}
