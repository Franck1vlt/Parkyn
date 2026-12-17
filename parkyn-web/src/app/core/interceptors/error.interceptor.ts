import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { WRITE_DENIED_MESSAGE } from '../errors/http-error-messages';
import { ToastService } from '../services/toast.service';
import {
  HANDLED_BY_SCREEN,
  HANDLED_STATUSES,
  QUIET_ERRORS,
  tooManyRequestsMessage,
} from './error-handling';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

export const ErrorInterceptor: HttpInterceptorFn = (req, next) => {
  const toastService = inject(ToastService);

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      // Statut listé par l'écran : il l'affiche lui-même, pas de toast
      const handled = req.context.get(HANDLED_STATUSES).includes(error.status);
      // Panne (0, 5xx) déjà signalée : une requête silencieuse ne la toaste pas à nouveau
      const quiet = req.context.get(QUIET_ERRORS) && (error.status === 0 || error.status >= 500);
      const message =
        handled || quiet ? null : toastMessage(error, req.context.get(HANDLED_BY_SCREEN));
      if (message) {
        // 429 et serveur injoignable : jamais de référence (l'appel garde un seul argument)
        const requestId =
          error.status === 429 || isUnreachable(error.status) ? null : requestIdOf(error);
        if (requestId) toastService.show(message, 'error', requestId);
        else toastService.show(message);
      }
      return throwError(() => error);
    }),
  );
};

// Identifiant de requête de l'en-tête, ou null s'il est absent ou de format invalide
function requestIdOf(error: HttpErrorResponse): string | null {
  const id = error.headers?.get('X-Request-Id')?.trim();
  return id && REQUEST_ID_PATTERN.test(id) ? id : null;
}

// Panne de joignabilité : statut 0, ou 502/504 renvoyés par nginx quand l'API est arrêtée
function isUnreachable(status: number): boolean {
  return status === 0 || status === 502 || status === 504;
}

// Message du toast, ou null si aucun toast ne doit s'afficher
function toastMessage(error: HttpErrorResponse, handledByScreen: boolean): string | null {
  if (error.status === 401) return null;
  if (error.status === 429) return handledByScreen ? null : tooManyRequestsMessage(error);
  if (isUnreachable(error.status)) return 'Serveur injoignable';
  if (error.status >= 500) return 'Erreur serveur interne';
  // 403 et 404 non déclarés : même texte, un refus ne révèle pas sa cause
  if (error.status === 403 || error.status === 404) return WRITE_DENIED_MESSAGE;
  return 'Une erreur est survenue';
}
