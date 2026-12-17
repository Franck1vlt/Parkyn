import { HttpErrorResponse } from '@angular/common/http';
import { Component, EventEmitter, OnDestroy, OnInit, Output, signal } from '@angular/core';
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
import { UserResponse, UsersService } from '../../../../core/services/users.service';
import { NgFor, NgIf } from '@angular/common';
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

@Component({
  selector: 'app-driver-select',
  standalone: true,
  imports: [NgFor, NgIf],
  templateUrl: './driver-select.component.html',
  styleUrl: './driver-select.component.css',
})
export class DriverSelectComponent implements OnInit, OnDestroy {
  private searchSubject = new Subject<string>();
  private destroy$ = new Subject<void>();
  // Dernière saisie lancée ; null après un échec pour autoriser le même texte
  private lastQuery: string | null = null;
  selectedDriverName = '';
  // Signaux : l'application est sans zone, seuls eux déclenchent un nouveau rendu
  filteredDrivers = signal<UserResponse[]>([]);
  isLoading = signal(false);
  hasSearchError = signal(false);
  hasNoResult = signal(false);
  // Index de l'option active au clavier (-1 = aucune)
  activeIndex = signal(-1);
  readonly listboxId = createListboxId('driver');

  @Output() driverChange = new EventEmitter<string>();
  @Output() driverSelected = new EventEmitter<UserResponse>();

  constructor(
    private usersService: UsersService,
    private toastService: ToastService,
  ) {}

  ngOnInit(): void {
    this.searchSubject
      .pipe(
        debounceTime(200),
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
          this.usersService
            .searchDrivers(query, httpErrorContext('search-drivers'))
            // L'erreur est gérée ici pour que le flux de recherche reste actif
            .pipe(catchError((error: unknown) => this.onSearchError(error))),
        ),
        takeUntil(this.destroy$),
      )
      .subscribe((page) => {
        this.filteredDrivers.set(page.content);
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
    this.filteredDrivers.set([]);
    this.activeIndex.set(-1);
    if (error instanceof HttpErrorResponse && isHandledHttpError(error, 'search-drivers')) {
      this.toastService.show(describeHttpError(error, 'search-drivers'));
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

  onSelect(driver: UserResponse) {
    this.driverChange.emit(driver.id);
    this.driverSelected.emit(driver);
    this.selectedDriverName = `${driver.firstname} ${driver.lastname}`;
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
        nextActiveIndex(event.key, this.activeIndex(), this.filteredDrivers().length),
      );
    } else if (event.key === 'Enter') {
      const active = this.filteredDrivers()[this.activeIndex()];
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
    this.filteredDrivers.set([]);
    this.activeIndex.set(-1);
    this.hasNoResult.set(false);
  }
}
