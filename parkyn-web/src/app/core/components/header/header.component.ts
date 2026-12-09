import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, OnInit, signal } from '@angular/core';
import { QUIET_ERRORS } from '../../interceptors/error-handling';
import { AuthService } from '../../services/auth.service';
import { DatePipe, NgFor, NgIf } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NotificationResponse, NotificationService } from '../../services/notifications.service';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, NgIf, NgFor, DatePipe],
  templateUrl: './header.component.html',
  styleUrl: './header.component.css',
})
export class HeaderComponent implements OnInit {
  isProfileOpen = false;
  isMenuOpen = false;
  notifications = signal<NotificationResponse[]>([]);
  isNotificationsOpen = signal(false);
  notificationsLoadFailed = signal(false);

  constructor(
    private auth: AuthService,
    private notificationService: NotificationService,
    private destroyRef: DestroyRef,
  ) {}

  ngOnInit(): void {
    this.loadAutomatically();
    const refreshTimer = setInterval(() => this.loadAutomatically(), 120000);
    // Arrête le rechargement périodique quand le header est détruit
    this.destroyRef.onDestroy(() => clearInterval(refreshTimer));
  }

  get currentUser() {
    return this.auth.currentUser;
  }

  // Vrai si le profil a au moins une de ces permissions (sert à afficher les liens)
  can(...permissions: string[]): boolean {
    return this.auth.hasPermission(...permissions);
  }

  get initials(): string {
    const user = this.auth.currentUser;
    if (!user) return '';
    return `${user.firstname[0]}${user.lastname[0]}`.toUpperCase();
  }

  toggleProfile() {
    this.isProfileOpen = !this.isProfileOpen;
  }

  toggleMenu() {
    this.isMenuOpen = !this.isMenuOpen;
  }

  logout() {
    this.auth.logout();
  }

  unreadCount = computed(() => this.notifications().filter((n) => !n.isRead).length);

  // Chargement initial et périodique : suspendu après un 403
  private loadAutomatically() {
    if (!this.notificationService.isLoadingStopped()) this.loadNotifications();
  }

  loadNotifications() {
    // Panne déjà signalée : l'intercepteur ne toaste plus les 0 et 5xx
    const context = new HttpContext().set(
      QUIET_ERRORS,
      this.notificationService.isOutageReported(),
    );
    this.notificationService.getUserNotifications(context).subscribe({
      next: (n) => {
        this.notifications.set(n);
        this.notificationsLoadFailed.set(false);
        this.notificationService.markSuccess();
      },
      // Le toast d'erreur est géré par l'intercepteur : on garde l'état d'échec et on mémorise la cause
      error: (error: HttpErrorResponse) => {
        this.notificationsLoadFailed.set(true);
        if (error.status === 0 || error.status >= 500) {
          this.notificationService.markOutage();
        } else if (error.status === 403) {
          this.notificationService.stopLoading();
        }
      },
    });
  }

  toggleNotifications() {
    this.isNotificationsOpen.set(!this.isNotificationsOpen());
    if (this.isNotificationsOpen()) {
      // La réouverture du menu retente un chargement, même après un 403
      this.loadNotifications();
    }
  }

  getNotificationLabel(type: string): string {
    const labels: Record<string, string> = {
      NEW_RESERVATION: 'Nouvelle réservation',
      RESERVATION_ENDING_SOON: 'Réservation bientôt terminée',
      VEHICLE_MAINTENANCE: 'Véhicule en maintenance',
    };
    return labels[type] ?? type;
  }

  markAllAsRead() {
    this.notificationService.markAllAsRead().subscribe({
      next: () => {
        this.notifications.update((n) => n.map((notif) => ({ ...notif, isRead: true })));
      },
      // Échec : l'état local ne change pas, l'intercepteur affiche le toast
      error: () => {},
    });
  }

  markAsRead(notification: NotificationResponse) {
    if (notification.isRead) return;
    this.notificationService.markAsRead(notification.id).subscribe({
      next: () => {
        this.notifications.update((n) =>
          n.map((notif) => (notif.id === notification.id ? { ...notif, isRead: true } : notif)),
        );
      },
      // Échec : l'état local ne change pas, l'intercepteur affiche le toast
      error: () => {},
    });
  }
}
