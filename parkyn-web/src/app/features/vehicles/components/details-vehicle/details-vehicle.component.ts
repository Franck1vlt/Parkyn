import { Component, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import {
  VehicleResponse,
  VehicleService,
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
import { NotFoundComponent } from '../../../../core/components/not-found/not-found.component';
import { httpErrorContext, isHandledHttpError } from '../../../../core/errors/http-error-messages';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ConditionSelectComponent } from '../../../reservations/components/condition-select/condition-select.component';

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
  vehicleUpdateForm: FormGroup;

  constructor(
    private route: ActivatedRoute,
    private vehicleService: VehicleService,
    private reservationsService: ReservationsService,
    private fb: FormBuilder,
    private router: Router,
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
  }

  ngOnInit() {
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
        this.loadState.set(isHandledHttpError(err, 'load-vehicle') ? 'notFound' : 'failed');
      },
    });
  }

  getStatusLabel(status: VehicleStatus): string {
    const labels: Record<VehicleStatus, string> = {
      AVAILABLE: 'Disponible',
      RESERVED: 'Réservé',
      MAINTENANCE: 'Maintenance',
      RETIRED: 'Retiré',
    };
    return labels[status];
  }

  getStatusClass(status: VehicleStatus): string {
    const classes: Record<VehicleStatus, string> = {
      AVAILABLE: 'text-green-700',
      RESERVED: 'text-indigo-700',
      MAINTENANCE: 'text-orange-700',
      RETIRED: 'text-gray-500',
    };
    return classes[status];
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

  deleteVehicle(id: string) {
    this.vehicleService.deleteVehicleById(id).subscribe({
      error: (err) => console.error('Erreur suppression', err),
    });
  }

  openUpdateModal() {
    const v = this.vehicle();
    if (!v) return;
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
    const id = this.vehicle()!.id;
    this.vehicleService.updateVehicleById(id, this.vehicleUpdateForm.value).subscribe({
      next: (updated) => {
        this.vehicle.set(updated);
        this.showUpdateModal.set(false);
      },
      error: (err) => console.error('Erreur mise à jour', err),
    });
  }

  onConditionChange(condition: string) {
    this.vehicleUpdateForm.get('condition')?.setValue(condition);
  }

  updateStatus(status: VehicleStatus) {
    const id = this.vehicle()!.id;
    this.vehicleService.updateVehicleStatus(id, { status }).subscribe({
      next: (updated) => this.vehicle.set(updated),
      error: (err) => console.error('Erreur mise à jour du statut', err),
    });
  }
}
