package app.parkyn;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

import app.parkyn.model.User;
import app.parkyn.repository.UserRepository;
import app.parkyn.security.JwtService;
import java.net.URI;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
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
class MalformedIdTest {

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

    private static final String API = "/api/v1";
    private static final String MALFORMED_ID = "not-a-uuid";

    private String adminToken;
    private String driverToken;

    // Un endpoint à variable de chemin : {id} est remplacé par l'id testé
    record Endpoint(HttpMethod method, String pathTemplate, Object body) {
        @Override
        public String toString() {
            return method + " " + pathTemplate;
        }
    }

    record Reply(int status, String contentType, String body) {
        static Reply of(MockHttpServletResponse response) throws Exception {
            return new Reply(response.getStatus(), response.getContentType(), response.getContentAsString());
        }
    }

    @BeforeEach
    void setUp() {
        TestUsers users = new TestUsers(userRepository, jdbcTemplate, passwordEncoder);
        adminToken = jwtService.generateToken(users.createWithoutPassword("admin@parkyn.app", User.Role.ADMIN));
        driverToken = jwtService.generateToken(users.createWithoutPassword("driver@parkyn.app", User.Role.DRIVER));
    }

    static Stream<Endpoint> allEndpoints() {
        return Stream.of(
                new Endpoint(HttpMethod.DELETE, "/auth/sessions/{id}", null),
                new Endpoint(HttpMethod.PATCH, "/notifications/{id}/read", null),
                new Endpoint(HttpMethod.GET, "/reservations/{id}", null),
                new Endpoint(HttpMethod.PATCH, "/reservations/{id}", Map.of("notesBefore", "Note")),
                new Endpoint(HttpMethod.POST, "/reservations/{id}/cancel", null),
                new Endpoint(HttpMethod.POST, "/reservations/{id}/handover", Map.of("mileageStart", 50000)),
                new Endpoint(HttpMethod.POST, "/reservations/{id}/return", TestRequests.validReturnVehicleRequest()),
                new Endpoint(HttpMethod.GET, "/users/{id}", null),
                new Endpoint(HttpMethod.PATCH, "/users/{id}", TestRequests.validUserUpdateRequest()),
                new Endpoint(HttpMethod.DELETE, "/users/{id}", null),
                new Endpoint(HttpMethod.PATCH, "/users/{id}/reactivate", null),
                new Endpoint(HttpMethod.GET, "/vehicles/{id}", null),
                new Endpoint(HttpMethod.PATCH, "/vehicles/{id}", TestRequests.validVehicleUpdateRequest()),
                new Endpoint(HttpMethod.DELETE, "/vehicles/{id}", null),
                new Endpoint(HttpMethod.PATCH, "/vehicles/{id}/status", TestRequests.validVehicleStatusRequest()));
    }

    // Un endpoint par ressource : véhicule, utilisateur, réservation, notification, session
    static Stream<Endpoint> oneEndpointPerResource() {
        return Stream.of(
                new Endpoint(HttpMethod.GET, "/vehicles/{id}", null),
                new Endpoint(HttpMethod.GET, "/users/{id}", null),
                new Endpoint(HttpMethod.GET, "/reservations/{id}", null),
                new Endpoint(HttpMethod.PATCH, "/notifications/{id}/read", null),
                new Endpoint(HttpMethod.DELETE, "/auth/sessions/{id}", null));
    }

    static Stream<Endpoint> userEndpoints() {
        return allEndpoints().filter(e -> e.pathTemplate().startsWith("/users/"));
    }

    static Stream<Arguments> malformedVariantsPerResource() {
        String uuid = UUID.randomUUID().toString();
        // Troncature par groupe entier : Java accepte un dernier groupe plus court (il resterait un UUID valide)
        String truncated = uuid.substring(0, uuid.lastIndexOf('-'));
        return oneEndpointPerResource()
                .flatMap(endpoint -> Stream.of(
                        Arguments.of(endpoint, "numeric", "123"),
                        Arguments.of(endpoint, "space", "%20"),
                        Arguments.of(endpoint, "truncated uuid", truncated),
                        Arguments.of(endpoint, "uuid with suffix", uuid + "-suffix")));
    }

