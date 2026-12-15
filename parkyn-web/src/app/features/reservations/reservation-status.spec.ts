import { ReservationStatus } from '../../core/services/reservations.service';
import {
  RESERVATION_STATUS_UNKNOWN,
  reservationStatusClass,
  reservationStatusLabel,
} from './reservation-status';

describe('reservation status display', () => {
  // Un libellé et une couleur par statut renvoyé par l'API
  it.each<[ReservationStatus, string]>([
    ['UPCOMING', 'À venir'],
    ['AWAITING_HANDOVER', 'En attente de remise'],
    ['ON_HOLD', 'Véhicule non rendu'],
    ['IN_PROGRESS', 'En cours'],
    ['RETURNED', 'Retournée'],
    ['CANCELLED', 'Annulée'],
  ])('labels each reservation status: %s as "%s"', (status: ReservationStatus, label: string) => {
    expect(reservationStatusLabel(status)).toBe(label);
  });

  it('falls back to "Statut inconnu" with neutral gray for an unknown status', () => {
    expect(RESERVATION_STATUS_UNKNOWN).toBe('Statut inconnu');
    expect(reservationStatusLabel('SOMETHING_ELSE')).toBe('Statut inconnu');
    expect(reservationStatusClass('SOMETHING_ELSE')).toBe('bg-gray-100 text-gray-500');
  });

  it.each<[ReservationStatus, string]>([
    ['UPCOMING', 'bg-indigo-100 text-indigo-700'],
    ['AWAITING_HANDOVER', 'bg-amber-100 text-amber-700'],
    ['ON_HOLD', 'bg-red-100 text-red-700'],
    ['IN_PROGRESS', 'bg-blue-100 text-blue-700'],
    ['RETURNED', 'bg-green-100 text-green-700'],
    ['CANCELLED', 'bg-gray-200 text-gray-600'],
  ])('gives each reservation status its own badge classes: %s', (status, classes) => {
    expect(reservationStatusClass(status)).toBe(classes);
  });
});
