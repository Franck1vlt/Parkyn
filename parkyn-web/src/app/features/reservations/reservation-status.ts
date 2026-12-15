import { ReservationStatus } from '../../core/services/reservations.service';

export const RESERVATION_STATUS_UNKNOWN = 'Statut inconnu';

// Couleurs du statut inconnu : gris neutre
const UNKNOWN_CLASS = 'bg-gray-100 text-gray-500';

// Table unique des statuts : libellé et classes Tailwind complètes (pas de concaténation)
const STATUS_DISPLAY: Record<ReservationStatus, { label: string; classes: string }> = {
  UPCOMING: { label: 'À venir', classes: 'bg-indigo-100 text-indigo-700' },
  AWAITING_HANDOVER: { label: 'En attente de remise', classes: 'bg-amber-100 text-amber-700' },
  ON_HOLD: { label: 'Véhicule non rendu', classes: 'bg-red-100 text-red-700' },
  IN_PROGRESS: { label: 'En cours', classes: 'bg-blue-100 text-blue-700' },
  RETURNED: { label: 'Retournée', classes: 'bg-green-100 text-green-700' },
  CANCELLED: { label: 'Annulée', classes: 'bg-gray-200 text-gray-600' },
};

// Statut inconnu de l'API : repli, jamais la valeur brute
function displayOf(status: string): { label: string; classes: string } | undefined {
  return Object.hasOwn(STATUS_DISPLAY, status)
    ? STATUS_DISPLAY[status as ReservationStatus]
    : undefined;
}

export function reservationStatusLabel(status: string): string {
  return displayOf(status)?.label ?? RESERVATION_STATUS_UNKNOWN;
}

export function reservationStatusClass(status: string): string {
  return displayOf(status)?.classes ?? UNKNOWN_CLASS;
}

// Ordre d'affichage du filtre de la liste
export const RESERVATION_FILTER_STATUSES: readonly ReservationStatus[] = [
  'UPCOMING',
  'AWAITING_HANDOVER',
  'ON_HOLD',
  'IN_PROGRESS',
  'RETURNED',
  'CANCELLED',
];
