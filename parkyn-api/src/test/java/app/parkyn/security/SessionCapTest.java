package app.parkyn.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import app.parkyn.IntegrationTest;
import app.parkyn.TestRequests;
import app.parkyn.TestSessions;
import app.parkyn.TestUsers;
import app.parkyn.model.User;
import app.parkyn.repository.UserRepository;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

// Plafond de sessions par utilisateur : au login, on garde au plus 3 familles actives (une famille = un appareil)
@AutoConfigureMockMvc
@IntegrationTest
@TestPropertySource(properties = "parkyn.session.max-active-per-user=3")
public class SessionCapTest {

    @Autowired
    MockMvc mockMvc;

    @Autowired
    UserRepository userRepository;

    @Autowired
    JdbcTemplate jdbcTemplate;

    @Autowired
    PasswordEncoder passwordEncoder;

    private static final int CAP = 3;
    private static final String EMAIL = "alice@parkyn.app";
    private static final String OTHER_EMAIL = "bob@parkyn.app";
    private static final String TENANT_B_EMAIL = "carol@b.test";
    private static final String PASSWORD = "Password123!";
    private static final UUID TENANT_B = UUID.fromString("00000000-0000-0000-0000-00000000000b");

    private TestUsers testUsers;
    private TestSessions testSessions;
    private User alice;

    @BeforeEach
    void setUp() {
        testUsers = new TestUsers(userRepository, jdbcTemplate, passwordEncoder);
        testSessions = new TestSessions(jdbcTemplate);
        alice = testUsers.create(EMAIL, PASSWORD, User.Role.DRIVER);
    }

    // --- Sous le plafond ---

    @Test
    public void loginUnderCapRevokesNothing() throws Exception {
        Cookie first = seedFamily(alice, 2);
        Cookie second = seedFamily(alice, 1);

        Cookie current = login(EMAIL);

        assertEquals(CAP, testSessions.activeFamilies(alice));
        refreshRequest(first).andExpect(status().isOk());
        refreshRequest(second).andExpect(status().isOk());
        refreshRequest(current).andExpect(status().isOk());
    }

    // --- Au-dessus du plafond ---

    // Les familles expirées ou révoquées ne comptent pas : seule la plus ancienne famille active saute
    @Test
    public void loginOverCapRevokesOldestFamily() throws Exception {
        Cookie oldest = seedFamily(alice, 3);
        Cookie middle = seedFamily(alice, 2);
        Cookie newest = seedFamily(alice, 1);
        testSessions.create(
                alice, OffsetDateTime.now().minusDays(1), OffsetDateTime.now().minusMinutes(1));
        testSessions.revoke(testSessions.create(
                alice, OffsetDateTime.now().minusDays(1), OffsetDateTime.now().plusDays(7)));

        Cookie current = login(EMAIL);

        assertEquals(CAP, testSessions.activeFamilies(alice));
        refreshRequest(oldest).andExpect(status().isUnauthorized());
        refreshRequest(middle).andExpect(status().isOk());
        refreshRequest(newest).andExpect(status().isOk());
        // La famille du login n'est jamais évincée
        refreshRequest(current).andExpect(status().isOk());
    }

    // Une famille expirée ou révoquée ne compte pas dans le plafond : le login n'évince personne
    @Test
    public void expiredAndRevokedFamiliesDoNotCount() throws Exception {
        testSessions.create(
                alice, OffsetDateTime.now().minusDays(3), OffsetDateTime.now().minusMinutes(1));
        testSessions.revoke(testSessions.create(
                alice, OffsetDateTime.now().minusDays(2), OffsetDateTime.now().plusDays(7)));
        Cookie active = seedFamily(alice, 1);
        assertEquals(1, testSessions.activeFamilies(alice));
        int revokedBefore = countRevokedSessions();

        Cookie current = login(EMAIL);

        assertEquals(2, testSessions.activeFamilies(alice));
        assertEquals(revokedBefore, countRevokedSessions());
        refreshRequest(active).andExpect(status().isOk());
        refreshRequest(current).andExpect(status().isOk());
    }

