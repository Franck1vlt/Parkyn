import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { HANDLED_STATUSES } from '../interceptors/error-handling';

export type HttpAction =
  | 'load-vehicles'
  | 'delete-vehicle'
  | 'load-users'
  | 'load-reservations'
  | 'load-dashboard'
  | 'create-vehicle'
  | 'create-user'
  | 'create-reservation'
  | 'load-vehicle'
  | 'load-user'
  | 'load-reservation'
  | 'handover-reservation'
  | 'return-reservation'
  | 'cancel-reservation'
  | 'update-vehicle'
  | 'update-vehicle-status'
  | 'update-user'
  | 'delete-user'
  | 'search-vehicles'
  | 'search-drivers'
  | 'search-agents'
  | 'load-sessions'
  | 'revoke-session'
  | 'revoke-other-sessions';

const GENERIC_MESSAGE = 'Une erreur est survenue';
const GENERIC_400_MESSAGE =
  "Les informations saisies n'ont pas pu être validées. Veuillez réessayer.";

const NOT_FOUND_MESSAGE = 'Introuvable ou accès refusé.';
// Même texte pour 403 et 404 : un refus ne révèle pas sa cause
export const WRITE_DENIED_MESSAGE = 'Action impossible : élément introuvable ou accès refusé.';
// Création : pas de ressource existante, donc pas de « introuvable »
export const CREATE_DENIED_MESSAGE = 'Création impossible : accès refusé.';
const LOAD_SESSIONS_MESSAGE = 'Impossible de charger vos sessions.';

// Source unique : action puis statut puis texte (alimente le message et le contexte HTTP)
const MESSAGES: Record<HttpAction, Readonly<Record<number, string>>> = {
  'load-vehicles': {
    403: "Vous n'avez pas accès à la liste des véhicules.",
  },
  'load-reservations': {
    403: "Vous n'avez pas accès à la liste des réservations.",
  },
  'load-dashboard': {
    403: "Vous n'avez pas accès au tableau de bord.",
  },
  'load-users': {
    403: "Vous n'avez pas accès à la liste des utilisateurs.",
  },
  'create-vehicle': {
    400: GENERIC_400_MESSAGE,
    403: CREATE_DENIED_MESSAGE,
  },
  'create-user': {
    400: GENERIC_400_MESSAGE,
    403: CREATE_DENIED_MESSAGE,
    409: 'Cette adresse email est déjà utilisée.',
  },
  'create-reservation': {
    400: GENERIC_400_MESSAGE,
    403: WRITE_DENIED_MESSAGE,
    404: WRITE_DENIED_MESSAGE,
    409: "Ce véhicule n'est pas disponible sur cette période.",
  },
  // Texte provisoire : ces statuts affichent la page « introuvable », jamais de toast
  'load-vehicle': { 403: NOT_FOUND_MESSAGE, 404: NOT_FOUND_MESSAGE },
  'load-user': { 403: NOT_FOUND_MESSAGE, 404: NOT_FOUND_MESSAGE },
  'load-reservation': { 403: NOT_FOUND_MESSAGE, 404: NOT_FOUND_MESSAGE },
  'handover-reservation': {
    400: "Le kilométrage de départ n'est pas valide.",
    403: WRITE_DENIED_MESSAGE,
    404: WRITE_DENIED_MESSAGE,
    409: "La remise des clés n'est plus possible dans l'état actuel de la réservation ou du véhicule.",
  },
  'return-reservation': {
    400: "Les informations de retour n'ont pas pu être validées.",
    403: WRITE_DENIED_MESSAGE,
    404: WRITE_DENIED_MESSAGE,
    409: 'Cette réservation ne peut plus être clôturée (annulée, déjà retournée ou clés non remises).',
  },
  'cancel-reservation': {
    403: WRITE_DENIED_MESSAGE,
    404: WRITE_DENIED_MESSAGE,
    409: 'Cette réservation ne peut plus être annulée (véhicule déjà remis ou réservation déjà clôturée).',
  },
  'update-vehicle': {
    400: "Les informations du véhicule n'ont pas pu être validées.",
    403: WRITE_DENIED_MESSAGE,
    404: WRITE_DENIED_MESSAGE,
  },
  'update-vehicle-status': {
    403: WRITE_DENIED_MESSAGE,
    404: WRITE_DENIED_MESSAGE,
    422: "Ce changement de statut n'est pas possible dans l'état actuel du véhicule.",
  },
  'update-user': {
    400: "Les informations de l'utilisateur n'ont pas pu être validées.",
    403: WRITE_DENIED_MESSAGE,
    404: WRITE_DENIED_MESSAGE,
    409: "Cette modification est impossible dans l'état actuel de l'utilisateur.",
  },
  // Panne du serveur : l'écran affiche son propre message à la place du toast global
  'load-sessions': {
    500: LOAD_SESSIONS_MESSAGE,
    502: LOAD_SESSIONS_MESSAGE,
    503: LOAD_SESSIONS_MESSAGE,
    504: LOAD_SESSIONS_MESSAGE,
  },
  'revoke-session': { 403: WRITE_DENIED_MESSAGE, 404: WRITE_DENIED_MESSAGE },
  'revoke-other-sessions': { 403: WRITE_DENIED_MESSAGE },
  'delete-user': {
    403: WRITE_DENIED_MESSAGE,
    404: WRITE_DENIED_MESSAGE,
    409: "Cette action est impossible dans l'état actuel de l'utilisateur.",
  },
  'search-vehicles': { 403: "Vous n'avez pas accès à la recherche de véhicules." },
  'search-drivers': { 403: "Vous n'avez pas accès à la recherche de conducteurs." },
  'search-agents': { 403: "Vous n'avez pas accès à la recherche d'agents." },
  'delete-vehicle': {
    403: WRITE_DENIED_MESSAGE,
    404: WRITE_DENIED_MESSAGE,
    409: 'Ce véhicule a des réservations à venir ou en cours : annulez-les avant de le supprimer.',
  },
};

// Vrai si l'écran affiche lui-même ce statut pour cette action
export function isHandledHttpError(error: HttpErrorResponse, action: HttpAction): boolean {
  return error.status in MESSAGES[action];
}

// Texte français de l'action pour ce statut, jamais le corps de l'API
export function describeHttpError(error: HttpErrorResponse, action: HttpAction): string {
  return MESSAGES[action][error.status] ?? GENERIC_MESSAGE;
}

// Contexte HTTP : l'intercepteur ne toaste pas les statuts qui ont un texte
export function httpErrorContext(action: HttpAction): HttpContext {
  const statuses = Object.keys(MESSAGES[action]).map(Number);
  return new HttpContext().set(HANDLED_STATUSES, statuses);
}
