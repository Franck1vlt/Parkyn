import { NgFor, NgIf } from '@angular/common';
import { Component, EventEmitter, OnDestroy, OnInit, Output, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { VehicleResponse, VehicleService } from '../../../../core/services/vehicles.service';
import {
  describeHttpError,
  httpErrorContext,
  isHandledHttpError,
} from '../../../../core/errors/http-error-messages';
import { ToastService } from '../../../../core/services/toast.service';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  EMPTY,
  filter,
  Observable,
  Subject,
  switchMap,
  takeUntil,
  tap,
} from 'rxjs';

@Component({
  selector: 'app-vehicle-select',
  standalone: true,
  imports: [NgFor, NgIf],
  templateUrl: './vehicle-select.component.html',
  styleUrl: './vehicle-select.component.css',
})
export class VehicleSelectComponent implements OnInit, OnDestroy {
  private searchSubject = new Subject<string>();
  private destroy$ = new Subject<void>();
  selectedVehicleName = '';
  // Signaux : l'application est sans zone, seuls eux déclenchent un nouveau rendu
  filteredVehicles = signal<VehicleResponse[]>([]);
  isLoading = signal(false);
  hasSearchError = signal(false);

  @Output() vehicleChange = new EventEmitter<string>();
  @Output() vehicleSelected = new EventEmitter<VehicleResponse>();

  constructor(
    private vehiclesService: VehicleService,
    private toastService: ToastService,
  ) {}

  ngOnInit(): void {
    this.searchSubject
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        filter((query) => query.length >= 2),
        tap(() => {
          this.isLoading.set(true);
          this.hasSearchError.set(false);
        }),
        switchMap((query) =>
          this.vehiclesService
            .searchVehicles(query, httpErrorContext('search-vehicles'))
            // L'erreur est gérée ici pour que le flux de recherche reste actif
            .pipe(catchError((error: unknown) => this.onSearchError(error))),
        ),
        takeUntil(this.destroy$),
      )
      .subscribe((page) => {
        this.filteredVehicles.set(page.content);
        this.isLoading.set(false);
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  // Vide les résultats, affiche l'erreur et ne toaste que les statuts gérés (le reste : intercepteur)
  private onSearchError(error: unknown): Observable<never> {
    this.isLoading.set(false);
    this.hasSearchError.set(true);
    this.filteredVehicles.set([]);
    if (error instanceof HttpErrorResponse && isHandledHttpError(error, 'search-vehicles')) {
      this.toastService.show(describeHttpError(error, 'search-vehicles'));
    }
    return EMPTY;
  }

  onSearch(event: Event) {
    const query = (event.target as HTMLInputElement).value;
    this.searchSubject.next(query);
  }

  onSelect(vehicle: VehicleResponse) {
    this.vehicleChange.emit(vehicle.id);
    this.vehicleSelected.emit(vehicle);
    this.selectedVehicleName = `${vehicle.brand} ${vehicle.model} (${vehicle.plateNumber})`;
    this.filteredVehicles.set([]);
  }
}
