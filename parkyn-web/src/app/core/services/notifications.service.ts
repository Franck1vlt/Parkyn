import { computed, DestroyRef, Injectable, Signal, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { QUIET_ERRORS } from '../interceptors/error-handling';

export type NotificationType =
  | 'NEW_RESERVATION'
  | 'RESERVATION_ENDING_SOON'
  | 'VEHICLE_MAINTENANCE';

export interface NotificationResponse {
  id: string;
  type: NotificationType;
  isRead: boolean;
  reservationId: string | null;
  createdAt: string;
}

@Injectable({
  providedIn: 'root',
})
export class NotificationService {
  private readonly API_URL = `${environment.apiUrl}/notifications`;

  private static readonly REFRESH_MS = 120000;

  // Vrai quand une panne (0, 5xx) a déjà été signalée par un toast ; levé au prochain succès
  private outageReported = false;
  // Vrai après un 403 : plus de chargements périodiques jusqu'à load() ou reset()
  private loadingStopped = false;
  // Minuteur unique de rechargement ; null tant que le service n'est pas démarré
  private timer: ReturnType<typeof setInterval> | null = null;
  // Numéro du dernier chargement lancé ; change aussi au reset()
  private requestId = 0;

  private readonly notificationsState = signal<NotificationResponse[]>([]);
  private readonly loadFailedState = signal(false);

  readonly notifications: Signal<NotificationResponse[]> = this.notificationsState.asReadonly();
  readonly loadFailed: Signal<boolean> = this.loadFailedState.asReadonly();
  readonly unreadCount: Signal<number> = computed(
    () => this.notificationsState().filter((n) => !n.isRead).length,
  );

  constructor(
    private http: HttpClient,
    destroyRef: DestroyRef,
  ) {
    destroyRef.onDestroy(() => this.stopTimer());
  }

  // Démarre le chargement initial et le minuteur ; sans effet s'il est déjà lancé
  start(): void {
    if (this.timer !== null) return;
    this.loadAutomatically();
    this.timer = setInterval(() => this.loadAutomatically(), NotificationService.REFRESH_MS);
  }

  // Chargement manuel (réouverture du menu) : retente même après un 403
  load(): void {
    const id = ++this.requestId;
    // Panne déjà signalée : l'intercepteur ne toaste plus les 0 et 5xx
    const context = new HttpContext().set(QUIET_ERRORS, this.outageReported);
    this.getUserNotifications(context).subscribe({
      next: (list) => {
        // Réponse d'un chargement périmé ou d'une session terminée : ignorée
        if (id !== this.requestId) return;
        this.notificationsState.set(list);
        this.loadFailedState.set(false);
        this.outageReported = false;
        this.loadingStopped = false;
      },
      // Le toast d'erreur est géré par l'intercepteur : on garde l'état d'échec et on mémorise la cause
      error: (error: HttpErrorResponse) => {
        // Erreur d'un chargement périmé ou d'une session terminée : ignorée
        if (id !== this.requestId) return;
        this.loadFailedState.set(true);
        if (error.status === 0 || error.status >= 500) {
          this.outageReported = true;
        } else if (error.status === 403) {
          this.loadingStopped = true;
        }
      },
    });
  }

  // Fin de session : le prochain utilisateur repart d'un état vierge
  reset(): void {
    // Invalide les chargements encore en vol
    this.requestId++;
    this.stopTimer();
    this.notificationsState.set([]);
    this.loadFailedState.set(false);
    this.outageReported = false;
    this.loadingStopped = false;
  }

  getUserNotifications(context?: HttpContext): Observable<NotificationResponse[]> {
    return this.http.get<NotificationResponse[]>(this.API_URL, { context });
  }

  markAsRead(id: string): Observable<void> {
    return this.http
      .patch<void>(`${this.API_URL}/${id}/read`, null)
      .pipe(
        tap(() =>
          this.notificationsState.update((list) =>
            list.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
          ),
        ),
      );
  }

  markAllAsRead(): Observable<void> {
    return this.http
      .patch<void>(`${this.API_URL}/read-all`, null)
      .pipe(
        tap(() =>
          this.notificationsState.update((list) => list.map((n) => ({ ...n, isRead: true }))),
        ),
      );
  }

  // Chargement initial et périodique : suspendu après un 403
  private loadAutomatically(): void {
    if (!this.loadingStopped) this.load();
  }

  private stopTimer(): void {
    if (this.timer === null) return;
    clearInterval(this.timer);
    this.timer = null;
  }
}
