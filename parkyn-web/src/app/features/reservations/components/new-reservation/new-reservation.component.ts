import { HttpErrorResponse } from '@angular/common/http';
import { Component, DoCheck, signal, viewChild } from '@angular/core';
import { HeaderComponent } from '../../../../core/components/header/header.component';
import { InlineErrorComponent } from '../../../../core/components/inline-error/inline-error.component';
import { Router, RouterLink } from '@angular/router';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { DriverSelectComponent } from '../driver-select/driver-select.component';
import { UserResponse } from '../../../../core/services/users.service';
import { VehicleSelectComponent } from '../../../vehicles/components/vehicle-select/vehicle-select.component';
import { VehicleRange, VehicleResponse } from '../../../../core/services/vehicles.service';
import { ceilToLocalMinute, localInputToIso } from '../../../../core/utils/local-datetime';
import { ReservationsService } from '../../../../core/services/reservations.service';
import { ToastService } from '../../../../core/services/toast.service';
import {
  describeHttpError,
  httpErrorContext,
  isHandledHttpError,
} from '../../../../core/errors/http-error-messages';
import {
  parseValidationErrors,
  splitValidationErrors,
} from '../../../../core/errors/validation-errors';

// Champs du formulaire qui ont leur zone d'erreur ; toute autre clé va dans l'alerte du haut
const SERVER_FIELDS: readonly string[] = ['startDate', 'endDate', 'notesBefore'];

@Component({
  selector: 'app-new-reservation',
  standalone: true,
  imports: [
    HeaderComponent,
    RouterLink,
    ReactiveFormsModule,
    DriverSelectComponent,
    VehicleSelectComponent,
    InlineErrorComponent,
  ],
  templateUrl: './new-reservation.component.html',
  styleUrl: './new-reservation.component.css',
})
export class NewReservationComponent implements DoCheck {
  reservationForm: FormGroup;
  isSubmitting = false;
  // Erreurs du serveur par champ ; un champ modifié perd les siennes
  serverErrors = signal<Record<string, string[]>>({});
  // Messages de l'alerte du haut : 400 illisible, clés inconnues, erreurs globales
  alertMessages = signal<string[]>([]);
  // Erreurs des dates calculées côté client, par champ
  dateErrors = signal<Record<string, string[]>>({});
  // Plage transmise au sélecteur de véhicule ; null tant que les deux dates ne sont pas valides
  range = signal<VehicleRange | null>(null);
  private readonly vehicleSelect = viewChild(VehicleSelectComponent);

  constructor(
    private fb: FormBuilder,
    private reservationsService: ReservationsService,
    private router: Router,
    private toastService: ToastService,
  ) {
    this.reservationForm = this.fb.group({
      vehicleId: ['', Validators.required],
      driverId: ['', Validators.required],
      driverFirstName: ['', Validators.required],
      driverLastName: ['', Validators.required],
      driverEmail: ['', Validators.required],
      startDate: ['', Validators.required],
      endDate: ['', Validators.required],
      notesBefore: [''],
    });

    for (const field of SERVER_FIELDS) {
      this.reservationForm.get(field)!.valueChanges.subscribe(() => this.clearServerErrors(field));
    }

    for (const field of ['startDate', 'endDate']) {
      this.reservationForm.get(field)!.valueChanges.subscribe(() => this.onDatesChanged());
    }
  }

  // Plus petit début accepté : la prochaine minute pleine, mise à jour à chaque détection de changements
  minStart = signal(ceilToLocalMinute(new Date()));

  ngDoCheck() {
    // Hook non rejoué pendant checkNoChanges ; le signal marque la vue à rafraîchir seulement si la valeur change
    this.minStart.set(ceilToLocalMinute(new Date()));
  }

  // Recalcule les erreurs et la plage ; si la plage change, le véhicule choisi est oublié
  private onDatesChanged() {
    // Lecture sur les contrôles : la valeur du groupe n'est pas encore à jour pendant valueChanges
    const startDate: string = this.reservationForm.get('startDate')!.value;
    const endDate: string = this.reservationForm.get('endDate')!.value;
    const errors: Record<string, string[]> = {};
    // Comparaison à l'instant exact, comme le serveur
    if (startDate && new Date(startDate) < new Date()) {
      errors['startDate'] = ['Le début ne peut pas être dans le passé.'];
    }
    if (startDate && endDate && endDate <= startDate) {
      errors['endDate'] = ['La fin doit être après le début.'];
    }
    this.dateErrors.set(errors);

    const previous = this.range();
    const next =
      startDate && endDate && Object.keys(errors).length === 0
        ? { from: localInputToIso(startDate), to: localInputToIso(endDate) }
        : null;
    if (next?.from === previous?.from && next?.to === previous?.to) return;

    this.range.set(next);
    this.reservationForm.patchValue({ vehicleId: '' });
    this.vehicleSelect()?.reset();
  }

  onDriverSelected(driver: UserResponse) {
    this.reservationForm.patchValue({
      driverId: driver.id,
      driverFirstName: driver.firstname,
      driverLastName: driver.lastname,
      driverEmail: driver.email,
    });
  }

  onVehicleSelected(vehicle: VehicleResponse) {
    this.reservationForm.patchValue({
      vehicleId: vehicle.id,
    });
  }

  onSubmit() {
    // L'heure a pu avancer depuis la saisie : on revérifie les dates
    this.onDatesChanged();
    if (this.reservationForm.invalid || Object.keys(this.dateErrors()).length > 0) return;

    this.isSubmitting = true;
    this.serverErrors.set({});
    this.alertMessages.set([]);

    const formValue = this.reservationForm.value;

    const payload = {
      vehicleId: formValue.vehicleId,
      driverId: formValue.driverId,
      driverFirstName: formValue.driverFirstName,
      driverLastName: formValue.driverLastName,
      driverEmail: formValue.driverEmail,
      startDate: localInputToIso(formValue.startDate),
      endDate: localInputToIso(formValue.endDate),
      notesBefore: formValue.notesBefore ?? '',
    };

    this.reservationsService
      .addReservation(payload, httpErrorContext('create-reservation'))
      .subscribe({
        next: () => this.router.navigate(['/reservations']),
        error: (error: HttpErrorResponse) => {
          this.isSubmitting = false;
          this.showServerError(error);
        },
      });
  }

  fieldErrors(field: string): string[] {
    return [...(this.dateErrors()[field] ?? []), ...(this.serverErrors()[field] ?? [])];
  }

  private showServerError(error: HttpErrorResponse) {
    if (error.status === 400) {
      const { fields, alerts } = splitValidationErrors(
        parseValidationErrors(error.error),
        SERVER_FIELDS,
      );
      this.serverErrors.set(fields);
      // Rien de lisible dans le corps : texte générique du 400
      this.alertMessages.set(
        alerts.length > 0 || Object.keys(fields).length > 0
          ? alerts
          : [describeHttpError(error, 'create-reservation')],
      );
      return;
    }
    // Les autres statuts (0, 5xx) restent à l'intercepteur
    if (isHandledHttpError(error, 'create-reservation')) {
      this.toastService.show(describeHttpError(error, 'create-reservation'));
    }
  }

  private clearServerErrors(field: string) {
    if (!this.serverErrors()[field]) return;
    const remaining = { ...this.serverErrors() };
    delete remaining[field];
    this.serverErrors.set(remaining);
  }
}
