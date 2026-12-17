package app.parkyn.dev;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import app.parkyn.ParkynApiApplication;
import app.parkyn.TestcontainersConfig;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;

// Le seeder n'existe qu'avec le profil dev, et un mot de passe absent ou de mauvaise taille bloque le démarrage
@Tag("integration")
public class DevDataSeederProfileTest {

    private static final String PROPERTY = "--parkyn.dev-seed.password=";
    private static final String VARIABLE = "DEV_SEED_PASSWORD";
    // Motif reconnaissable : sa présence dans un message d'erreur serait une fuite du mot de passe
    private static final String PATTERN = "Zq7#Wx9!";

    @Test
    public void seederBeanAbsentWithoutDevProfile() {
        int beans;
        // Profil test seul : le seeder ne doit pas être créé
        try (ConfigurableApplicationContext context = new SpringApplicationBuilder(
                        ParkynApiApplication.class, TestcontainersConfig.class)
                .profiles("test")
                .web(WebApplicationType.SERVLET)
                .run("--server.port=0")) {
            beans = context.getBeanNamesForType(DevDataSeeder.class).length;
        }

        assertEquals(0, beans, "Aucun bean DevDataSeeder attendu hors profil dev");
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   "})
    public void startupFailsWithoutPassword(String blankPassword) {
        Throwable failure = startWithDevProfile(blankPassword);

        assertTrue(
                messageChainOf(failure).contains(VARIABLE),
                "Le message d'erreur doit citer " + VARIABLE + " : " + messageChainOf(failure));
    }

    @ParameterizedTest
    @ValueSource(ints = {11, 129})
    public void startupFailsWithInvalidLengthPassword(int length) {
        String password = PATTERN.repeat(20).substring(0, length);

        Throwable failure = startWithDevProfile(password);

        String messages = messageChainOf(failure);
        assertTrue(messages.contains(VARIABLE), "Le message d'erreur doit citer " + VARIABLE + " : " + messages);
        assertFalse(messages.contains(password), "Le message d'erreur ne doit jamais contenir le mot de passe");
    }

    // Démarre l'application en profil dev avec ce mot de passe et renvoie l'échec attendu
    private static Throwable startWithDevProfile(String password) {
        return assertThrows(Throwable.class, () -> {
            // Si le démarrage réussit à tort, on referme le contexte avant que l'assertion échoue
            try (ConfigurableApplicationContext context = new SpringApplicationBuilder(
                            ParkynApiApplication.class, TestcontainersConfig.class)
                    .profiles("test", "dev")
                    .web(WebApplicationType.SERVLET)
                    // Arguments de ligne de commande : priorité sur application.properties
                    .run("--server.port=0", PROPERTY + password)) {
                // Rien à faire : on ne veut pas arriver ici
            }
        });
    }

    private static String messageChainOf(Throwable failure) {
        StringBuilder messages = new StringBuilder();
        for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
            messages.append(cause.getMessage()).append('\n');
        }
        return messages.toString();
    }
}
