package app.parkyn;

import static app.parkyn.AuthorizationMatrixTest.Expected.ALLOWED;
import static app.parkyn.AuthorizationMatrixTest.Expected.DENIED;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

import app.parkyn.dto.LoginRequest;
import app.parkyn.dto.ResendVerificationRequest;
import app.parkyn.dto.VerifyEmailRequest;
import app.parkyn.model.User;
import app.parkyn.repository.UserRepository;
import app.parkyn.security.JwtService;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.EnumMap;
import java.util.HexFormat;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.ObjectMapper;

@AutoConfigureMockMvc
@IntegrationTest
class AuthorizationMatrixTest {

    @Autowired
    MockMvc mockMvc;

    @Autowired
    ObjectMapper objectMapper;

    @Autowired
    UserRepository userRepository;

    @Autowired
    JwtService jwtService;

    @Autowired
    PasswordEncoder passwordEncoder;

    @Autowired
    JdbcTemplate jdbcTemplate;

    enum Actor {
        ADMIN,
        AGENT,
        DRIVER,
        ANONYMOUS
    }

    enum Expected {
        ALLOWED,
        DENIED
    }

    enum CookieOption {
        NONE,
        REFRESH_TOKEN
    }

    record MatrixCase(
            Actor actor, HttpMethod method, String path, Object body, CookieOption cookieOption, Expected expected) {
        @Override
        public String toString() {
            return String.format("%-9s %-6s %s", actor, method, path);
        }
    }

    static Stream<MatrixCase> row(
            HttpMethod method,
            String path,
            Object body,
            Expected admin,
            Expected agent,
            Expected driver,
            Expected anonymous) {
        return row(method, path, body, CookieOption.NONE, admin, agent, driver, anonymous);
    }

    static Stream<MatrixCase> row(
            HttpMethod method,
            String path,
            Object body,
            CookieOption cookieOption,
            Expected admin,
            Expected agent,
            Expected driver,
            Expected anonymous) {
        return Stream.of(
                new MatrixCase(Actor.ADMIN, method, path, body, cookieOption, admin),
                new MatrixCase(Actor.AGENT, method, path, body, cookieOption, agent),
                new MatrixCase(Actor.DRIVER, method, path, body, cookieOption, driver),
                new MatrixCase(Actor.ANONYMOUS, method, path, body, cookieOption, anonymous));
    }

    private final Map<Actor, String> tokens = new EnumMap<>(Actor.class);
    private Cookie refreshCookie;
    private static final String RANDOM_ID = UUID.randomUUID().toString();
    private static final String LOGIN_EMAIL = "admin@parkyn.app";
    private static final String AGENT_EMAIL = "agent@parkyn.app";
    private static final String DRIVER_EMAIL = "driver@parkyn.app";
    private static final String LOGIN_PASSWORD = "Password123!";
    private static final String VERIFICATION_TOKEN = "x".repeat(43);

    @BeforeEach
    void setUp() {
        User admin = new TestUsers(userRepository, jdbcTemplate, passwordEncoder)
                .create(LOGIN_EMAIL, LOGIN_PASSWORD, User.Role.ADMIN);
        User agent = new TestUsers(userRepository, jdbcTemplate, passwordEncoder)
                .createWithoutPassword(AGENT_EMAIL, User.Role.AGENT);
        User driver = new TestUsers(userRepository, jdbcTemplate, passwordEncoder)
                .createWithoutPassword(DRIVER_EMAIL, User.Role.DRIVER);
        tokens.put(Actor.ADMIN, jwtService.generateToken(admin));
        tokens.put(Actor.AGENT, jwtService.generateToken(agent));
        tokens.put(Actor.DRIVER, jwtService.generateToken(driver));
        refreshCookie = new Cookie("refresh_token", new TestSessions(jdbcTemplate).create(admin));

        jdbcTemplate.update("""
            INSERT INTO verification_tokens (user_id, token_hash, expires_at, created_at)
            VALUES (?, ?, now() - interval '1 minute', now() - interval '2 days')
            """, driver.getId(), sha256Hex(VERIFICATION_TOKEN));
    }

    static LoginRequest validLoginRequest() {
        return new LoginRequest(LOGIN_EMAIL, LOGIN_PASSWORD);
    }

