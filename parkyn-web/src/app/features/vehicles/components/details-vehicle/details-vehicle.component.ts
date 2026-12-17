import { Component, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import {
  VehicleResponse,
  VehicleService,
  VehicleDisplayedStatus,
  VehicleStatus,
} from '../../../../core/services/vehicles.service';
import { RouterLink } from '@angular/router';
import { DatePipe, DecimalPipe, NgClass } from '@angular/common';
import { HeaderComponent } from '../../../../core/components/header/header.component';
import {
  ReservationResponse,
  ReservationsService,
} from '../../../../core/services/reservations.service';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { NotFoundComponent } from '../../../../core/components/not-found/not-found.component';
import { InlineErrorComponent } from '../../../../core/components/inline-error/inline-error.component';
import {
  describeHttpError,
  HttpAction,
  httpErrorContext,
  isHandledHttpError,
} from '../../../../core/errors/http-error-messages';
import {
  parseValidationErrors,
  splitValidationErrors,
} from '../../../../core/errors/validation-errors';
import { ToastService } from '../../../../core/services/toast.service';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ModalDialogDirective } from '../../../../core/directives/modal-dialog.directive';
import { ConditionSelectComponent } from '../../../reservations/components/condition-select/condition-select.component';

// Champs du formulaire qui ont leur zone d'erreur ; toute autre clé va dans l'alerte du haut
const SERVER_FIELDS: readonly string[] = [
  'plateNumber',
  'brand',
  'model',
  'year',
  'mileageKM',
  'commissionedAt',
];

@Component({
  selector: 'app-details-vehicle',
  standalone: true,
  imports: [
    HeaderComponent,
    NotFoundComponent,
    RouterLink,
    DatePipe,
    DecimalPipe,
    ReactiveFormsModule,
    ConditionSelectComponent,
    InlineErrorComponent,
    ModalDialogDirective,
  ],
  templateUrl: './details-vehicle.component.html',
  styleUrl: './details-vehicle.component.css',
})
export class DetailsVehicleComponent implements OnInit {
  // État du chargement du véhicule : la page n'est affichée que si 'ok'
  loadState = signal<'ok' | 'notFound' | 'failed'>('ok');
  vehicle = signal<VehicleResponse | undefined>(undefined);
  reservations = signal<ReservationResponse[]>([]);
  showDeleteModal = signal(false);
  showUpdateModal = signal(false);
  // Vrai pendant un appel d'action : bloque les boutons contre le double envoi
  isSubmitting = signal(false);
  // Erreurs du serveur par champ ; un champ modifié perd les siennes
  serverErrors = signal<Record<string, string[]>>({});
  // Alerte du haut de la modale : 400 illisible ou clé inconnue
  alertMessages = signal<string[]>([]);
  vehicleUpdateForm: FormGroup;

  constructor(
    private route: ActivatedRoute,
    private vehicleService: VehicleService,
    private reservationsService: ReservationsService,
    private fb: FormBuilder,
    private router: Router,
    private toastService: ToastService,
  ) {
    this.vehicleUpdateForm = this.fb.group({
      brand: [''],
      model: [''],
      plateNumber: [''],
      year: [null],
      mileageKM: [null],
      condition: [''],
      commissionedAt: [''],
    });

    for (const field of SERVER_FIELDS) {
      this.vehicleUpdateForm
        .get(field)!
        .valueChanges.subscribe(() => this.clearServerErrors(field));
    }
  }

  ngOnInit() {
    this.loadVehicle();
  }

  private loadVehicle() {
    const id = this.route.snapshot.paramMap.get('id')!;
    this.vehicleService.getVehicleById(id, httpErrorContext('load-vehicle')).subscribe({
      next: (v) => {
        this.vehicle.set(v);
        // Réservations demandées seulement si le véhicule existe : pas de second message sinon
        this.reservationsService
          .getReservationsByVehicle(id)
          .subscribe((page) => this.reservations.set(page.content));
      },
      error: (err: HttpErrorResponse) => {
        // 403 et 404 : page introuvable ; autres erreurs : le toast global suffit
        if (isHandledHttpError(err, 'load-vehicle')) {
          this.loadState.set('notFound');
        } else if (!this.vehicle()) {
          // Au premier chargement seulement : après une action, la page reste affichée
          this.loadState.set('failed');
        }
      },
    });
  }

  getStatusLabel(status: VehicleDisplayedStatus): string {
    const labels: Record<string, string> = {
      AVAILABLE: 'Disponible',
      RESERVED: "En cours d'utilisation",
      MAINTENANCE: 'Maintenance',
      RETIRED: 'Retiré',
    };
    // Statut inconnu de l'API : texte par défaut
    return labels[status] ?? 'Statut inconnu';
  }

