package app.parkyn.repository;

import app.parkyn.model.Role;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RoleRepository extends JpaRepository<Role, UUID> {
    Optional<Role> findByNameAndTenantIdIsNull(String name);
}
