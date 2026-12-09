import { Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';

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

  // Vrai quand une panne (0, 5xx) a déjà été signalée par un toast ; levé au prochain succès
  private outageReported = false;
  // Vrai après un 403 : le header n'enchaîne plus de chargements automatiques
  private loadingStopped = false;

  constructor(private http: HttpClient) {}

  isOutageReported(): boolean {
    return this.outageReported;
  }

  isLoadingStopped(): boolean {
    return this.loadingStopped;
  }

  markOutage(): void {
    this.outageReported = true;
  }

  stopLoading(): void {
    this.loadingStopped = true;
  }

  // Chargement réussi : plus de panne signalée, rechargement automatique repris
  markSuccess(): void {
    this.outageReported = false;
    this.loadingStopped = false;
  }

  // Fin de session : le prochain utilisateur repart d'un état vierge
  reset(): void {
    this.markSuccess();
  }

  getUserNotifications(context?: HttpContext): Observable<NotificationResponse[]> {
    return this.http.get<NotificationResponse[]>(this.API_URL, { context });
  }

  markAsRead(id: string): Observable<void> {
    return this.http.patch<void>(`${this.API_URL}/${id}/read`, null);
  }

  markAllAsRead(): Observable<void> {
    return this.http.patch<void>(`${this.API_URL}/read-all`, null);
  }
}
