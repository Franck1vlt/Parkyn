package app.parkyn.dto;

import app.parkyn.model.User;
import app.parkyn.model.User.Role;
import jakarta.validation.constraints.Email;
import java.time.OffsetDateTime;
import java.util.UUID;

public record UserResponse(
        UUID id,
        String firstname,
        String lastname,
        @Email String email,
        Role role,
        boolean active,
        OffsetDateTime createdAt) {
    public static UserResponse from(User user) {
        return new UserResponse(
                user.getId(),
                user.getFirstName(),
                user.getLastName(),
                user.getEmail(),
                user.getRole(),
                user.isActive(),
                user.getCreatedAt());
    }
}
