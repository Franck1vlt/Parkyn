package app.parkyn.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.mockingDetails;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import app.parkyn.IntegrationTest;
import app.parkyn.TestUsers;
import app.parkyn.dto.LoginRequest;
import app.parkyn.model.User;
import app.parkyn.repository.UserRepository;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.ObjectMapper;

/**
 * B2 : un compte désactivé ou en attente passe par la même vérification du mot de passe
 * (donc le même temps de calcul) qu'un mauvais mot de passe, pour ne pas révéler son statut.
 */
@AutoConfigureMockMvc
@IntegrationTest
class LoginStatusTimingTest {

    private static final String PASSWORD = "Password123!";
    private static final String ACTIVE_EMAIL = "active@parkyn.app";
    private static final String TARGET_EMAIL = "target@parkyn.app";
    // IP propre à ce test, pour ne pas partager de seau de débit avec les autres
    private static final String CLIENT_IP = "127.0.0.30";

    @Autowired
    MockMvc mockMvc;

    @Autowired
    ObjectMapper objectMapper;

    @Autowired
    UserRepository userRepository;

    @Autowired
    JdbcTemplate jdbcTemplate;

    @MockitoSpyBean
    PasswordEncoder passwordEncoder;

    private TestUsers testUsers;

    @BeforeEach
    void setUp() {
        testUsers = new TestUsers(userRepository, jdbcTemplate, passwordEncoder);
    }

    // Chaque cas fait le même nombre de vérifications du mot de passe qu'un mauvais mot de passe, et répond pareil
    @ParameterizedTest
    @ValueSource(strings = {"disabled", "pending", "unknown"})
    void inactiveAccountsGoThroughSamePasswordCheckAsWrongPassword(String kind) throws Exception {
        testUsers.create(ACTIVE_EMAIL, PASSWORD, User.Role.DRIVER);
        switch (kind) {
            case "disabled" -> {
                testUsers.create(TARGET_EMAIL, PASSWORD, User.Role.DRIVER);
                disable(TARGET_EMAIL);
            }
            case "pending" -> {
                testUsers.create(TARGET_EMAIL, PASSWORD, User.Role.DRIVER);
                pending(TARGET_EMAIL);
            }
            default -> {
                /* email inconnu : aucun compte créé */
            }
        }

        // Référence : mauvais mot de passe sur un compte actif
        clearInvocations(passwordEncoder);
        MvcResult reference = login(ACTIVE_EMAIL, "WrongPassword1!");
        int referenceChecks = matchesCalls();

        clearInvocations(passwordEncoder);
        MvcResult candidate = login(TARGET_EMAIL, PASSWORD);
        int candidateChecks = matchesCalls();

        assertTrue(referenceChecks >= 1, "La référence doit vérifier le mot de passe au moins une fois");
        assertEquals(
                referenceChecks,
                candidateChecks,
                "Cas '" + kind + "' : nombre d'appels à matches différent de la référence");
        assertEquals(401, reference.getResponse().getStatus());
        assertEquals(
                reference.getResponse().getStatus(), candidate.getResponse().getStatus());
        assertEquals(body(reference), body(candidate));
    }

    // Un compte non actif avec un ancien hash BCrypt et le bon mot de passe : refus, hash jamais converti
    @ParameterizedTest
    @ValueSource(strings = {"disabled", "pending"})
    void inactiveAccountWithLegacyHashIsNotRehashed(String kind) throws Exception {
        String legacyHash = new BCryptPasswordEncoder().encode(PASSWORD);
        testUsers.createWithHash(TARGET_EMAIL, legacyHash, User.Role.DRIVER);
        if (kind.equals("disabled")) {
            disable(TARGET_EMAIL);
        } else {
            pending(TARGET_EMAIL);
        }

        MvcResult result = login(TARGET_EMAIL, PASSWORD);

        assertEquals(401, result.getResponse().getStatus());
        assertEquals("Email ou mot de passe incorrect", body(result));
        // Lu directement en base : c'est la valeur réellement stockée qui compte
        assertEquals(
                legacyHash,
                jdbcTemplate.queryForObject(
                        "SELECT hashed_pwd FROM users WHERE email = ?", String.class, TARGET_EMAIL));
    }

    // --- Aides ---

    private MvcResult login(String email, String password) throws Exception {
        return mockMvc.perform(post("/api/v1/auth/login")
                        .with(r -> {
                            r.setRemoteAddr(CLIENT_IP);
                            return r;
                        })
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new LoginRequest(email, password))))
                .andReturn();
    }

    private int matchesCalls() {
        return (int) mockingDetails(passwordEncoder).getInvocations().stream()
                .filter(invocation -> invocation.getMethod().getName().equals("matches"))
                .count();
    }

    private String body(MvcResult result) throws Exception {
        return result.getResponse().getContentAsString(StandardCharsets.UTF_8);
    }

    private void disable(String email) {
        jdbcTemplate.update("UPDATE users SET status = 'DISABLED', is_active = false WHERE email = ?", email);
    }

    private void pending(String email) {
        jdbcTemplate.update(
                "UPDATE users SET status = 'PENDING_EMAIL_VERIFICATION', is_active = false WHERE email = ?", email);
    }
}
