package app.parkyn.repository;

import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class TenantRepository {

    private final JdbcClient jdbcClient;

    // Table sans tenant_id ni @TenantId : le filtre tenant ne s'applique pas, l'id doit venir de user.getTenantId() (le
    // principal), jamais de la requête HTTP
    public Optional<String> findNameById(UUID tenantId) {
        return jdbcClient
                .sql("SELECT name FROM tenants WHERE id = :id")
                .param("id", tenantId)
                .query(String.class)
                .optional();
    }
}
