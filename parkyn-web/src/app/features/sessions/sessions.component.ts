import { HttpErrorResponse } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { HeaderComponent } from '../../core/components/header/header.component';
import { InlineErrorComponent } from '../../core/components/inline-error/inline-error.component';
import { APP_ENVIRONMENT } from '../../core/config/app-environment';
import { ModalDialogDirective } from '../../core/directives/modal-dialog.directive';
import {
  describeHttpError,
  HttpAction,
  httpErrorContext,
  isHandledHttpError,
} from '../../core/errors/http-error-messages';
import { Session, SessionsService } from '../../core/services/sessions.service';
import { ToastService } from '../../core/services/toast.service';
import { describeUserAgent } from '../../core/utils/user-agent';

// Révocation en attente de confirmation : une session précise ou toutes les autres
type Confirmation = { kind: 'one'; session: Session } | { kind: 'others' };

@Component({
  selector: 'app-sessions',
  standalone: true,
  imports: [HeaderComponent, InlineErrorComponent, DatePipe, ModalDialogDirective],
  templateUrl: './sessions.component.html',
})
export class SessionsComponent {
  private readonly sessionsService = inject(SessionsService);
  private readonly toastService = inject(ToastService);

  // L'IP n'est affichée qu'en dehors de la production
  readonly showIp = !inject(APP_ENVIRONMENT).production;

  sessions = signal<Session[]>([]);
  loadError = signal<string[]>([]);
  confirmation = signal<Confirmation | null>(null);
  isSubmitting = signal(false);

  // Appareils courants en tête, puis connexion la plus récente d'abord (copie : l'API n'est pas mutée)
  sortedSessions = computed(() =>
    [...this.sessions()].sort(
      (a, b) =>
        Number(b.current) - Number(a.current) ||
        Date.parse(b.signed_in_at) - Date.parse(a.signed_in_at),
    ),
  );

  // « Les autres » n'a de sens que s'il y a un appareil courant et au moins un autre
  canRevokeOthers = computed(
    () => this.sessions().some((s) => s.current) && this.sessions().some((s) => !s.current),
  );

  constructor() {
    this.loadSessions();
  }

  describeDevice(session: Session): string {
    return describeUserAgent(session.user_agent);
  }

  askRevokeOne(session: Session): void {
    this.confirmation.set({ kind: 'one', session });
  }

  askRevokeOthers(): void {
    this.confirmation.set({ kind: 'others' });
  }

  closeConfirmation(): void {
    this.confirmation.set(null);
  }

  confirmRevoke(): void {
    const target = this.confirmation();
    // Garde anti double envoi
    if (!target || this.isSubmitting()) return;
    this.isSubmitting.set(true);

    const action: HttpAction = target.kind === 'one' ? 'revoke-session' : 'revoke-other-sessions';
    const context = httpErrorContext(action);
    const request =
      target.kind === 'one'
        ? this.sessionsService.revokeSession(target.session.id, context)
        : this.sessionsService.revokeOtherSessions(context);

    request.subscribe({
      next: () => this.finishRevoke(),
      error: (err: HttpErrorResponse) => {
        this.isSubmitting.set(false);
        // 0 et 5xx : le toast de l'intercepteur suffit, la modale reste ouverte
        if (!isHandledHttpError(err, action)) return;
        // 403 et 404 : même texte, puis la liste est rechargée pour refléter l'état réel
        this.toastService.show(describeHttpError(err, action));
        this.finishRevoke();
      },
    });
  }

  // Ferme la modale puis recharge la liste
  private finishRevoke(): void {
    this.isSubmitting.set(false);
    this.confirmation.set(null);
    this.loadSessions();
  }

  private loadSessions(): void {
    this.sessionsService.getSessions(httpErrorContext('load-sessions')).subscribe({
      next: (list) => {
        this.sessions.set(list);
        this.loadError.set([]);
      },
      error: (err: HttpErrorResponse) => {
        this.sessions.set([]);
        this.loadError.set([describeHttpError(err, 'load-sessions')]);
      },
    });
  }
}
