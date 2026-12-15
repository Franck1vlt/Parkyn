package app.parkyn;

import static org.hamcrest.Matchers.aMapWithSize;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Mot de passe sur PATCH /users/{id} : absent ou null = inchangé ; présent = 12 à 128 caractères et non blanc.
 * Le hash est relu par JDBC avant et après chaque appel ; les comptes sont créés sans passer par le code testé.
 */
@AutoConfigureMockMvc
@IntegrationTest
class UserUpdatePasswordTest {

    private static final UUID TENANT_A = UUID.fromString("00000000-0000-0000-0000-00000000000a");
    private static final UUID TENANT_B = UUID.fromString("00000000-0000-0000-0000-00000000000b");
    private static final String OLD_PASSWORD = "OldPassword1!";
    private static final String VALID_PASSWORD = "Password123!";
    // Phrase écrite en littéral : le test ne dépend pas de la constante de production
    private static final String ONLY_SPACES_MESSAGE = "Le mot de passe ne peut pas être composé uniquement d'espaces";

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

    private User adminA;
    private User agentA;
    private User driverA;
    private User otherDriverA;
    private User driverB;
    private String driverHashBefore;

    @BeforeEach
    void setUp() {
        jdbc.update(
                "INSERT INTO tenants (id, name) VALUES (?, ?), (?, ?)",
                TENANT_A,
                "Entreprise A",
                TENANT_B,
                "Entreprise B");
        TestUsers testUsersA = new TestUsers(userRepository, jdbc, passwordEncoder).inTenant(TENANT_A);
        TestUsers testUsersB = new TestUsers(userRepository, jdbc, passwordEncoder).inTenant(TENANT_B);

        adminA = testUsersA.createWithoutPassword("admin@a.test", User.Role.ADMIN);
        agentA = testUsersA.createWithoutPassword("agent@a.test", User.Role.AGENT);
        // Cible : vrai hash de OLD_PASSWORD pour pouvoir se connecter avant et après
        driverA = testUsersA.create("driver@a.test", OLD_PASSWORD, User.Role.DRIVER);
        otherDriverA = testUsersA.createWithoutPassword("driver2@a.test", User.Role.DRIVER);
        driverB = testUsersB.createWithoutPassword("driver@b.test", User.Role.DRIVER);
        driverHashBefore = hashOf(driverA.getId());
    }

    // --- Mot de passe refusé : 400 et hash inchangé ---

    @Test
    void passwordOf11CharsIsRejectedAndHashUnchanged() throws Exception {
        patchPassword(adminA, driverA.getId(), "a".repeat(11))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors", aMapWithSize(1)))
                .andExpect(jsonPath("$.errors.password").isNotEmpty());

        assertEquals(driverHashBefore, hashOf(driverA.getId()));
    }

    @Test
    void passwordOf129CharsIsRejectedAndHashUnchanged() throws Exception {
        patchPassword(adminA, driverA.getId(), "a".repeat(129))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors", aMapWithSize(1)))
                .andExpect(jsonPath("$.errors.password").isNotEmpty());

        assertEquals(driverHashBefore, hashOf(driverA.getId()));
    }

    @Test
    void emptyPasswordIsRejectedAndHashUnchanged() throws Exception {
        patchPassword(adminA, driverA.getId(), "")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.password").isNotEmpty());

        assertEquals(driverHashBefore, hashOf(driverA.getId()));
    }

    @Test
    void twelveSpacesAreRejectedWithDedicatedMessage() throws Exception {
        patchPassword(adminA, driverA.getId(), " ".repeat(12))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.password", hasItem(ONLY_SPACES_MESSAGE)));

        assertEquals(driverHashBefore, hashOf(driverA.getId()));
    }

    // --- Mot de passe accepté : le hash change ---

    @Test
    void passwordOf12CharsUpdatesHash() throws Exception {
        String newPassword = "a1B2c3D4e5F6";

        patchPassword(adminA, driverA.getId(), newPassword).andExpect(status().isOk());

        assertNotEquals(driverHashBefore, hashOf(driverA.getId()));
        loginWith("driver@a.test", newPassword).andExpect(status().isOk());
        loginWith("driver@a.test", OLD_PASSWORD).andExpect(status().isUnauthorized());
    }

    @Test
    void passwordOf128CharsUpdatesHash() throws Exception {
        String newPassword = "a".repeat(128);

        patchPassword(adminA, driverA.getId(), newPassword).andExpect(status().isOk());

        assertNotEquals(driverHashBefore, hashOf(driverA.getId()));
        loginWith("driver@a.test", newPassword).andExpect(status().isOk());
        loginWith("driver@a.test", OLD_PASSWORD).andExpect(status().isUnauthorized());
    }

