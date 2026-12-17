import { Component, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DatePipe, DecimalPipe } from '@angular/common';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { HeaderComponent } from '../../../../core/components/header/header.component';
import { InlineErrorComponent } from '../../../../core/components/inline-error/inline-error.component';
import { ModalDialogDirective } from '../../../../core/directives/modal-dialog.directive';
import { NotFoundComponent } from '../../../../core/components/not-found/not-found.component';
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
import {
  ReservationResponse,
  ReservationsService,
} from '../../../../core/services/reservations.service';
import { ToastService } from '../../../../core/services/toast.service';
import { ConditionSelectComponent } from '../condition-select/condition-select.component';
import { reservationStatusClass, reservationStatusLabel } from '../../reservation-status';

type ModalKind = 'handover' | 'return' | 'cancel';

// Champs de chaque formulaire qui ont leur zone d'erreur ; toute autre clé va dans l'alerte de la modale
const HANDOVER_FIELDS: readonly string[] = ['mileageStart'];
const RETURN_FIELDS: readonly string[] = [
  'conditionAfter',
  'mileageEnd',
  'damageDetails',
  'notesAfter',
];

// Le serveur répond un texte brut quand le kilométrage est inférieur à celui du véhicule
const MILEAGE_BELOW_VEHICLE_MESSAGE =
  'Le kilométrage ne peut pas être inférieur à celui du véhicule.';

// Refuse les nombres décimaux (un champ vide est géré par `required`)
function integerOnly(control: AbstractControl): ValidationErrors | null {
  const value = control.value;
  return value === null || value === '' || Number.isInteger(value) ? null : { integer: true };
}

// Les détails sont obligatoires dès qu'un dommage est signalé
function damageDetailsRequired(form: AbstractControl): ValidationErrors | null {
  const { damageReported, damageDetails } = form.value;
  return damageReported && !String(damageDetails ?? '').trim() ? { damageDetails: true } : null;
}

@Component({
  selector: 'app-details-reservation',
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
  templateUrl: './details-reservation.component.html',
  styleUrl: './details-reservation.component.css',
})
export class DetailsReservationComponent implements OnInit {
  // État du chargement de la réservation : la page n'est affichée que si 'ok'
  loadState = signal<'ok' | 'notFound' | 'failed'>('ok');
  reservation = signal<ReservationResponse | undefined>(undefined);
  // Modale ouverte (une seule à la fois) ; null si aucune
  modal = signal<ModalKind | null>(null);
  isSubmitting = signal(false);
  // Erreurs du serveur par champ ; un champ modifié perd les siennes
  serverErrors = signal<Record<string, string[]>>({});
  // Messages de l'alerte de la modale : 400 illisible, clés inconnues, erreurs globales
  alertMessages = signal<string[]>([]);
  handoverForm: FormGroup;
  returnForm: FormGroup;

  constructor(
    private route: ActivatedRoute,
    private reservationsService: ReservationsService,
    private toastService: ToastService,
    private fb: FormBuilder,
  ) {
    this.handoverForm = this.buildHandoverForm();
    this.returnForm = this.buildReturnForm(null);
  }

  ngOnInit() {
    this.loadReservation();
  }

  statusLabel = reservationStatusLabel;
  statusClass = reservationStatusClass;

  // Actions proposées selon le statut de la réservation
  canHandOver(r: ReservationResponse): boolean {
    return r.status === 'AWAITING_HANDOVER';
  }

  canClose(r: ReservationResponse): boolean {
    return r.status === 'IN_PROGRESS';
  }

  canCancel(r: ReservationResponse): boolean {
    return ['UPCOMING', 'AWAITING_HANDOVER', 'ON_HOLD'].includes(r.status);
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
    if (!condition) return 'text-gray-400';
    const classes: Record<string, string> = {
      EXCELLENT: 'text-green-700',
      GOOD: 'text-blue-700',
      FAIR: 'text-orange-700',
      POOR: 'text-red-500',
    };
    return classes[condition] || '';
  }

  fieldErrors(field: string): string[] {
    return this.serverErrors()[field] ?? [];
  }

  openModal(kind: ModalKind) {
    this.serverErrors.set({});
    this.alertMessages.set([]);
    if (kind === 'handover') {
      this.handoverForm = this.buildHandoverForm();
    } else if (kind === 'return') {
      this.returnForm = this.buildReturnForm(this.reservation()!.mileageStart);
    }
    this.modal.set(kind);
  }

  closeModal() {
    this.modal.set(null);
  }

  onConditionChange(condition: string) {
    this.returnForm.get('conditionAfter')?.setValue(condition);
  }

