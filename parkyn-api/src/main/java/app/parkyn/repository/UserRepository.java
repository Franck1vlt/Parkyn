package app.parkyn.repository;

import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import app.parkyn.model.User;
import jakarta.persistence.LockModeType;

public interface UserRepository extends JpaRepository<User, UUID>, JpaSpecificationExecutor<User> {
    @EntityGraph(attributePaths = "roles")
    Optional<User> findByEmail(String email);

    // SQL natif, donc volontairement non filtré par tenant : un email est unique dans toute l'application
    // (la connexion le cherche avant de connaître le tenant). Sans cela, un email pris par une autre
    // entreprise passerait la vérification puis échouerait sur l'index unique (500 au lieu de 409).
    @Query(value = "SELECT EXISTS (SELECT 1 FROM users WHERE lower(email) = lower(:email))", nativeQuery = true)
    boolean existsByEmailInAnyTenant(@Param("email") String email);

    // Verrou d'écriture sur la ligne de l'utilisateur jusqu'à la fin de la transaction : sérialise ses logins simultanés
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT u FROM User u WHERE u.id = :id")
    Optional<User> findByIdForUpdate(@Param("id") UUID id);

    @Query("""
    SELECT DISTINCT u
    FROM User u
    JOIN u.roles r
    WHERE r.name IN :names AND r.tenantId IS NULL
    """)
    List<User> findByNamesAndNoTenant(@Param("names") List<String> names);

    @Query("""
    SELECT p.code FROM User u
    JOIN u.roles r
    JOIN r.permissions p
    WHERE u.id = :userId AND (r.tenantId IS NULL OR r.tenantId = u.tenantId)
    """)
    Set<String> findPermissionCodesByUserId(@Param("userId") UUID userId);

    // Admins actifs du tenant, verrouillés (SELECT ... FOR UPDATE) jusqu'à la fin de la transaction, triés par id
    // pour que deux transactions les verrouillent dans le même ordre. Un rôle compte s'il est système ou du tenant de l'utilisateur. Le IN évite DISTINCT, interdit avec FOR UPDATE.
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
    SELECT u FROM User u
    WHERE u.tenantId = :tenantId AND u.status = :status
      AND u.id IN (
        SELECT u2.id FROM User u2
        JOIN u2.roles r
        JOIN r.permissions p
        WHERE p.code = :permissionCode AND (r.tenantId IS NULL OR r.tenantId = u2.tenantId))
    ORDER BY u.id
    """)
    List<User> findActiveHoldersForUpdate(@Param("tenantId") UUID tenantId,
                                          @Param("status") User.Status status,
                                          @Param("permissionCode") String permissionCode);

}
