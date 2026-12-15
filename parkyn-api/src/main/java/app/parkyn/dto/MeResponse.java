package app.parkyn.dto;

import app.parkyn.model.User;
import app.parkyn.model.User.Role;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

public record MeResponse(
        UUID id,
        String firstname,
        String lastname,
        String email,
        Role role,
        List<String> permissions,
        @JsonProperty("tenant_name") String tenantName) {
    public static MeResponse from(User user, Collection<String> permissions, String tenantName) {
        // Copie dédoublonnée et triée : ordre stable, indépendant du cache
        List<String> sortedPermissions =
                permissions.stream().distinct().sorted().toList();
        return new MeResponse(
                user.getId(),
                user.getFirstName(),
                user.getLastName(),
                user.getEmail(),
                user.getRole(),
                sortedPermissions,
                tenantName);
    }
}
