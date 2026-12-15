package app.parkyn.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.TenantId;

@Getter
@Setter
@Entity
@Table(name = "vehicles")
public class Vehicle {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    // Entreprise propriétaire. @TenantId : Hibernate filtre toutes les requêtes sur le tenant de la session
    // et le renseigne à l'insertion (voir CurrentTenantResolver). Jamais modifié après la création.
    @TenantId
    @Column(name = "tenant_id", nullable = false, updatable = false)
    private UUID tenantId;

    @Column(name = "plate_number", length = 20, nullable = false, unique = true)
    private String plateNumber;

    @Column(name = "brand", length = 80, nullable = false)
    private String brand;

    @Column(name = "model", length = 80, nullable = false)
    private String model;

    @Column(name = "year")
    private Integer year;

    @Column(name = "mileage_km", nullable = false)
    private Integer mileageKM = 0;

    @Enumerated(EnumType.STRING)
    @Column(name = "condition", length = 20)
    private VehicleCondition condition;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", length = 20, nullable = false)
    private VehicleStatus status = VehicleStatus.AVAILABLE;

    @Column(name = "commissioned_at")
    private LocalDate commissionedAt;

    @Column(name = "deleted_at")
    private OffsetDateTime deletedAt;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false, nullable = false)
    private OffsetDateTime createdAt;

    // Statut affiché. En base, seuls AVAILABLE, MAINTENANCE et RETIRED sont stockés ;
    // RESERVED est calculé : un véhicule disponible mais dehors (réservation en cours ou en retard)
    public VehicleStatus displayedStatus(boolean inUse) {
        return status == VehicleStatus.AVAILABLE && inUse ? VehicleStatus.RESERVED : status;
    }

    public enum VehicleStatus {
        AVAILABLE,
        RESERVED,
        MAINTENANCE,
        RETIRED
    }

    public enum VehicleCondition {
        EXCELLENT,
        GOOD,
        FAIR,
        POOR
    }
}
