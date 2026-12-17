package app.parkyn.security;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import app.parkyn.ParkynApiApplication;
import app.parkyn.TestcontainersConfig;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;

// Un plafond de sessions inférieur à 1 est une erreur de configuration : l'application refuse de démarrer
@Tag("integration")
public class SessionCapConfigTest {

    private static final String PROPERTY = "parkyn.session.max-active-per-user";

    @ParameterizedTest
    @ValueSource(ints = {0, -1})
    public void invalidCapFailsStartup(int invalidCap) {
        Throwable failure = assertThrows(Throwable.class, () -> {
            // Si le démarrage réussit à tort, on referme le contexte avant que l'assertion échoue
            try (ConfigurableApplicationContext context = new SpringApplicationBuilder(
                            ParkynApiApplication.class, TestcontainersConfig.class)
                    .profiles("test")
                    .web(WebApplicationType.SERVLET)
                    // Arguments de ligne de commande : priorité sur application.properties (contrairement à
                    // properties())
                    .run("--server.port=0", "--" + PROPERTY + "=" + invalidCap)) {
                // Rien à faire : on ne veut pas arriver ici
            }
        });

        // L'échec doit venir de la propriété, pas d'une autre cause (base, mail...)
        assertTrue(
                messageChainOf(failure).contains(PROPERTY),
                "Le message d'erreur doit citer la propriété " + PROPERTY + " : " + messageChainOf(failure));
    }

    private static String messageChainOf(Throwable failure) {
        StringBuilder messages = new StringBuilder();
        for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
            messages.append(cause.getMessage()).append('\n');
        }
        return messages.toString();
    }
}