    // « Plus ancienne » = dernière activité (dernier refresh), pas la date de connexion
    @Test
    public void oldestIsChosenByLastActivity() throws Exception {
        // Connectée il y a 10 jours mais active hier
        Cookie signedInLongAgoButActive = new Cookie(
                "refresh_token",
                testSessions.createRotated(
                        alice,
                        OffsetDateTime.now().minusDays(10),
                        OffsetDateTime.now().minusDays(1),
                        OffsetDateTime.now().plusDays(7)));
        // Connectée il y a 5 jours et restée inactive
        Cookie inactive = seedFamily(alice, 5);
        Cookie recent = seedFamily(alice, 2);

        Cookie current = login(EMAIL);

        assertEquals(CAP, testSessions.activeFamilies(alice));
        refreshRequest(inactive).andExpect(status().isUnauthorized());
        refreshRequest(signedInLongAgoButActive).andExpect(status().isOk());
        refreshRequest(recent).andExpect(status().isOk());
        refreshRequest(current).andExpect(status().isOk());
    }

    // Même dernière activité : la famille au plus petit family_id saute, toujours la même règle
    @Test
    public void tiedFamiliesAreEvictedInFamilyIdOrder() throws Exception {
        OffsetDateTime sameActivity = OffsetDateTime.now().minusDays(2);
        List<Cookie> tied = new ArrayList<>();
        for (int i = 0; i < CAP; i++) {
            tied.add(new Cookie(
                    "refresh_token",
                    testSessions.create(
                            alice, sameActivity, OffsetDateTime.now().plusDays(7))));
        }
        // Tri fait par PostgreSQL : l'ordre des UUID de Java (signé) n'est pas le même
        UUID smallest = jdbcTemplate.queryForObject(
                "SELECT family_id FROM user_sessions WHERE user_id = ? ORDER BY family_id LIMIT 1",
                UUID.class,
                alice.getId());

        login(EMAIL);

        assertEquals(CAP, testSessions.activeFamilies(alice));
        for (Cookie cookie : tied) {
            if (familyOf(cookie).equals(smallest)) {
                refreshRequest(cookie).andExpect(status().isUnauthorized());
            } else {
                refreshRequest(cookie).andExpect(status().isOk());
            }
        }
    }

    // --- Le refresh ne compte pas et n'évince pas ---

    @Test
    public void refreshDoesNotEvictNorCount() throws Exception {
        List<Cookie> devices = List.of(seedFamily(alice, 3), seedFamily(alice, 2), seedFamily(alice, 1));
        List<UUID> families = new ArrayList<>();
        for (Cookie device : devices) {
            families.add(familyOf(device));
        }

        // Deux rotations par appareil : le plafond n'est jamais appliqué au refresh
        for (int i = 0; i < devices.size(); i++) {
            Cookie afterFirst = refresh(devices.get(i));
            Cookie afterSecond = refresh(afterFirst);
            assertEquals(families.get(i), familyOf(afterSecond));
        }

        assertEquals(CAP, testSessions.activeFamilies(alice));
    }

    // Fermer l'onglet sans se déconnecter : l'appareil le plus ancien garde son accès tant qu'aucun login n'arrive
    @Test
    public void deviceKeepsItsRefreshWhenNoOtherLoginHappens() throws Exception {
        Cookie oldestDevice = seedFamily(alice, 3);
        seedFamily(alice, 2);
        seedFamily(alice, 1);

        Cookie afterRefresh = refresh(oldestDevice);

        refreshRequest(afterRefresh).andExpect(status().isOk());
        assertEquals(CAP, testSessions.activeFamilies(alice));
    }

    // --- Un plafond par utilisateur ---

    @Test
    public void capIsPerUserAndPerTenant() throws Exception {
        testUsers.create(OTHER_EMAIL, PASSWORD, User.Role.DRIVER);
        User bob = userRepository.findByEmail(OTHER_EMAIL).orElseThrow();
        jdbcTemplate.update("INSERT INTO tenants (id, name) VALUES (?, ?)", TENANT_B, "Entreprise B");
        User carol = testUsers.inTenant(TENANT_B).create(TENANT_B_EMAIL, PASSWORD, User.Role.DRIVER);
        // Leurs familles sont les plus anciennes de la base : une éviction globale les toucherait en premier
        List<Cookie> bobDevices = List.of(seedFamily(bob, 20), seedFamily(bob, 19), seedFamily(bob, 18));
        List<Cookie> carolDevices = List.of(seedFamily(carol, 20), seedFamily(carol, 19), seedFamily(carol, 18));
        Cookie aliceOldest = seedFamily(alice, 3);
        seedFamily(alice, 2);
        seedFamily(alice, 1);

        login(EMAIL);

        assertEquals(CAP, testSessions.activeFamilies(alice));
        refreshRequest(aliceOldest).andExpect(status().isUnauthorized());
        assertEquals(CAP, testSessions.activeFamilies(bob));
        assertEquals(CAP, testSessions.activeFamilies(carol));
        for (Cookie device : bobDevices) {
            refreshRequest(device).andExpect(status().isOk());
        }
        for (Cookie device : carolDevices) {
            refreshRequest(device).andExpect(status().isOk());
        }
    }