  getStatusClass(status: VehicleDisplayedStatus): string {
    const classes: Record<string, string> = {
      AVAILABLE: 'text-green-700',
      RESERVED: 'text-blue-700',
      MAINTENANCE: 'text-orange-700',
      RETIRED: 'text-gray-500',
    };
    // Statut inconnu : couleur neutre
    return classes[status] ?? 'text-gray-500';
  }

  getConditionLabel(condition: string | null | undefined): string {
    if (!condition) return '—';
    const labels: Record<string, string> = {
      EXCELLENT: 'Excellent',
      GOOD: 'Bon',
      FAIR: 'Moyen',
      POOR: 'Mauvais',
    };
    return labels[condition] || condition;
  }

  getConditionClass(condition: string | null | undefined): string {
    if (!condition) return '';
    const classes: Record<string, string> = {
      EXCELLENT: 'text-green-700',
      GOOD: 'text-blue-700',
      FAIR: 'text-orange-700',
      POOR: 'text-red-500',
    };
    return classes[condition] || '';
  }

  deleteVehicle() {
    if (this.isSubmitting()) return;
    const id = this.vehicle()!.id;
    this.runAction(
      'delete-vehicle',
      this.vehicleService.deleteVehicleById(id, httpErrorContext('delete-vehicle')),
      // Véhicule supprimé : retour à la liste sans toast
      () => this.router.navigate(['/vehicles']),
    );
  }

  openUpdateModal() {
    const v = this.vehicle();
    if (!v) return;
    this.serverErrors.set({});
    this.alertMessages.set([]);
    this.vehicleUpdateForm.patchValue({
      brand: v.brand,
      model: v.model,
      plateNumber: v.plateNumber,
      year: v.year,
      mileageKM: v.mileageKM,
      commissionedAt: v.commissionedAt,
      condition: v.condition,
    });
    this.showUpdateModal.set(true);
  }

  onSubmit() {
    if (this.isSubmitting()) return;
    const id = this.vehicle()!.id;
    this.runAction(
      'update-vehicle',
      this.vehicleService.updateVehicleById(
        id,
        this.vehicleUpdateForm.value,
        httpErrorContext('update-vehicle'),
      ),
      (updated) => {
        this.vehicle.set(updated);
        this.showUpdateModal.set(false);
      },
    );
  }

  onConditionChange(condition: string) {
    this.vehicleUpdateForm.get('condition')?.setValue(condition);
  }

  updateStatus(status: VehicleStatus) {
    if (this.isSubmitting()) return;
    const id = this.vehicle()!.id;
    this.runAction(
      'update-vehicle-status',
      this.vehicleService.updateVehicleStatus(
        id,
        { status },
        httpErrorContext('update-vehicle-status'),
      ),
      (updated) => this.vehicle.set(updated),
    );
  }

  fieldErrors(field: string): string[] {
    return this.serverErrors()[field] ?? [];
  }

  // Envoie l'action ; le bouton reste bloqué tant que le serveur n'a pas répondu
  private runAction<T>(action: HttpAction, call: Observable<T>, onSuccess: (result: T) => void) {
    this.isSubmitting.set(true);
    this.serverErrors.set({});
    this.alertMessages.set([]);
    call.subscribe({
      next: (result) => {
        this.isSubmitting.set(false);
        onSuccess(result);
      },
      error: (err: HttpErrorResponse) => {
        this.isSubmitting.set(false);
        this.showActionError(err, action);
      },
    });
  }

  private showActionError(err: HttpErrorResponse, action: HttpAction) {
    // Les autres statuts (0, 5xx) restent à l'intercepteur, la modale reste ouverte
    if (!isHandledHttpError(err, action)) return;

    if (err.status === 400) {
      this.showRejectedForm(err, action);
      return;
    }

    // 403, 404, 409, 422 : toast de l'action, modales fermées
    this.toastService.show(describeHttpError(err, action));
    this.showUpdateModal.set(false);
    this.showDeleteModal.set(false);
    if (err.status === 404) {
      // Le véhicule n'existe plus : retour à la liste
      this.router.navigate(['/vehicles']);
    } else if (err.status === 422) {
      // L'état a changé côté serveur : on recharge le véhicule
      this.loadVehicle();
    }
  }

  private showRejectedForm(err: HttpErrorResponse, action: HttpAction) {
    const { fields, alerts } = splitValidationErrors(
      parseValidationErrors(err.error),
      SERVER_FIELDS,
    );
    if (alerts.length > 0 || Object.keys(fields).length > 0) {
      this.serverErrors.set(fields);
      this.alertMessages.set(alerts);
    } else {
      // Corps illisible : texte fixe de l'action, jamais le corps de l'API
      this.alertMessages.set([describeHttpError(err, action)]);
    }
  }

  // Un champ modifié perd ses erreurs serveur
  private clearServerErrors(field: string) {
    if (!this.serverErrors()[field]) return;
    const remaining = { ...this.serverErrors() };
    delete remaining[field];
    this.serverErrors.set(remaining);
  }
}
