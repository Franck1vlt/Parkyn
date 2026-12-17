package app.parkyn.dto;

import app.parkyn.model.User.Role;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record UserUpdateRequest(
        String firstname,
        String lastname,
        // Absent ou null accepté ; si présent : email valide et non vide (@Email accepte "")
        @Email @Pattern(regexp = ".*\\S.*", message = "L'email ne peut pas être vide")
        String email,
        // Absent ou null accepté (hash inchangé) ; si présent : 12 à 128 caractères, pas uniquement des espaces
        @Size(min = 12, max = 128)
        @Pattern(regexp = ".*\\S.*", message = "Le mot de passe ne peut pas être composé uniquement d'espaces")
        String password,

        Role role,
        Boolean active) {}