    // --- Plusieurs logins, état déjà au-dessus du plafond ---

    @Test
    public void repeatedLoginsKeepExactlyCap() throws Exception {
        List<Cookie> seeded = List.of(seedFamily(alice, 3), seedFamily(alice, 2), seedFamily(alice, 1));

        List<Cookie> logins = new ArrayList<>();
        for (int i = 0; i < 3; i++) {
            logins.add(login(EMAIL));
            assertEquals(CAP, testSessions.activeFamilies(alice));
        }

        // Les 3 plus anciennes (les familles de départ) sont parties, les 3 logins restent
        for (Cookie cookie : seeded) {
            refreshRequest(cookie).andExpect(status().isUnauthorized());
        }
        for (Cookie cookie : logins) {
            refreshRequest(cookie).andExpect(status().isOk());
        }
    }

    // Tout ce qui dépasse saute, pas une seule famille
    @Test
    public void loginTrimsDownToCapWhenAlreadyAbove() throws Exception {
        Cookie fifth = seedFamily(alice, 5);
        Cookie fourth = seedFamily(alice, 4);
        Cookie third = seedFamily(alice, 3);
        Cookie second = seedFamily(alice, 2);
        Cookie first = seedFamily(alice, 1);
        assertEquals(5, testSessions.activeFamilies(alice));

        Cookie current = login(EMAIL);

        assertEquals(CAP, testSessions.activeFamilies(alice));
        refreshRequest(fifth).andExpect(status().isUnauthorized());
        refreshRequest(fourth).andExpect(status().isUnauthorized());
        refreshRequest(third).andExpect(status().isUnauthorized());
        refreshRequest(second).andExpect(status().isOk());
        refreshRequest(first).andExpect(status().isOk());
        refreshRequest(current).andExpect(status().isOk());
    }

    // --- Concurrence ---

    @Test
    public void concurrentLoginsRespectCap() throws Exception {
        seedFamily(alice, 3);
        seedFamily(alice, 2);
        seedFamily(alice, 1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            List<Future<Cookie>> logins = new ArrayList<>();
            for (int i = 0; i < 2; i++) {
                logins.add(executor.submit(() -> {
                    start.await();
                    return login(EMAIL);
                }));
            }
            start.countDown();
            for (Future<Cookie> login : logins) {
                assertNotNull(login.get(60, TimeUnit.SECONDS));
            }
        } finally {
            executor.shutdownNow();
        }

        // Deux logins en même temps : le verrou sur l'utilisateur garantit le plafond exact
        assertEquals(CAP, testSessions.activeFamilies(alice));
    }

    // --- Helpers ---

    // Famille créée en base avec une seule session, dont la dernière activité date de daysAgo jours
    private Cookie seedFamily(User user, int daysAgo) {
        String token = testSessions.create(
                user,
                OffsetDateTime.now().minusDays(daysAgo),
                OffsetDateTime.now().plusDays(7));
        return new Cookie("refresh_token", token);
    }

    private Cookie login(String email) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/auth/login")
                        .header("User-Agent", "Laptop")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"" + PASSWORD + "\"}"))
                .andExpect(status().isOk())
                .andReturn();
        Cookie cookie = result.getResponse().getCookie("refresh_token");
        assertNotNull(cookie);
        return cookie;
    }

    private Cookie refresh(Cookie cookie) throws Exception {
        MvcResult result = refreshRequest(cookie).andExpect(status().isOk()).andReturn();
        Cookie rotated = result.getResponse().getCookie("refresh_token");
        assertNotNull(rotated);
        return rotated;
    }

    private ResultActions refreshRequest(Cookie cookie) throws Exception {
        return mockMvc.perform(
                post("/api/v1/auth/refresh").with(TestRequests.csrfToken()).cookie(cookie));
    }

    private int countRevokedSessions() {
        return jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM user_sessions WHERE user_id = ? AND revoked_at IS NOT NULL",
                Integer.class,
                alice.getId());
    }

    // Lecture directe en base de la famille du cookie
    private UUID familyOf(Cookie cookie) throws Exception {
        return jdbcTemplate.queryForObject(
                "SELECT family_id FROM user_sessions WHERE refresh_token_hash = ?",
                UUID.class,
                sha256Hex(cookie.getValue()));
    }

    private static String sha256Hex(String value) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
        return HexFormat.of().formatHex(digest);
    }
}
