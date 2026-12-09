package app.parkyn.exception;

/**
 * Messages 404 « id inconnu », un par ressource. Partagés entre les services et le handler d'id mal formé :
 * un id mal formé répond exactement comme un UUID inconnu.
 */
public final class NotFoundMessages {

    public static final String USER = "Utilisateur introuvable";
    public static final String VEHICLE = "Vehicle not found";
    public static final String RESERVATION = "Reservation not found";
    public static final String NOTIFICATION = "Notification introuvable";
    public static final String SESSION = "Session introuvable";

    private NotFoundMessages() {
    }
}
