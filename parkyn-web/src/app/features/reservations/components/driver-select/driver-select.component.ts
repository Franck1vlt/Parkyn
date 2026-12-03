import { HttpErrorResponse } from '@angular/common/http';
import { Component, EventEmitter, OnDestroy, OnInit, Output, signal } from '@angular/core';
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
import { UserResponse, UsersService } from '../../../../core/services/users.service';
import { NgFor, NgIf } from '@angular/common';
import {
  describeHttpError,
  httpErrorContext,
  isHandledHttpError,
} from '../../../../core/errors/http-error-messages';
import { ToastService } from '../../../../core/services/toast.service';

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
  selectedDriverName = '';
  // Signaux : l'application est sans zone, seuls eux déclenchent un nouveau rendu
  filteredDrivers = signal<UserResponse[]>([]);
  isLoading = signal(false);
  hasSearchError = signal(false);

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
        distinctUntilChanged(),
        filter((query) => query.length >= 2),
        tap(() => {
          this.isLoading.set(true);
          this.hasSearchError.set(false);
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
    this.filteredDrivers.set([]);
    if (error instanceof HttpErrorResponse && isHandledHttpError(error, 'search-drivers')) {
      this.toastService.show(describeHttpError(error, 'search-drivers'));
    }
    return EMPTY;
  }

  onSearch(event: Event) {
    const query = (event.target as HTMLInputElement).value;
    this.searchSubject.next(query);
  }

  onSelect(driver: UserResponse) {
    this.driverChange.emit(driver.id);
    this.driverSelected.emit(driver);
    this.selectedDriverName = `${driver.firstname} ${driver.lastname}`;
    this.filteredDrivers.set([]);
  }
}