    // Champ absent ou null : les autres champs changent, pas le mot de passe
    @ParameterizedTest(name = "{0}")
    @ValueSource(strings = {"absent", "null"})
    void absentOrNullPasswordLeavesHashUnchanged(String variant) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("firstname", "Nouveau");
        if (variant.equals("null")) {
            body.put("password", null);
        }

        send(adminA, driverA.getId(), body)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.firstname").value("Nouveau"));

        assertEquals(driverHashBefore, hashOf(driverA.getId()));
        assertEquals(
                "Nouveau",
                jdbc.queryForObject("SELECT first_name FROM users WHERE id = ?", String.class, driverA.getId()));
        loginWith("driver@a.test", OLD_PASSWORD).andExpect(status().isOk());
    }

    // --- Mêmes messages de longueur que l'inscription ---

    @ParameterizedTest(name = "{0} caractères")
    @ValueSource(ints = {11, 129})
    void errorMessagesMatchRegistration(int length) throws Exception {
        String password = "a".repeat(length);
        List<String> registrationMessages = passwordMessages(registerWith(password)
                .andExpect(status().isBadRequest())
                .andReturn()
                .getResponse()
                .getContentAsString());
        assertFalse(registrationMessages.isEmpty());

        List<String> updateMessages = passwordMessages(patchPassword(adminA, driverA.getId(), password)
                .andExpect(status().isBadRequest())
                .andReturn()
                .getResponse()
                .getContentAsString());

        assertTrue(
                updateMessages.containsAll(registrationMessages),
                "PATCH /users/{id} doit contenir " + registrationMessages + " mais renvoie " + updateMessages);
    }

    // --- Le mot de passe ne sort jamais ---

    @Test
    void validationErrorNeverEchoesPassword() throws Exception {
        String distinctive = "Zq7!Xk2#Wp9";

        patchPassword(adminA, driverA.getId(), distinctive)
                .andExpect(status().isBadRequest())
                .andExpect(content().string(not(containsString(distinctive))));
    }

    @Test
    void successResponseDoesNotContainPassword() throws Exception {
        patchPassword(adminA, driverA.getId(), VALID_PASSWORD)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("driver@a.test"))
                .andExpect(jsonPath("$.password").doesNotExist())
                .andExpect(content().string(not(containsString(VALID_PASSWORD))))
                .andExpect(content().string(not(containsString("argon2"))));
    }

    // --- Ordre validation / permission / tenant ---

    // Caractérisation : @Valid est évalué avant @PreAuthorize, la 400 passe donc avant la 403
    @Test
    void missingPermissionWithInvalidPasswordGives400BeforeForbidden() throws Exception {
        patchPassword(otherDriverA, driverA.getId(), "a".repeat(11))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.password").isNotEmpty());

        assertEquals(driverHashBefore, hashOf(driverA.getId()));
    }

    // Un agent ne gère pas un administrateur : refus de la politique, hash de l'admin inchangé
    @Test
    void missingPermissionWithValidPasswordGivesForbiddenAndHashUnchanged() throws Exception {
        String adminHashBefore = hashOf(adminA.getId());

        patchPassword(agentA, adminA.getId(), VALID_PASSWORD).andExpect(status().isForbidden());

        assertEquals(adminHashBefore, hashOf(adminA.getId()));
    }

    @Test
    void otherTenantTargetWithValidPasswordGives404AndHashUnchanged() throws Exception {
        String hashBefore = hashOf(driverB.getId());

        patchPassword(adminA, driverB.getId(), VALID_PASSWORD).andExpect(status().isNotFound());

        assertEquals(hashBefore, hashOf(driverB.getId()));
    }

    // Caractérisation : la validation passe avant la résolution de la cible
    @Test
    void otherTenantTargetWithInvalidPasswordGives400() throws Exception {
        String hashBefore = hashOf(driverB.getId());

        patchPassword(adminA, driverB.getId(), "a".repeat(11))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.password").isNotEmpty());

        assertEquals(hashBefore, hashOf(driverB.getId()));
    }

    // --- Outils ---

    private ResultActions patchPassword(User actor, UUID targetId, String password) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("password", password);
        return send(actor, targetId, body);
    }

    private ResultActions send(User actor, UUID targetId, Map<String, Object> body) throws Exception {
        return mockMvc.perform(patch("/api/v1/users/" + targetId)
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

    private String hashOf(UUID userId) {
        return jdbc.queryForObject("SELECT hashed_pwd FROM users WHERE id = ?", String.class, userId);
    }
}
