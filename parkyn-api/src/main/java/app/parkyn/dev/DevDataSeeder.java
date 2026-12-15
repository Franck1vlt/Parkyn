package app.parkyn.dev;

import app.parkyn.model.Reservation;
import app.parkyn.model.Reservation.Condition;
import app.parkyn.model.User;
import app.parkyn.model.Vehicle;
import app.parkyn.model.Vehicle.VehicleCondition;
import app.parkyn.model.Vehicle.VehicleStatus;
import app.parkyn.repository.ReservationRepository;
import app.parkyn.repository.UserRepository;
import app.parkyn.repository.VehicleRepository;
import app.parkyn.service.RoleAssignmentService;
import app.parkyn.tenant.TenantContext;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Jeu de données de développement : deux entreprises avec un admin, un agent, un conducteur,
 * des véhicules et des réservations. N'existe qu'avec le profil dev ; un tenant déjà semé est ignoré.
 */
@Component
@Profile("dev")
public class DevDataSeeder implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DevDataSeeder.class);

    private static final int MIN_PASSWORD_LENGTH = 12;
    private static final int MAX_PASSWORD_LENGTH = 128;

    private record VehicleSeed(String plate, String brand, String model, int year, int mileage, VehicleStatus status) {}

    private record TenantSeed(UUID id, String name, String domain, List<VehicleSeed> vehicles) {}

    // Les véhicules disponibles passent avant celui en maintenance : les réservations utilisent les premiers
    private static final List<TenantSeed> TENANTS = List.of(
            new TenantSeed(
                    UUID.fromString("00000000-0000-0000-0000-000000000d01"),
                    "Parkyn Rent",
                    "rent.parkyn.test",
                    List.of(
                            new VehicleSeed("RE-101-NT", "Renault", "Clio", 2022, 24000, VehicleStatus.AVAILABLE),
                            new VehicleSeed("RE-102-NT", "Peugeot", "208", 2023, 12000, VehicleStatus.AVAILABLE),
                            new VehicleSeed("RE-103-NT", "Citroen", "C3", 2021, 41000, VehicleStatus.AVAILABLE),
                            new VehicleSeed("RE-104-NT", "Toyota", "Yaris", 2020, 68000, VehicleStatus.MAINTENANCE))),
            new TenantSeed(
                    UUID.fromString("00000000-0000-0000-0000-000000000d02"),
                    "Parkyn Logistics",
                    "logistics.parkyn.test",
                    List.of(
                            new VehicleSeed("LG-201-TC", "Renault", "Master", 2022, 55000, VehicleStatus.AVAILABLE),
                            new VehicleSeed("LG-202-TC", "Peugeot", "Boxer", 2021, 73000, VehicleStatus.AVAILABLE),
                            new VehicleSeed("LG-203-TC", "Ford", "Transit", 2019, 120000, VehicleStatus.MAINTENANCE))));

    private final String password;
    private final JdbcClient jdbcClient;
    private final PasswordEncoder passwordEncoder;
    private final UserRepository userRepository;
    private final VehicleRepository vehicleRepository;
    private final ReservationRepository reservationRepository;
    private final RoleAssignmentService roleAssignmentService;
    private final TransactionTemplate transaction;

    public DevDataSeeder(
            @Value("${parkyn.dev-seed.password:}") String password,
            JdbcClient jdbcClient,
            PasswordEncoder passwordEncoder,
            UserRepository userRepository,
            VehicleRepository vehicleRepository,
            ReservationRepository reservationRepository,
            RoleAssignmentService roleAssignmentService,
            PlatformTransactionManager transactionManager) {
        // Vérifié en premier : un mot de passe invalide bloque le démarrage avant tout accès à la base
        requireValidPassword(password);
        this.password = password;
        this.jdbcClient = jdbcClient;
        this.passwordEncoder = passwordEncoder;
        this.userRepository = userRepository;
        this.vehicleRepository = vehicleRepository;
        this.reservationRepository = reservationRepository;
        this.roleAssignmentService = roleAssignmentService;
        this.transaction = new TransactionTemplate(transactionManager);
    }

    // Le message ne cite jamais la valeur reçue, ni sa longueur
    private static void requireValidPassword(String candidate) {
        if (candidate == null || candidate.isBlank()) {
            throw new IllegalStateException(
                    "Profil dev : la variable DEV_SEED_PASSWORD est absente ou vide (12 à 128 caractères attendus).");
        }
        if (candidate.length() < MIN_PASSWORD_LENGTH || candidate.length() > MAX_PASSWORD_LENGTH) {
            throw new IllegalStateException("Profil dev : DEV_SEED_PASSWORD doit contenir entre 12 et 128 caractères.");
        }
    }

    // Volontairement sans @Transactional : chaque tenant a sa transaction, ouverte sous son propre tenant
    @Override
    public void run(String... args) {
        for (TenantSeed tenant : TENANTS) {
            TenantContext.runAs(tenant.id(), () -> transaction.executeWithoutResult(status -> seed(tenant)));
        }
    }

    private void seed(TenantSeed tenant) {
        // Le compte admin du tenant sert de marqueur : s'il existe, rien n'est touché
        if (userRepository.findByEmail("admin@" + tenant.domain()).isPresent()) {
            log.info("Jeu de données dev déjà présent pour {} : ignoré", tenant.name());
            return;
        }

        jdbcClient
                .sql("INSERT INTO tenants (id, name) VALUES (:id, :name) ON CONFLICT (id) DO NOTHING")
                .param("id", tenant.id())
                .param("name", tenant.name())
                .update();

        User admin = createUser(tenant, "admin", "Admin", User.Role.ADMIN);
        User agent = createUser(tenant, "agent", "Agent", User.Role.AGENT);
        User driver = createUser(tenant, "driver", "Driver", User.Role.DRIVER);

        List<Vehicle> vehicles = new ArrayList<>();
        for (VehicleSeed seed : tenant.vehicles()) {
            vehicles.add(createVehicle(seed));
        }
        createReservations(vehicles, driver, agent);

        log.info("Jeu de données dev créé pour {} (admin : {})", tenant.name(), admin.getEmail());
    }

    private User createUser(TenantSeed tenant, String localPart, String lastName, User.Role role) {
        User user = new User();
        user.setEmail(localPart + "@" + tenant.domain());
        user.setFirstName(tenant.name());
        user.setLastName(lastName);
        user.setHashedPwd(passwordEncoder.encode(password));
        // Compte actif et déjà vérifié : aucun jeton de vérification n'est créé
        user.setActive(true);
        // User.Role sert ici de clé de nom de rôle système, jamais de décision d'accès
        roleAssignmentService.assign(user, role);
        return userRepository.save(user);
    }

    private Vehicle createVehicle(VehicleSeed seed) {
        Vehicle vehicle = new Vehicle();
        vehicle.setPlateNumber(seed.plate());
        vehicle.setBrand(seed.brand());
        vehicle.setModel(seed.model());
        vehicle.setYear(seed.year());
        vehicle.setMileageKM(seed.mileage());
        vehicle.setCondition(VehicleCondition.GOOD);
        vehicle.setStatus(seed.status());
        vehicle.setCommissionedAt(LocalDate.of(seed.year(), 1, 15));
        return vehicleRepository.save(vehicle);
    }

    // Une réservation par statut ; la même voiture sert la terminée, l'en cours et l'à venir sans chevauchement
    private void createReservations(List<Vehicle> vehicles, User driver, User agent) {
        OffsetDateTime now = OffsetDateTime.now();
        Vehicle first = vehicles.get(0);
        Vehicle second = vehicles.get(1);

        // Terminée : remise puis retour dans le passé
        Reservation returned = reservation(first, driver, agent, now.minusDays(10), now.minusDays(8));
        returned.setHandedOverAt(now.minusDays(10));
        returned.setHandedOverBy(agent);
        returned.setMileageStart(first.getMileageKM());
        returned.setReturnedAt(now.minusDays(8));
        returned.setMileageEnd(first.getMileageKM() + 180);
        returned.setConditionAfter(Condition.GOOD);
        returned.setDamageReported(false);

        // En cours : véhicule remis, pas encore rendu
        Reservation inProgress = reservation(first, driver, agent, now.minusDays(1), now.plusDays(2));
        inProgress.setHandedOverAt(now.minusDays(1));
        inProgress.setHandedOverBy(agent);
        inProgress.setMileageStart(first.getMileageKM() + 180);

        // Annulée : sur un autre véhicule, elle ne bloque plus son créneau
        Reservation cancelled = reservation(second, driver, agent, now.plusDays(1), now.plusDays(3));
        cancelled.setCancelledAt(now.minusHours(6));
        cancelled.setCancelledBy(agent);

        // À venir : après l'annulée, sur le même véhicule
        Reservation upcoming = reservation(second, driver, agent, now.plusDays(5), now.plusDays(7));

        reservationRepository.saveAll(List.of(returned, inProgress, cancelled, upcoming));
    }

    private Reservation reservation(
            Vehicle vehicle, User driver, User agent, OffsetDateTime start, OffsetDateTime end) {
        Reservation reservation = new Reservation();
        reservation.setVehicle(vehicle);
        reservation.setDriver(driver);
        reservation.setAgent(agent);
        reservation.setCreatedBy(agent);
        reservation.setStartDate(start);
        reservation.setEndDate(end);
        reservation.setConditionBefore(Condition.GOOD);
        return reservation;
    }
}
