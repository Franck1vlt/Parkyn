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
  selector: 'app-agent-select',
  standalone: true,
  imports: [NgFor, NgIf],
  templateUrl: './agent-select.component.html',
  styleUrl: './agent-select.component.css',
})
export class AgentSelectComponent implements OnInit, OnDestroy {
  private searchSubject = new Subject<string>();
  private destroy$ = new Subject<void>();
  selectedAgentName = '';
  // Signaux : l'application est sans zone, seuls eux déclenchent un nouveau rendu
  filteredAgents = signal<UserResponse[]>([]);
  isLoading = signal(false);
  hasSearchError = signal(false);

  @Output() agentChange = new EventEmitter<string>();
  @Output() agentSelected = new EventEmitter<UserResponse>();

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
            .searchAgents(query, httpErrorContext('search-agents'))
            // L'erreur est gérée ici pour que le flux de recherche reste actif
            .pipe(catchError((error: unknown) => this.onSearchError(error))),
        ),
        takeUntil(this.destroy$),
      )
      .subscribe((page) => {
        this.filteredAgents.set(page.content);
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
    this.filteredAgents.set([]);
    if (error instanceof HttpErrorResponse && isHandledHttpError(error, 'search-agents')) {
      this.toastService.show(describeHttpError(error, 'search-agents'));
    }
    return EMPTY;
  }

  onSearch(event: Event) {
    const query = (event.target as HTMLInputElement).value;
    this.searchSubject.next(query);
  }

  onSelect(agent: UserResponse) {
    this.agentChange.emit(agent.id);
    this.agentSelected.emit(agent);
    this.selectedAgentName = `${agent.firstname} ${agent.lastname}`;
    this.filteredAgents.set([]);
  }
}
