package app.parkyn.service;

import app.parkyn.dto.UserRequest;
import app.parkyn.dto.UserResponse;
import app.parkyn.dto.UserUpdateRequest;
import app.parkyn.exception.NotFoundMessages;
import app.parkyn.model.User;
import app.parkyn.repository.UserRepository;
import app.parkyn.security.authorization.AccessDecision;
import app.parkyn.security.authorization.UserAccessPolicy;
import app.parkyn.security.authorization.UserAction;
import jakarta.persistence.criteria.Predicate;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.hibernate.exception.ConstraintViolationException;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@RequiredArgsConstructor
public class UserService {

    // Un administrateur = utilisateur actif qui détient cette permission (scope non filtré : PLATFORM viendra plus
    // tard)
    public static final String ADMIN_PERMISSION = "roles:manage";
    private static final String LAST_ADMIN_MESSAGE =
            "Impossible : l'entreprise doit garder au moins un administrateur actif";

    private static final String EMAIL_TAKEN_MESSAGE = "Cette adresse email est déjà utilisée";
    // Unicité de l'email : index sur lower(email) de V7 (la contrainte UNIQUE de V1 est supprimée en V21)
    private static final String EMAIL_INDEX_NAME = "idx_users_email_lower";
    private static final Set<String> EMAIL_UNIQUE_CONSTRAINTS = Set.of(EMAIL_INDEX_NAME);

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final UserAccessPolicy userAccessPolicy;
    private final RoleAssignmentService roleAssignmentService;
    private final SessionService sessionService;

    private static final String SELF_DEACTIVATION_MESSAGE = "Vous ne pouvez pas désactiver votre propre compte";

    @Transactional
    public Page<UserResponse> getUsers(User.Role role, Pageable pageable) {
        Specification<User> spec = (root, query, cb) -> {
            query.distinct(true);
            var predicates = new java.util.ArrayList<jakarta.persistence.criteria.Predicate>();
            if (role != null) {
                var roles = root.join("roles");
                predicates.add(cb.equal(roles.get("name"), role.name()));
                predicates.add(cb.isNull(roles.get("tenantId")));
            }
            return cb.and(predicates.toArray(new jakarta.persistence.criteria.Predicate[0]));
        };
        return userRepository.findAll(spec, pageable).map(UserResponse::from);
    }

    @Transactional
    public UserResponse addUser(User currentUser, UserRequest request) {
        enforce(userAccessPolicy.decideRoleAssignment(currentUser, request.role()));

        if (userRepository.existsByEmailInAnyTenant(User.normalizeEmail(request.email()))) {
            throw new ResponseStatusException(HttpStatusCode.valueOf(409), "Email already in use");
        }

        User user = new User();
        user.setFirstName(request.firstname());
        user.setLastName(request.lastname());
        user.setEmail(request.email());
        user.setHashedPwd(passwordEncoder.encode(request.password()));
        roleAssignmentService.assign(user, request.role());
        user.setActive(request.active());
        return UserResponse.from(userRepository.saveAndFlush(user));
    }

