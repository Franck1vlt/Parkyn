package app.parkyn.dto;

import app.parkyn.model.User.Role;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Size;

public record UserUpdateRequest(
    String firstname,
    String lastname,
    // Absent ou null accepté ; si présent : email valide et non vide (@Email accepte "")
    @Email @Size(min = 1) String email,
    String password,
    Role role,
    Boolean active
) {}
