package app.parkyn;

import static org.hamcrest.Matchers.aMapWithSize;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.parkyn.dto.LoginRequest;
import app.parkyn.model.User;
import app.parkyn.repository.UserRepository;
import app.parkyn.security.JwtService;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Mot de passe sur POST /users : même règle que l'inscription (12 à 128 caractères), erreur sous la clé "password".
 * Le corps est construit par Map pour pouvoir omettre la clé ou envoyer null ; l'état est relu par JDBC.
 */
@AutoConfigureMockMvc
@IntegrationTest
class UserCreatePasswordTest {

    private static final String VALID_PASSWORD = "Password123!";
    private static final String NEW_EMAIL = "new.user@parkyn.app";

    @Autowired
    MockMvc mockMvc;

    @Autowired
    ObjectMapper objectMapper;

    @Autowired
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
        admin = testUsers.createWithoutPassword("admin@parkyn.app", User.Role.ADMIN);
        driver = testUsers.createWithoutPassword("driver@parkyn.app", User.Role.DRIVER);
    }

    // --- Bornes de longueur ---

    @Test
    void passwordOf11CharsIsRejected() throws Exception {
        createAs(admin, "a".repeat(11))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors", aMapWithSize(1)))
                .andExpect(jsonPath("$.errors.password").isNotEmpty());

        assertEquals(0, countUsersWithEmail(NEW_EMAIL));
    }

    @Test
    void passwordOf129CharsIsRejected() throws Exception {
        createAs(admin, "a".repeat(129))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors", aMapWithSize(1)))
                .andExpect(jsonPath("$.errors.password").isNotEmpty());

        assertEquals(0, countUsersWithEmail(NEW_EMAIL));
    }

    @Test
    void passwordOf12CharsIsAccepted() throws Exception {
        String password = "a1B2c3D4e5F6";

        createAs(admin, password).andExpect(status().isCreated());

        assertEquals(1, countUsersWithEmail(NEW_EMAIL));
        loginWith(NEW_EMAIL, password).andExpect(status().isOk());
    }

    @Test
    void passwordOf128CharsIsAccepted() throws Exception {
        String password = "a".repeat(128);

        createAs(admin, password).andExpect(status().isCreated());

        assertEquals(1, countUsersWithEmail(NEW_EMAIL));
        loginWith(NEW_EMAIL, password).andExpect(status().isOk());
    }

    // --- Mêmes messages que l'inscription ---

    @ParameterizedTest(name = "[{0}]")
    @ValueSource(strings = {"", "aaaaaaaaaaa"})
    void emptyPasswordMessagesMatchRegistration(String password) throws Exception {
        List<String> registrationMessages = passwordMessages(registerWith(password)
                .andExpect(status().isBadRequest())
                .andReturn()
                .getResponse()
                .getContentAsString());
        assertFalse(registrationMessages.isEmpty());

        List<String> createMessages = passwordMessages(createAs(admin, password)
                .andExpect(status().isBadRequest())
                .andReturn()
                .getResponse()
                .getContentAsString());

        assertTrue(
                createMessages.containsAll(registrationMessages),
                "POST /users doit contenir " + registrationMessages + " mais renvoie " + createMessages);
        assertEquals(0, countUsersWithEmail(NEW_EMAIL));
    }

    @Test
    void twelveSpacesAreRejected() throws Exception {
        createAs(admin, " ".repeat(12))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.password").isNotEmpty());

        assertEquals(0, countUsersWithEmail(NEW_EMAIL));
    }

    // Clé absente ou null : refus sur password, aucun compte créé
    @ParameterizedTest(name = "{0}")
    @ValueSource(strings = {"absent", "null"})
    void missingPasswordIsRejected(String variant) throws Exception {
        Map<String, Object> body = validBody(VALID_PASSWORD);
        if (variant.equals("absent")) {
            body.remove("password");
        } else {
            body.put("password", null);
        }

        sendCreate(admin, body)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.password").isNotEmpty());

        assertEquals(0, countUsersWithEmail(NEW_EMAIL));
    }

    // --- Le mot de passe ne sort jamais ---

    @Test
    void validationErrorNeverEchoesPassword() throws Exception {
        String distinctive = "Zq7!Xk2#Wp9";

        createAs(admin, distinctive)
                .andExpect(status().isBadRequest())
                .andExpect(content().string(not(containsString(distinctive))));
    }

    @Test
    void createdUserResponseDoesNotContainPassword() throws Exception {
        createAs(admin, VALID_PASSWORD)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.email").value(NEW_EMAIL))
                .andExpect(jsonPath("$.password").doesNotExist())
                .andExpect(content().string(not(containsString(VALID_PASSWORD))))
                .andExpect(content().string(not(containsString("argon2"))));
    }

    // --- Ordre validation / permission ---

    // Caractérisation : @Valid est évalué avant @PreAuthorize, la 400 passe donc avant la 403
    @Test
    void missingPermissionWithInvalidPasswordGives400BeforeForbidden() throws Exception {
        createAs(driver, "a".repeat(11))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.password").isNotEmpty());

        assertEquals(0, countUsersWithEmail(NEW_EMAIL));
    }

    @Test
    void missingPermissionWithValidPasswordGives403() throws Exception {
        createAs(driver, VALID_PASSWORD).andExpect(status().isForbidden());

        assertEquals(0, countUsersWithEmail(NEW_EMAIL));
    }

    // --- Outils ---

    // Corps valide hors mot de passe : la 400 éventuelle vient de la règle testée
    private Map<String, Object> validBody(String password) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("firstname", "New");
        body.put("lastname", "User");
        body.put("email", NEW_EMAIL);
        body.put("password", password);
        body.put("role", "DRIVER");
        body.put("active", true);
        return body;
    }

    private ResultActions createAs(User actor, String password) throws Exception {
        return sendCreate(actor, validBody(password));
    }

    private ResultActions sendCreate(User actor, Map<String, Object> body) throws Exception {
        return mockMvc.perform(post("/api/v1/users")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + jwtService.generateToken(actor))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)));
    }

    // Inscription publique avec un mot de passe invalide : la validation répond avant tout effet
    private ResultActions registerWith(String password) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("firstname", "Jean");
        body.put("lastname", "Dupont");
        body.put("email", "register@parkyn.app");
        body.put("password", password);
        return mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)));
    }

    private ResultActions loginWith(String email, String password) throws Exception {
        return mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new LoginRequest(email, password)))
                .accept(MediaType.APPLICATION_JSON));
    }

    private List<String> passwordMessages(String responseBody) {
        List<String> messages = new ArrayList<>();
        for (JsonNode message :
                objectMapper.readTree(responseBody).path("errors").path("password")) {
            messages.add(message.asString());
        }
        return messages;
    }

    private int countUsersWithEmail(String email) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE email = ?", Integer.class, email);
    }
}
