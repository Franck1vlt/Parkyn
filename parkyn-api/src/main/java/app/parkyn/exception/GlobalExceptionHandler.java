package app.parkyn.exception;

import app.parkyn.controller.AuthController;
import app.parkyn.controller.NotificationController;
import app.parkyn.controller.ReservationController;
import app.parkyn.controller.UserController;
import app.parkyn.controller.VehicleController;
import app.parkyn.dto.ValidationErrorResponse;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AccountStatusException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.validation.BindingResult;
import org.springframework.validation.FieldError;
import org.springframework.validation.ObjectError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingPathVariableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.server.ResponseStatusException;

@RestControllerAdvice
public class GlobalExceptionHandler {

    // Ressource portée par chaque contrôleur à variable de chemin {id}
    private static final Map<Class<?>, String> NOT_FOUND_MESSAGE_BY_CONTROLLER = Map.of(
            UserController.class, NotFoundMessages.USER,
            VehicleController.class, NotFoundMessages.VEHICLE,
            ReservationController.class, NotFoundMessages.RESERVATION,
            NotificationController.class, NotFoundMessages.NOTIFICATION,
            AuthController.class, NotFoundMessages.SESSION);

    /**
     * Mauvais crendentials (email ou mot de passe incorrect)
     * @return - 401 Unauthorized
     */
    @ExceptionHandler(BadCredentialsException.class)
    public ResponseEntity<String> handleBadCredentials(BadCredentialsException e) {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body("Email ou mot de passe incorrect");
    }

    /**
     * Compte désactivé ou verrouillé
     * @return - 401 Unauthorized
     */
    @ExceptionHandler(AccountStatusException.class)
    public ResponseEntity<String> handleAccountStatus(AccountStatusException e) {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body("Email ou mot de passe incorrect");
    }

    /**
     * Token invalide ou expiré
     * @return - 401 Unauthorized
     */
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<String> handleResponseStatus(ResponseStatusException ex) {
        return ResponseEntity.status(ex.getStatusCode()).body(ex.getReason());
    }

    /**
     * Validation @Valid échouée (ex: email non valide, mot de passe trop court, etc...)
     * @return - 400 Bad Request, JSON { "errors": { "champ": ["message", ...] } }
     */
    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ValidationErrorResponse> handleValidation(MethodArgumentNotValidException ex) {
        BindingResult binding = ex.getBindingResult();
        Map<String, List<String>> errors = new TreeMap<>();
        for (FieldError error : binding.getFieldErrors()) {
            errors.computeIfAbsent(jsonName(binding.getTarget(), error.getField()), key -> new ArrayList<>())
                    .add(error.getDefaultMessage());
        }
        for (ObjectError error : binding.getGlobalErrors()) {
            errors.computeIfAbsent(ValidationErrorResponse.GLOBAL_KEY, key -> new ArrayList<>())
                    .add(error.getDefaultMessage());
        }
        // Bean Validation ne garantit pas l'ordre des violations : tri pour une réponse stable
        errors.values().forEach(Collections::sort);
        return ResponseEntity.badRequest()
                .contentType(MediaType.APPLICATION_JSON)
                .body(new ValidationErrorResponse(errors));
    }

    /**
     * Id de chemin qui n'est pas un UUID : même 404 qu'un UUID inconnu, pour ne rien révéler.
     * Un query param mal formé garde le 400 par défaut de Spring.
     * @return - 404 Not Found (texte), ou 400 sans corps
     */
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<String> handleTypeMismatch(
            MethodArgumentTypeMismatchException ex, HandlerMethod handler, HttpServletResponse response)
            throws IOException {
        if (ex.getParameter().hasParameterAnnotation(PathVariable.class)) {
            String message = notFoundMessageFor(handler);
            if (message != null) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND).body(message);
            }
        }
        return badRequestLikeSpring(response);
    }

    /**
     * Id de chemin blanc (« %20 ») : Spring le convertit en null puis lève cette exception ; même 404 qu'un UUID inconnu.
     * @return - 404 Not Found (texte), ou 400 sans corps
     */
    @ExceptionHandler(MissingPathVariableException.class)
    public ResponseEntity<String> handleMissingPathVariable(
            MissingPathVariableException ex, HandlerMethod handler, HttpServletResponse response) throws IOException {
        if (ex.isMissingAfterConversion()) {
            String message = notFoundMessageFor(handler);
            if (message != null) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND).body(message);
            }
        }
        return badRequestLikeSpring(response);
    }

    // Message 404 de la ressource du contrôleur ; null si le contrôleur n'est pas dans la correspondance
    private String notFoundMessageFor(HandlerMethod handler) {
        return handler == null ? null : NOT_FOUND_MESSAGE_BY_CONTROLLER.get(handler.getBeanType());
    }

    // Même réponse que le traitement par défaut de Spring (sendError 400) ; null : la réponse est déjà écrite
    private ResponseEntity<String> badRequestLikeSpring(HttpServletResponse response) throws IOException {
        response.sendError(HttpServletResponse.SC_BAD_REQUEST);
        return null;
    }

    // Nom JSON du champ (@JsonProperty) ; à défaut, le nom Java (aussi pour un chemin imbriqué)
    private String jsonName(Object target, String field) {
        if (target == null) {
            return field;
        }
        try {
            JsonProperty annotation = target.getClass().getDeclaredField(field).getAnnotation(JsonProperty.class);
            return annotation == null || annotation.value().isEmpty() ? field : annotation.value();
        } catch (NoSuchFieldException e) {
            return field;
        }
    }
}