    static Stream<Arguments> malformedQueryParams() {
        return Stream.of(
                Arguments.of("/vehicles?status=ZZZ", "/vehicles/{id}"),
                Arguments.of("/vehicles?from=pas-une-date", "/vehicles/{id}"),
                Arguments.of("/users?role=ZZZ", "/users/{id}"),
                Arguments.of("/reservations?vehicleId=not-a-uuid", "/reservations/{id}"));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("allEndpoints")
    void malformedIdAnswersLikeUnknownUuid(Endpoint endpoint) throws Exception {
        Reply unknown = call(endpoint, UUID.randomUUID().toString(), adminToken);
        assertEquals(404, unknown.status(), "Référence : un UUID inconnu doit donner 404 (test mal conçu sinon)");
        assertFalse(unknown.body().isBlank(), "Référence : le 404 doit porter un message");

        Reply malformed = call(endpoint, MALFORMED_ID, adminToken);

        assertEquals(404, malformed.status(), "Un id mal formé doit répondre 404, comme un UUID inconnu");
        assertEquals(unknown.contentType(), malformed.contentType());
        assertEquals(unknown.body(), malformed.body());
    }

    @ParameterizedTest(name = "{0} avec {1} ({2})")
    @MethodSource("malformedVariantsPerResource")
    void malformedIdVariantsAnswerNotFound(Endpoint endpoint, String variantName, String variant) throws Exception {
        Reply unknown = call(endpoint, UUID.randomUUID().toString(), adminToken);
        assertEquals(404, unknown.status(), "Référence : un UUID inconnu doit donner 404 (test mal conçu sinon)");

        Reply malformed = call(endpoint, variant, adminToken);

        assertEquals(404, malformed.status(), "Variante « " + variantName + " » : 404 attendu");
        assertEquals(unknown.contentType(), malformed.contentType());
        assertEquals(unknown.body(), malformed.body());
    }

    @Test
    void malformedIdWithoutTokenIsUnauthorized() throws Exception {
        Reply vehicle = call(new Endpoint(HttpMethod.GET, "/vehicles/{id}", null), MALFORMED_ID, null);
        Reply session = call(new Endpoint(HttpMethod.DELETE, "/auth/sessions/{id}", null), MALFORMED_ID, null);

        assertEquals(401, vehicle.status(), "GET /vehicles/not-a-uuid sans token");
        assertEquals(401, session.status(), "DELETE /auth/sessions/not-a-uuid sans token");
    }

    @Test
    void malformedIdWithoutPermissionIsNotFound() throws Exception {
        Endpoint deleteVehicle = new Endpoint(HttpMethod.DELETE, "/vehicles/{id}", null);
        Reply adminReference = call(deleteVehicle, UUID.randomUUID().toString(), adminToken);
        assertEquals(404, adminReference.status(), "Référence : l'admin sur un UUID inconnu doit donner 404");

        Reply driverUnknown = call(deleteVehicle, UUID.randomUUID().toString(), driverToken);
        assertEquals(403, driverUnknown.status(), "Un DRIVER n'a pas vehicle:delete : 403 sur un UUID inconnu");

        Reply driverMalformed = call(deleteVehicle, MALFORMED_ID, driverToken);

        assertEquals(404, driverMalformed.status(), "L'id mal formé donne 404 avant le contrôle de permission");
        assertEquals(adminReference.contentType(), driverMalformed.contentType());
        assertEquals(adminReference.body(), driverMalformed.body());
    }

    @ParameterizedTest(name = "{0} -> {1}")
    @MethodSource("malformedQueryParams")
    void malformedQueryParamStaysBadRequest(String urlWithQuery, String referenceTemplate) throws Exception {
        Reply notFound = call(
                new Endpoint(HttpMethod.GET, referenceTemplate, null),
                UUID.randomUUID().toString(),
                adminToken);
        assertEquals(404, notFound.status(), "Référence : un UUID inconnu doit donner 404 (test mal conçu sinon)");

        MockHttpServletResponse response = mockMvc.perform(request(HttpMethod.GET, URI.create(API + urlWithQuery))
                        .header("Authorization", "Bearer " + adminToken))
                .andReturn()
                .getResponse();

        assertEquals(400, response.getStatus(), "Un query param mal formé reste une erreur 400");
        assertNotEquals(notFound.body(), response.getContentAsString());
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("userEndpoints")
    void unknownIdMessagesAreSharedPerResource(Endpoint endpoint) throws Exception {
        Reply unknown = call(endpoint, UUID.randomUUID().toString(), adminToken);
        Reply malformed = call(endpoint, MALFORMED_ID, adminToken);

        assertEquals(404, unknown.status(), "UUID inconnu");
        assertEquals("Utilisateur introuvable", unknown.body(), "Message d'un UUID inconnu");
        assertEquals(404, malformed.status(), "Id mal formé");
        assertEquals("Utilisateur introuvable", malformed.body(), "Message d'un id mal formé");
    }

    // Appelle l'endpoint avec l'id donné ; token null = requête anonyme
    private Reply call(Endpoint endpoint, String id, String token) throws Exception {
        URI uri = URI.create(API + endpoint.pathTemplate().replace("{id}", id));
        MockHttpServletRequestBuilder builder = request(endpoint.method(), uri);
        if (endpoint.body() != null) {
            builder.contentType("application/json");
            builder.content(objectMapper.writeValueAsString(endpoint.body()));
        }
        if (token != null) {
            builder.header("Authorization", "Bearer " + token);
        }
        return Reply.of(mockMvc.perform(builder).andReturn().getResponse());
    }
}