    @Transactional
    public UserResponse getUserById(User currentUser, UUID id) {
        User target = userRepository
                .findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, NotFoundMessages.USER));

        enforce(userAccessPolicy.decide(currentUser, UserAction.READ, target));

        return UserResponse.from(target);
    }

    @Transactional
    public UserResponse updateUserById(User currentUser, UUID id, UserUpdateRequest request) {

        User user = findActiveUser(id);
        enforce(userAccessPolicy.decide(currentUser, UserAction.UPDATE, user));
        enforce(userAccessPolicy.decideRoleAssignment(currentUser, request.role()));
        if (Boolean.FALSE.equals(request.active())) rejectSelfDeactivation(currentUser, user);
        boolean removesAdminRole = Boolean.FALSE.equals(request.active())
                || (request.role() != null && !roleAssignmentService.grants(request.role(), ADMIN_PERMISSION));
        rejectLastAdminRemoval(user, removesAdminRole);
        rejectEmailTaken(user, request.email());

        if (request.firstname() != null) user.setFirstName(request.firstname());
        if (request.lastname() != null) user.setLastName(request.lastname());
        if (request.email() != null) user.setEmail(request.email());
        if (request.password() != null) user.setHashedPwd(passwordEncoder.encode(request.password()));
        if (request.role() != null) roleAssignmentService.assign(user, request.role());
        if (request.active() != null) user.setActive(request.active());
        // Compte désactivé : ses sessions sont révoquées tout de suite, sans attendre le prochain refresh
        if (Boolean.FALSE.equals(request.active())) sessionService.revokeAll(user);
        try {
            return UserResponse.from(userRepository.saveAndFlush(user));
        } catch (DataIntegrityViolationException e) {
            // Course : l'index unique refuse un email pris entre le contrôle et l'écriture
            if (isEmailIndexViolation(e)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, EMAIL_TAKEN_MESSAGE);
            }
            throw e;
        }
    }

    @Transactional
    public void deleteUserById(User currentUser, UUID id) {
        User user = findActiveUser(id);
        enforce(userAccessPolicy.decide(currentUser, UserAction.DELETE, user));
        rejectSelfDeactivation(currentUser, user);
        rejectLastAdminRemoval(user, true);

        user.setActive(false);
        userRepository.save(user);
        sessionService.revokeAll(user);
    }

    @Transactional
    public Page<UserResponse> getDrivers(String search, Pageable pageable) {
        Specification<User> spec = (root, query, cb) -> {
            query.distinct(true);
            var predicates = new java.util.ArrayList<Predicate>();
            predicates.add(cb.equal(root.get("status"), User.Status.ACTIVE));
            var roles = root.join("roles");
            predicates.add(cb.equal(roles.get("name"), User.Role.DRIVER.name()));
            predicates.add(cb.isNull(roles.get("tenantId")));
            if (search != null && !search.isBlank()) {
                String pattern = "%" + search.toLowerCase() + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("firstName")), pattern),
                        cb.like(cb.lower(root.get("lastName")), pattern)));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };
        return userRepository.findAll(spec, pageable).map(UserResponse::from);
    }

    @Transactional
    public UserResponse reactivateUserById(User currentUser, UUID id) {
        User user = userRepository
                .findById(id)
                .filter(v -> v.getStatus() == User.Status.DISABLED)
                .orElseThrow(() -> new ResponseStatusException(HttpStatusCode.valueOf(404), NotFoundMessages.USER));
        enforce(userAccessPolicy.decide(currentUser, UserAction.REACTIVATE, user));
        user.setActive(true);
        return UserResponse.from(userRepository.save(user));
    }

    private User findActiveUser(UUID id) {
        return userRepository
                .findById(id)
                .filter(v -> v.getStatus() == User.Status.ACTIVE)
                .orElseThrow(() -> new ResponseStatusException(HttpStatusCode.valueOf(404), NotFoundMessages.USER));
    }

    // Refuse (409) un email déjà pris dans n'importe quel tenant ; sans effet si l'email ne change pas
    private void rejectEmailTaken(User target, String requestedEmail) {
        if (requestedEmail == null) return;
        String normalized = User.normalizeEmail(requestedEmail);
        if (normalized.equals(target.getEmail())) return;
        if (userRepository.existsByEmailInAnyTenant(normalized)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, EMAIL_TAKEN_MESSAGE);
        }
    }

    // Vrai si la violation porte sur l'unicité de l'email (les autres ne sont pas converties)
    private boolean isEmailIndexViolation(DataIntegrityViolationException e) {
        for (Throwable cause = e; cause != null; cause = cause.getCause()) {
            if (cause instanceof ConstraintViolationException cve && cve.getConstraintName() != null) {
                return EMAIL_UNIQUE_CONSTRAINTS.contains(cve.getConstraintName().toLowerCase(Locale.ROOT));
            }
            if (cause.getCause() == cause) break;
        }
        // Repli : le nom n'est pas fourni par Hibernate, on cherche dans le message de la cause racine
        String message = NestedExceptionUtils.getMostSpecificCause(e).getMessage();
        return message != null && EMAIL_UNIQUE_CONSTRAINTS.stream().anyMatch(message::contains);
    }

    // Refuse (409) qu'un utilisateur désactive son propre compte
    private void rejectSelfDeactivation(User currentUser, User target) {
        if (currentUser.getId().equals(target.getId())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, SELF_DEACTIVATION_MESSAGE);
        }
    }

    // Refuse (409) de retirer le dernier admin actif ; on ne verrouille que si l'opération peut retirer un admin
    private void rejectLastAdminRemoval(User target, boolean removesAdminRole) {
        if (!removesAdminRole) return;
        if (!userRepository.findPermissionCodesByUserId(target.getId()).contains(ADMIN_PERMISSION)) return;

        // Verrou sur tous les admins actifs, puis recomptage : une opération concurrente a pu en retirer un
        boolean anotherAdminRemains =
                userRepository
                        .findActiveHoldersForUpdate(target.getTenantId(), User.Status.ACTIVE, ADMIN_PERMISSION)
                        .stream()
                        .anyMatch(admin -> !admin.getId().equals(target.getId()));
        if (!anotherAdminRemains) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, LAST_ADMIN_MESSAGE);
        }
    }

    private void enforce(AccessDecision decision) {
        switch (decision) {
            case AccessDecision.Granted g -> {}
            case AccessDecision.Denied d -> throw new ResponseStatusException(HttpStatus.FORBIDDEN, d.reason());
            case AccessDecision.NotFound n ->
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, NotFoundMessages.USER);
        }
    }
}
