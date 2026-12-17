package app.parkyn.service;

import app.parkyn.model.User;
import app.parkyn.repository.RoleRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class RoleAssignmentService {

    private final PermissionService permissionService;
    private final RoleRepository roleRepository;

    // Le rôle système demandé porte-t-il cette permission ? (décision par les permissions, pas par le nom)
    public boolean grants(User.Role role, String permissionCode) {
        return roleRepository
                .findByNameAndTenantIdIsNull(role.name())
                .orElseThrow(() -> new IllegalStateException("Role système introuvable : " + role.name()))
                .getPermissions()
                .stream()
                .anyMatch(p -> permissionCode.equals(p.getCode()));
    }

    public void assign(User user, User.Role role) {
        var systemRole = roleRepository
                .findByNameAndTenantIdIsNull(role.name())
                .orElseThrow(() -> new IllegalStateException("Role système introuvable : " + role.name()));
        user.getRoles().clear();
        user.getRoles().add(systemRole);

        if (user.getId() != null) {
            permissionService.evict(user.getId());
        }
    }
}
