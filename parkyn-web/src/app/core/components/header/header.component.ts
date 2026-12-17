import { Component, OnInit, signal } from '@angular/core';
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
  isNotificationsOpen = signal(false);

  constructor(
    private auth: AuthService,
    private notificationService: NotificationService,
  ) {}

  ngOnInit(): void {
    // Le minuteur vit dans le service : il survit au header
    this.notificationService.start();
  }

  // État partagé lu depuis le service
  get notifications() {
    return this.notificationService.notifications;
  }

  get notificationsLoadFailed() {
    return this.notificationService.loadFailed;
  }

  get unreadCount() {
    return this.notificationService.unreadCount;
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

  toggleNotifications() {
    this.isNotificationsOpen.set(!this.isNotificationsOpen());
    if (this.isNotificationsOpen()) {
      // La réouverture du menu retente un chargement, même après un 403
      this.notificationService.load();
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
    // Le service met l'état à jour ; en cas d'échec, l'intercepteur affiche le toast
    this.notificationService.markAllAsRead().subscribe({ error: () => {} });
  }

  markAsRead(notification: NotificationResponse) {
    if (notification.isRead) return;
    // Le service met l'état à jour ; en cas d'échec, l'intercepteur affiche le toast
    this.notificationService.markAsRead(notification.id).subscribe({ error: () => {} });
  }
}