  onHandoverSubmit() {
    if (this.handoverForm.invalid || this.isSubmitting()) return;
    const id = this.reservation()!.id;
    this.runAction(
      'handover-reservation',
      HANDOVER_FIELDS,
      this.reservationsService.handOver(
        id,
        this.handoverForm.value,
        httpErrorContext('handover-reservation'),
      ),
    );
  }

  onReturnSubmit() {
    if (this.returnForm.invalid || this.isSubmitting()) return;
    const id = this.reservation()!.id;
    this.runAction(
      'return-reservation',
      RETURN_FIELDS,
      this.reservationsService.returnVehicle(
        id,
        this.returnForm.value,
        httpErrorContext('return-reservation'),
      ),
    );
  }

  onCancelConfirm() {
    if (this.isSubmitting()) return;
    const id = this.reservation()!.id;
    this.runAction(
      'cancel-reservation',
      [],
      this.reservationsService.cancelReservation(id, httpErrorContext('cancel-reservation')),
    );
  }

  private loadReservation() {
    const id = this.route.snapshot.paramMap.get('id')!;
    this.reservationsService
      .getReservationById(id, httpErrorContext('load-reservation'))
      .subscribe({
        next: (r) => this.reservation.set(r),
        error: (err: HttpErrorResponse) => {
          // 403 et 404 : page introuvable ; autres erreurs : le toast global suffit
          if (isHandledHttpError(err, 'load-reservation')) {
            this.loadState.set('notFound');
          } else if (!this.reservation()) {
            // Au premier chargement seulement : après une action, la page reste affichée
            this.loadState.set('failed');
          }
        },
      });
  }

  // Envoie l'action ; succès : la réservation renvoyée remplace l'ancienne
  private runAction(
    action: HttpAction,
    knownFields: readonly string[],
    call: Observable<ReservationResponse>,
  ) {
    this.isSubmitting.set(true);
    this.serverErrors.set({});
    this.alertMessages.set([]);
    call.subscribe({
      next: (updated) => {
        this.isSubmitting.set(false);
        this.reservation.set(updated);
        this.closeModal();
      },
      error: (err: HttpErrorResponse) => {
        this.isSubmitting.set(false);
        this.showActionError(err, action, knownFields);
      },
    });
  }

  private showActionError(
    err: HttpErrorResponse,
    action: HttpAction,
    knownFields: readonly string[],
  ) {
    // Les autres statuts (0, 5xx) restent à l'intercepteur, la modale reste ouverte
    if (!isHandledHttpError(err, action)) return;

    if (err.status === 400) {
      this.showRejectedForm(err, action, knownFields);
      return;
    }

    // 403, 404, 409 : toast de l'action, modale fermée
    this.toastService.show(describeHttpError(err, action));
    this.closeModal();
    // L'état a changé côté serveur : on recharge, sauf pour un refus de droits
    if (err.status === 404 || err.status === 409) this.loadReservation();
  }

  private showRejectedForm(
    err: HttpErrorResponse,
    action: HttpAction,
    knownFields: readonly string[],
  ) {
    const { fields, alerts } = splitValidationErrors(parseValidationErrors(err.error), knownFields);
    if (alerts.length > 0 || Object.keys(fields).length > 0) {
      this.serverErrors.set(fields);
      this.alertMessages.set(alerts);
    } else if (action === 'handover-reservation' && typeof err.error === 'string') {
      // Texte brut : message fixe, jamais le corps de l'API
      this.serverErrors.set({ mileageStart: [MILEAGE_BELOW_VEHICLE_MESSAGE] });
    } else {
      this.alertMessages.set([describeHttpError(err, action)]);
    }
  }

  private buildHandoverForm(): FormGroup {
    const form = this.fb.group({
      mileageStart: [null, [Validators.required, Validators.min(0), integerOnly]],
    });
    this.clearErrorsOnInput(form, HANDOVER_FIELDS);
    return form;
  }

  // Le retour ne peut pas être inférieur au kilométrage de départ, ni à 1
  private buildReturnForm(mileageStart: number | null): FormGroup {
    const form = this.fb.group(
      {
        conditionAfter: ['', Validators.required],
        mileageEnd: [
          null,
          [Validators.required, Validators.min(Math.max(mileageStart ?? 0, 1)), integerOnly],
        ],
        damageReported: [false],
        damageDetails: [''],
        notesAfter: [''],
      },
      { validators: damageDetailsRequired },
    );
    this.clearErrorsOnInput(form, RETURN_FIELDS);
    return form;
  }

  // Un champ modifié perd ses erreurs serveur
  private clearErrorsOnInput(form: FormGroup, fields: readonly string[]) {
    for (const field of fields) {
      form.get(field)!.valueChanges.subscribe(() => {
        if (!this.serverErrors()[field]) return;
        const remaining = { ...this.serverErrors() };
        delete remaining[field];
        this.serverErrors.set(remaining);
      });
    }
  }
}
