package app.parkyn;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.fail;

import app.parkyn.dto.UserUpdateRequest;
import app.parkyn.model.User;
import app.parkyn.repository.UserRepository;
import app.parkyn.service.UserService;
import app.parkyn.tenant.TenantContext;
import java.util.UUID;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

/**
 * Règle du dernier administrateur testée directement sur UserService, sans passer par JwtAuthFilter.
 * L'acteur est un admin déjà désactivé en SQL : il ne compte pas, et prouve que le service se défend seul.
 */
@IntegrationTest
class LastAdminServiceTest {

    private static final UUID TENANT_A = UUID.fromString("00000000-0000-0000-0000-00000000000a");
    // Phrase écrite en littéral : le test ne dépend pas de la constante de production
    private static final String LAST_ADMIN_MESSAGE =
            "Impossible : l'entreprise doit garder au moins un administrateur actif";

    @Autowired
    UserService userService;

    @Autowired
    UserRepository userRepository;

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    PasswordEncoder passwordEncoder;

    @Autowired
    PlatformTransactionManager transactionManager;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private TestUsers testUsersA;

    @BeforeEach
    void setUp() {
        jdbc.update("INSERT INTO tenants (id, name) VALUES (?, ?)", TENANT_A, "Entreprise A");
        testUsersA = new TestUsers(userRepository, jdbc, passwordEncoder).inTenant(TENANT_A);
    }

    @AfterEach
    void tearDown() {
        executor.shutdownNow();
    }

    @Test
    void deleteOfLastActiveAdminIsRefused() {
        User lastAdmin = testUsersA.createWithoutPassword("admin@a.test", User.Role.ADMIN);
        User disabledActor = createDisabledAdmin("actor@a.test");

        ResponseStatusException error = assertThrows(
                ResponseStatusException.class,
                () -> inTenantTransaction(() -> userService.deleteUserById(
                        userRepository.findById(disabledActor.getId()).orElseThrow(), lastAdmin.getId())));

        assertLastAdminRefusal(error);
        assertEquals("ACTIVE", statusOf(lastAdmin.getId()));
    }

    @Test
    void deactivateByUpdateOfLastActiveAdminIsRefused() {
        User lastAdmin = testUsersA.createWithoutPassword("admin@a.test", User.Role.ADMIN);
        User disabledActor = createDisabledAdmin("actor@a.test");
        UserUpdateRequest deactivation = new UserUpdateRequest(null, null, null, null, null, false);

        ResponseStatusException error = assertThrows(
                ResponseStatusException.class,
                () -> inTenantTransaction(() -> userService.updateUserById(
                        userRepository.findById(disabledActor.getId()).orElseThrow(),
                        lastAdmin.getId(),
                        deactivation)));

        assertLastAdminRefusal(error);
        assertEquals("ACTIVE", statusOf(lastAdmin.getId()));
    }

    @Test
    @Timeout(60)
    void concurrentDeactivationWaitsForLockThenFails() throws Exception {
        User target = testUsersA.createWithoutPassword("admin@a.test", User.Role.ADMIN);
        User otherAdmin = testUsersA.createWithoutPassword("admin2@a.test", User.Role.ADMIN);
        User disabledActor = createDisabledAdmin("actor@a.test");

        Future<?> deactivation;
        // Ce test joue le rôle d'une opération concurrente : il verrouille l'autre admin actif et garde le verrou
        try {
            deactivation = new TransactionTemplate(transactionManager).execute(txStatus -> {
                jdbc.queryForList(
                        "SELECT id FROM users WHERE tenant_id = ? AND status = 'ACTIVE' AND id = ? "
                                + "AND id IN (SELECT ur.user_id FROM user_roles ur "
                                + "JOIN role_permissions rp ON rp.role_id = ur.role_id "
                                + "JOIN permissions p ON p.id = rp.permission_id WHERE p.code = 'roles:manage') "
                                + "ORDER BY id FOR UPDATE",
                        UUID.class,
                        TENANT_A,
                        otherAdmin.getId());

                Future<?> running = executor.submit(() -> inTenantTransaction(() -> userService.deleteUserById(
                        userRepository.findById(disabledActor.getId()).orElseThrow(), target.getId())));

                awaitSessionBlockedOnLock(running);

                // L'autre admin disparaît pendant l'attente : la cible devient le dernier admin actif
                jdbc.update("UPDATE users SET status = 'DISABLED' WHERE id = ?", otherAdmin.getId());
                return running;
            });
        } catch (RuntimeException | Error e) {
            executor.shutdownNow();
            throw e;
        }

        ExecutionException error = assertThrows(ExecutionException.class, () -> deactivation.get(10, TimeUnit.SECONDS));
        assertLastAdminRefusal(assertInstanceOf(ResponseStatusException.class, error.getCause()));
        assertEquals("ACTIVE", statusOf(target.getId()));
        assertEquals("DISABLED", statusOf(otherAdmin.getId()));
    }

    // --- Outils ---

    private void assertLastAdminRefusal(ResponseStatusException error) {
        assertEquals(409, error.getStatusCode().value());
        assertEquals(LAST_ADMIN_MESSAGE, error.getReason());
    }

    // Admin du tenant A marqué inactif en SQL, après création : l'objet User reste utilisable comme acteur
    private User createDisabledAdmin(String email) {
        User admin = testUsersA.createWithoutPassword(email, User.Role.ADMIN);
        jdbc.update("UPDATE users SET status = 'DISABLED' WHERE id = ?", admin.getId());
        return admin;
    }

    // Transaction ouverte DANS runAs (le tenant est lu à l'ouverture de la session) ; les rôles de l'acteur se chargent
    // dedans
    private void inTenantTransaction(Runnable action) {
        TenantContext.runAs(
                TENANT_A,
                () -> new TransactionTemplate(transactionManager).executeWithoutResult(txStatus -> action.run()));
    }

    private String statusOf(UUID userId) {
        return jdbc.queryForObject("SELECT status FROM users WHERE id = ?", String.class, userId);
    }

    // Preuve déterministe : une autre session attend un verrou (pas de filtre sur state, non fiable en attente)
    private void awaitSessionBlockedOnLock(Future<?> running) {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        while (System.nanoTime() < deadline) {
            if (running.isDone()) {
                fail("La désactivation s'est terminée avant d'attendre un verrou : " + outcomeOf(running));
            }
            Integer waiting = jdbc.queryForObject(
                    "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() "
                            + "AND pid <> pg_backend_pid() AND wait_event_type = 'Lock'",
                    Integer.class);
            if (waiting != null && waiting > 0) {
                return;
            }
            sleep(50);
        }
        fail("La désactivation n'attend aucun verrou : le verrou des admins actifs manque");
    }

    private static String outcomeOf(Future<?> done) {
        try {
            done.get(0, TimeUnit.SECONDS);
            return "aucune erreur";
        } catch (ExecutionException e) {
            return String.valueOf(e.getCause());
        } catch (Exception e) {
            return String.valueOf(e);
        }
    }

    private static void sleep(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }
}
