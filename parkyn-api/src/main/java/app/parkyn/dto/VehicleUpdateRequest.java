package app.parkyn.dto;

import app.parkyn.model.Vehicle;
import java.time.LocalDate;

public record VehicleUpdateRequest(
        String plateNumber,
        String brand,
        String model,
        Integer year,
        Integer mileageKM,
        Vehicle.VehicleCondition condition,
        LocalDate commissionedAt) {}
