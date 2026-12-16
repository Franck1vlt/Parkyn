import { NgFor, NgIf } from '@angular/common';
import { Component, EventEmitter, Input, OnDestroy, OnInit, Output, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import {
  VehicleRange,
  VehicleResponse,
  VehicleService,
} from '../../../../core/services/vehicles.service';
import {
  describeHttpError,
  httpErrorContext,
  isHandledHttpError,
} from '../../../../core/errors/http-error-messages';
import { ToastService } from '../../../../core/services/toast.service';
import {
  createListboxId,
  nextActiveIndex,
  optionId,
} from '../../../../core/utils/listbox-navigation';
import {
  catchError,
  debounceTime,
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
  // Dernière saisie lancée ; null après un échec pour autoriser le même texte
  private lastQuery: string | null = null;
  selectedVehicleName = '';
  // Signaux : l'application est sans zone, seuls eux déclenchent un nouveau rendu
  filteredVehicles = signal<VehicleResponse[]>([]);
  isLoading = signal(false);
  hasSearchError = signal(false);
  hasNoResult = signal(false);
  // Index de l'option active au clavier (-1 = aucune)
  activeIndex = signal(-1);
  readonly listboxId = createListboxId('vehicle');

  // Plage horaire de la réservation ; sans plage complète, aucun filtre de disponibilité
  @Input() range: VehicleRange | null = null;
  @Output() vehicleChange = new EventEmitter<string>();
  @Output() vehicleSelected = new EventEmitter<VehicleResponse>();

  constructor(
    private vehiclesService: VehicleService,
    private toastService: ToastService,
  ) {}

  // Efface le choix affiché (la plage a changé : le véhicule n'est peut-être plus libre)
  reset(): void {
    this.selectedVehicleName = '';
    this.lastQuery = null;
    this.filteredVehicles.set([]);
    this.activeIndex.set(-1);
    this.isLoading.set(false);
    this.hasSearchError.set(false);
    this.hasNoResult.set(false);
  }

  ngOnInit(): void {
    this.searchSubject
      .pipe(
        debounceTime(300),
        // Ignore une saisie identique à la précédente, sauf après un échec (lastQuery remis à null)
        filter((query) => {
          if (query === this.lastQuery) return false;
          this.lastQuery = query;
          return true;
        }),
        filter((query) => query.length >= 2),
        tap(() => {
          this.isLoading.set(true);
          this.hasSearchError.set(false);
          this.hasNoResult.set(false);
        }),
        switchMap((query) =>
          this.vehiclesService
            .searchVehicles(query, httpErrorContext('search-vehicles'), this.range)
            // L'erreur est gérée ici pour que le flux de recherche reste actif
            .pipe(catchError((error: unknown) => this.onSearchError(error))),
        ),
        takeUntil(this.destroy$),
      )
      .subscribe((page) => {
        this.filteredVehicles.set(page.content);
        this.activeIndex.set(-1);
        this.hasNoResult.set(page.content.length === 0);
        this.isLoading.set(false);
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  // Vide les résultats, affiche l'erreur et ne toaste que les statuts gérés (le reste : intercepteur)
  private onSearchError(error: unknown): Observable<never> {
    this.lastQuery = null;
    this.isLoading.set(false);
    this.hasSearchError.set(true);
    this.filteredVehicles.set([]);
    this.activeIndex.set(-1);
    if (error instanceof HttpErrorResponse && isHandledHttpError(error, 'search-vehicles')) {
      this.toastService.show(describeHttpError(error, 'search-vehicles'));
    }
    return EMPTY;
  }

  onSearch(event: Event) {
    const query = (event.target as HTMLInputElement).value;
    // À chaque frappe, on oublie le message « aucun résultat » et l'option active de la liste précédente
    this.hasNoResult.set(false);
    this.activeIndex.set(-1);
    this.searchSubject.next(query);
  }

  onSelect(vehicle: VehicleResponse) {
    this.vehicleChange.emit(vehicle.id);
    this.vehicleSelected.emit(vehicle);
    this.selectedVehicleName = `${vehicle.brand} ${vehicle.model} (${vehicle.plateNumber})`;
    this.closeList();
  }

  optionIdAt(index: number): string {
    return optionId(this.listboxId, index);
  }

  onKeydown(event: KeyboardEvent) {
    // Pendant une recherche, la liste affichée est périmée : flèches et Entrée sont ignorées
    if (this.isLoading() && ['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) {
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.activeIndex.set(
        nextActiveIndex(event.key, this.activeIndex(), this.filteredVehicles().length),
      );
    } else if (event.key === 'Enter') {
      const active = this.filteredVehicles()[this.activeIndex()];
      // Entrée ne sélectionne rien tant qu'aucune option n'est active
      if (active) {
        event.preventDefault();
        this.onSelect(active);
      }
    } else if (event.key === 'Escape') {
      this.closeList();
    }
  }

  private closeList() {
    this.filteredVehicles.set([]);
    this.activeIndex.set(-1);
    this.hasNoResult.set(false);
  }
}
