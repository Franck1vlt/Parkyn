import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HeaderComponent } from '../../core/components/header/header.component';
import {
  describeHttpError,
  httpErrorContext,
  isHandledHttpError,
} from '../../core/errors/http-error-messages';
import { AuthService } from '../../core/services/auth.service';
import { ReservationResponse, ReservationsService } from '../../core/services/reservations.service';
import { ToastService } from '../../core/services/toast.service';
import { VehicleService } from '../../core/services/vehicles.service';
import { reservationStatusClass, reservationStatusLabel } from '../reservations/reservation-status';

@Component({
  selector: 'app-home-driver',
  standalone: true,
  imports: [HeaderComponent, DatePipe, RouterLink],
  templateUrl: './home-driver.component.html',
})
export class HomeDriverComponent implements OnInit {
  reservations = signal<ReservationResponse[]>([]);
  vehicleNames = signal(new Map<string, string>());
  loading = signal(true);
  loadFailed = signal(false);

  statusLabel = reservationStatusLabel;
  statusClass = reservationStatusClass;

  constructor(
    private reservationsService: ReservationsService,
    private vehicleService: VehicleService,
    private auth: AuthService,
    private toastService: ToastService,
  ) {}

  canCreate(): boolean {
    return this.auth.hasPermission('reservation:create:own', 'reservation:create:all');
  }

  ngOnInit(): void {
    this.reservationsService
      .getReservations(0, 5, undefined, httpErrorContext('load-reservations'), 'startDate,desc')
      .subscribe({
        next: (page) => {
          this.reservations.set(page.content);
          this.loading.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.loading.set(false);
          this.loadFailed.set(true);
          // Le 403 est géré par l'écran, les autres statuts par l'intercepteur
          if (isHandledHttpError(err, 'load-reservations')) {
            this.toastService.show(describeHttpError(err, 'load-reservations'));
          }
        },
      });
    this.vehicleService.getVehicles().subscribe({
      next: (vehicles) => {
        this.vehicleNames.set(
          new Map(vehicles.content.map((v) => [v.id, `${v.brand} ${v.model} (${v.plateNumber})`])),
        );
      },
      // Appel secondaire : s'il échoue, la liste reste affichée
      error: () => {},
    });
  }
}