    static Stream<MatrixCase> matrix() {
        return Stream.of(
                        // Endpoints d'Authentification
                        row(
                                HttpMethod.POST,
                                "/api/v1/auth/login",
                                validLoginRequest(),
                                ALLOWED,
                                ALLOWED,
                                ALLOWED,
                                ALLOWED),
                        row(
                                HttpMethod.POST,
                                "/api/v1/auth/refresh",
                                null,
                                CookieOption.REFRESH_TOKEN,
                                ALLOWED,
                                ALLOWED,
                                ALLOWED,
                                ALLOWED),
                        row(
                                HttpMethod.POST,
                                "/api/v1/auth/register",
                                TestRequests.validRegisterRequest(),
                                ALLOWED,
                                ALLOWED,
                                ALLOWED,
                                ALLOWED),
                        row(HttpMethod.POST, "/api/v1/auth/logout", null, ALLOWED, ALLOWED, ALLOWED, DENIED),
                        row(HttpMethod.GET, "/api/v1/auth/me", null, ALLOWED, ALLOWED, ALLOWED, DENIED),
                        // Sessions actives (C4) : isAuthenticated(), comme /auth/me et /auth/logout. Famille inconnue :
                        // 404 (accès accordé)
                        row(HttpMethod.GET, "/api/v1/auth/sessions", null, ALLOWED, ALLOWED, ALLOWED, DENIED),
                        row(
                                HttpMethod.DELETE,
                                "/api/v1/auth/sessions/" + RANDOM_ID,
                                null,
                                ALLOWED,
                                ALLOWED,
                                ALLOWED,
                                DENIED),
                        row(HttpMethod.DELETE, "/api/v1/auth/sessions", null, ALLOWED, ALLOWED, ALLOWED, DENIED),

                        // Endpoint de Dashboard
                        row(HttpMethod.GET, "/api/v1/dashboard", null, ALLOWED, ALLOWED, DENIED, DENIED),

                        // Endpoints de notifications
                        row(HttpMethod.GET, "/api/v1/notifications", null, ALLOWED, ALLOWED, ALLOWED, DENIED),
                        row(
                                HttpMethod.PATCH,
                                "/api/v1/notifications/" + RANDOM_ID + "/read",
                                null,
                                ALLOWED,
                                ALLOWED,
                                ALLOWED,
                                DENIED),
                        row(
                                HttpMethod.PATCH,
                                "/api/v1/notifications/read-all",
                                null,
                                ALLOWED,
                                ALLOWED,
                                ALLOWED,
                                DENIED),

                        // Endpoints de réservations
                        row(HttpMethod.GET, "/api/v1/reservations", null, ALLOWED, ALLOWED, ALLOWED, DENIED),
                        // DRIVER = ALLOWED : il passe la sécurité mais reçoit 404, car le véhicule (RANDOM_UUID)
                        // n'existe pas.
                        // Avec un véhicule existant, ce corps partagé (qui contient des champs conducteur)
                        // donnerait 400 "Un conducteur ne peut pas désigner un autre conducteur" : voir
                        // ReservationScopeTest.
                        row(
                                HttpMethod.POST,
                                "/api/v1/reservations",
                                TestRequests.validReservationRequest(),
                                ALLOWED,
                                ALLOWED,
                                ALLOWED,
                                DENIED),
                        row(
                                HttpMethod.GET,
                                "/api/v1/reservations/" + RANDOM_ID,
                                null,
                                ALLOWED,
                                ALLOWED,
                                ALLOWED,
                                DENIED),
                        row(
                                HttpMethod.POST,
                                "/api/v1/reservations/" + RANDOM_ID + "/return",
                                TestRequests.validReturnVehicleRequest(),
                                ALLOWED,
                                ALLOWED,
                                DENIED,
                                DENIED),
                        row(
                                HttpMethod.PATCH,
                                "/api/v1/reservations/" + RANDOM_ID,
                                java.util.Map.of("notesBefore", "Note"),
                                ALLOWED,
                                ALLOWED,
                                ALLOWED,
                                DENIED),
                        row(
                                HttpMethod.POST,
                                "/api/v1/reservations/" + RANDOM_ID + "/cancel",
                                null,
                                ALLOWED,
                                ALLOWED,
                                ALLOWED,
                                DENIED),
                        row(
                                HttpMethod.POST,
                                "/api/v1/reservations/" + RANDOM_ID + "/handover",
                                java.util.Map.of("mileageStart", 50000),
                                ALLOWED,
                                ALLOWED,
                                DENIED,
                                DENIED),

                        // Endpoints d'utilisateurs
                        row(HttpMethod.GET, "/api/v1/users", null, ALLOWED, ALLOWED, DENIED, DENIED),
                        row(
                                HttpMethod.POST,
                                "/api/v1/users",
                                TestRequests.validUserRequest(),
                                ALLOWED,
                                ALLOWED,
                                DENIED,
                                DENIED),
                        row(HttpMethod.GET, "/api/v1/users/" + RANDOM_ID, null, ALLOWED, ALLOWED, DENIED, DENIED),
                        row(
                                HttpMethod.PATCH,
                                "/api/v1/users/" + RANDOM_ID,
                                TestRequests.validUserUpdateRequest(),
                                ALLOWED,
                                ALLOWED,
                                DENIED,
                                DENIED),
                        row(HttpMethod.DELETE, "/api/v1/users/" + RANDOM_ID, null, ALLOWED, ALLOWED, DENIED, DENIED),
                        row(
                                HttpMethod.PATCH,
                                "/api/v1/users/" + RANDOM_ID + "/reactivate",
                                null,
                                ALLOWED,
                                ALLOWED,
                                DENIED,
                                DENIED),
                        row(HttpMethod.GET, "/api/v1/users/drivers", null, ALLOWED, ALLOWED, DENIED, DENIED),

                        // Endpoints de véhicules
                        row(HttpMethod.GET, "/api/v1/vehicles", null, ALLOWED, ALLOWED, ALLOWED, DENIED),
                        row(
                                HttpMethod.POST,
                                "/api/v1/vehicles",
                                TestRequests.validVehicleRequest(),
                                ALLOWED,
                                DENIED,
                                DENIED,
                                DENIED),
                        row(HttpMethod.GET, "/api/v1/vehicles/" + RANDOM_ID, null, ALLOWED, ALLOWED, ALLOWED, DENIED),
                        row(
                                HttpMethod.PATCH,
                                "/api/v1/vehicles/" + RANDOM_ID,
                                TestRequests.validVehicleUpdateRequest(),
                                ALLOWED,
                                ALLOWED,
                                DENIED,
                                DENIED),
                        row(HttpMethod.DELETE, "/api/v1/vehicles/" + RANDOM_ID, null, ALLOWED, DENIED, DENIED, DENIED),
                        row(
                                HttpMethod.PATCH,
                                "/api/v1/vehicles/" + RANDOM_ID + "/status",
                                TestRequests.validVehicleStatusRequest(),
                                ALLOWED,
                                ALLOWED,
                                DENIED,
                                DENIED),

                        // Endpoint de vérification d'email
                        row(
                                HttpMethod.POST,
                                "/api/v1/auth/verify-email",
                                new VerifyEmailRequest(VERIFICATION_TOKEN),
                                ALLOWED,
                                ALLOWED,
                                ALLOWED,
                                ALLOWED),
                        row(
                                HttpMethod.POST,
                                "/api/v1/auth/resend-verification",
                                new ResendVerificationRequest("user@example.com"),
                                ALLOWED,
                                ALLOWED,
                                ALLOWED,
                                ALLOWED))
                .flatMap(s -> s);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("matrix")
    void matrixCase(MatrixCase c) throws Exception {
        MockHttpServletRequestBuilder requestBuilder = request(c.method(), c.path());

        if (c.body() != null) {
            requestBuilder.contentType("application/json");
            requestBuilder.content(objectMapper.writeValueAsString(c.body()));
        }

        if (c.cookieOption() == CookieOption.REFRESH_TOKEN) {
            requestBuilder.cookie(refreshCookie);
            requestBuilder.with(TestRequests.csrfToken());
        }

        if (c.actor() != Actor.ANONYMOUS) {
            String token = tokens.get(c.actor());
            requestBuilder.header("Authorization", "Bearer " + token);
        }

        MockHttpServletResponse res =
                mockMvc.perform(requestBuilder).andReturn().getResponse();
        int status = res.getStatus();

        // Anonyme refusé : 401 (s'authentifier peut suffire) ; utilisateur connecté refusé : 403
        if (c.expected() == Expected.DENIED && c.actor() == Actor.ANONYMOUS) {
            assertEquals(401, status, "Refus attendu pour un anonyme (401)");
        } else if (c.expected() == Expected.DENIED) {
            assertEquals(403, status, "Refus attendu (403)");
        } else {
            assertTrue(
                    !Set.of(400, 401, 403).contains(status),
                    "Accès attendu, mais statut " + status + " (400 = corps de test invalide, 401/403 = accès refusé)");
        }
    }

    // Renvoie le jeton correspondant au hash, ou null si inexistant ou expiré
    static String sha256Hex(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is not available", e);
        }
    }
}
