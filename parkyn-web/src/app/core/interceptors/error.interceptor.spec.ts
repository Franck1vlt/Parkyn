import {
  HttpClient,
  HttpContext,
  HttpHeaders,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ToastService } from '../services/toast.service';
import { ErrorInterceptor } from './error.interceptor';
import { HANDLED_BY_SCREEN, HANDLED_STATUSES, QUIET_ERRORS } from './error-handling';

describe('ErrorInterceptor', () => {
  const url = '/api/v1/a';
  // Texte commun du 403 et du 404 non déclarés : un refus ne révèle pas sa cause
  const DENIED_TEXT = 'Action impossible : élément introuvable ou accès refusé.';
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let show: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([ErrorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    show = vi.spyOn(TestBed.inject(ToastService), 'show');
  });

  afterEach(() => {
    httpMock.verify();
    vi.useRealTimers();
  });

  // Envoie une requête, répond avec l'erreur et renvoie les erreurs reçues par l'appelant
  function failWith(
    status: number,
    options: { body?: unknown; headers?: Record<string, string>; context?: HttpContext } = {},
  ): any[] {
    const errors: any[] = [];
    http.get(url, { context: options.context }).subscribe({ error: (e) => errors.push(e) });
    const request = httpMock.expectOne(url);
    // Statut 0 : le serveur n'a pas répondu (erreur réseau)
    if (status === 0) request.error(new ProgressEvent('error'));
    else
      request.flush(options.body ?? null, {
        status,
        statusText: 'Error',
        headers: options.headers,
      });
    return errors;
  }

  // Tous les 5xx donnent le même message
  it('shows the internal server error toast on a 500', () => {
    failWith(500);

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('Erreur serveur interne');
  });

  it('shows the internal server error toast on a 503', () => {
    failWith(503);

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('Erreur serveur interne');
  });

  // 502/504 : réponse de nginx quand l'API est arrêtée, traitée comme une panne de joignabilité
  it.each([502, 504])('shows the unreachable server toast on a %i', (status: number) => {
    failWith(status);

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('Serveur injoignable');
    expect(show.mock.calls[0]).toHaveLength(1);
  });

  it.each([403, 404])('shows the common not-found-or-denied toast on a %i', (status: number) => {
    failWith(status);

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith(DENIED_TEXT);
  });

  it('shows the same text on a 403 and on a 404, never the API body', () => {
    failWith(403, { body: { message: 'Forbidden secret' } });
    failWith(404, { body: 'Not found secret' });

    expect(show).toHaveBeenCalledTimes(2);
    expect(show.mock.calls[0]).toEqual(show.mock.calls[1]);
    expect(show.mock.calls[0]).toEqual([DENIED_TEXT]);
    show.mock.calls.forEach((call: unknown[]) => {
      expect(JSON.stringify(call)).not.toContain('secret');
    });
  });

  // Un 422 non déclaré par l'écran affiche le toast générique, quel que soit le corps
  it.each<[string, unknown]>([
    ['an object with a message', { message: 'Plaque déjà utilisée' }],
    ['a string', 'Plaque déjà utilisée'],
    ['no body', undefined],
  ])('shows the generic toast on a 422 with %s', (_label: string, body: unknown) => {
    failWith(422, { body });

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('Une erreur est survenue');
  });

  it.each([400, 409, 418])('shows the generic toast on a %i', (status) => {
    failWith(status);

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('Une erreur est survenue');
  });

  // Le corps de la réponse de l'API n'est jamais affiché à l'utilisateur
  it.each([400, 409, 418, 422, 500])('never displays the API body on a %i', (status: number) => {
    failWith(status, { body: { message: 'SQL boom secret' } });
    failWith(status, { body: 'SQL boom secret' });

    expect(show).toHaveBeenCalledTimes(2);
    show.mock.calls.forEach((call: unknown[]) => {
      expect(JSON.stringify(call)).not.toContain('SQL boom secret');
    });
  });

  // Les 401 sont gérés par AuthInterceptor et les écrans
  it('shows no toast on a 401', () => {
    failWith(401);

    expect(show).not.toHaveBeenCalled();
  });

  it.each([500, 401])('rethrows the original error to the caller on a %i', (status) => {
    const errors = failWith(status);

    expect(errors).toHaveLength(1);
    expect(errors[0].status).toBe(status);
  });

  // Statut 0 : le serveur n'a pas répondu
  it('shows the unreachable server toast on a network error', () => {
    const errors: any[] = [];
    http.get(url).subscribe({ error: (e) => errors.push(e) });
    httpMock.expectOne(url).error(new ProgressEvent('error'));

    expect(errors[0].status).toBe(0);
    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('Serveur injoignable');
  });

  // 429 sans jeton : toast avec le décompte
  it('shows the countdown toast on a 429 without the screen token', () => {
    failWith(429, { headers: { 'Retry-After': '30' } });

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('Trop de tentatives, réessayez dans 30 secondes');
  });

  it('uses the singular for a Retry-After of one second', () => {
    failWith(429, { headers: { 'Retry-After': '1' } });

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('Trop de tentatives, réessayez dans 1 seconde');
  });

  it.each([
    ['absent', undefined],
    ['non numeric', 'abc'],
    ['zero', '0'],
    ['negative', '-5'],
    ['an HTTP date', 'Wed, 21 Oct 2026 07:28:00 GMT'],
  ])('falls back to the generic delay when Retry-After is %s', (_label, value) => {
    failWith(429, { headers: value === undefined ? undefined : { 'Retry-After': value } });

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('Trop de tentatives, réessayez plus tard');
  });

  // 429 avec jeton : l'écran affiche son message, pas de toast
  it('stays silent on a 429 flagged as handled by the screen and rethrows it', () => {
    const context = new HttpContext().set(HANDLED_BY_SCREEN, true);

    const errors = failWith(429, { headers: { 'Retry-After': '30' }, context });

    expect(show).not.toHaveBeenCalled();
    expect(errors).toHaveLength(1);
    expect(errors[0].status).toBe(429);
  });

  // Statuts listés : l'écran affiche lui-même l'erreur, pas de toast
  it.each([400, 410])(
    'stays silent on a %i listed in HANDLED_STATUSES and rethrows it',
    (status) => {
      const context = new HttpContext().set(HANDLED_STATUSES, [400, 410]);

      const errors = failWith(status, { context });

      expect(show).not.toHaveBeenCalled();
      expect(errors).toHaveLength(1);
      expect(errors[0].status).toBe(status);
    },
  );

  // Un statut absent de la liste garde son toast habituel
  it.each([
    [500, 'Erreur serveur interne'],
    [404, DENIED_TEXT],
  ])('still toasts a status not listed in HANDLED_STATUSES (%i)', (status, message) => {
    const context = new HttpContext().set(HANDLED_STATUSES, [400, 410]);

    failWith(status, { context });

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith(message);
  });

  // HANDLED_BY_SCREEN ne silence que le 429
  it('still toasts a 400 flagged only with HANDLED_BY_SCREEN', () => {
    const context = new HttpContext().set(HANDLED_BY_SCREEN, true);

    failWith(400, { context });

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('Une erreur est survenue');
  });

  // Rechargement périodique : une panne (0, 5xx) déjà signalée ne reproduit pas son toast
  it.each([0, 500, 502, 504])(
    'stays silent on a %i when the request is flagged quiet and rethrows it',
    (status: number) => {
      const context = new HttpContext().set(QUIET_ERRORS, true);

      const errors = failWith(status, { context });

      expect(show).not.toHaveBeenCalled();
      expect(errors).toHaveLength(1);
      expect(errors[0].status).toBe(status);
    },
  );

  // Les autres statuts gardent leur toast même sur une requête silencieuse
  it.each<[number, string]>([
    [400, 'Une erreur est survenue'],
    [403, DENIED_TEXT],
    [404, DENIED_TEXT],
  ])('still toasts a %i on a request flagged quiet', (status: number, message: string) => {
    const context = new HttpContext().set(QUIET_ERRORS, true);

    failWith(status, { context });

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith(message);
  });

  it('still toasts the countdown on a 429 on a request flagged quiet', () => {
    const context = new HttpContext().set(QUIET_ERRORS, true);

    failWith(429, { headers: { 'Retry-After': '30' }, context });

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('Trop de tentatives, réessayez dans 30 secondes');
  });

  it('is not quiet by default', () => {
    expect(new HttpContext().get(QUIET_ERRORS)).toBe(false);

    failWith(0);

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('Serveur injoignable');
  });

  describe('request id', () => {
    const serverError = 'Erreur serveur interne';

    // L'identifiant de requête est transmis au toast avec le message du statut
    it.each([
      [400, 'Une erreur est survenue'],
      [403, DENIED_TEXT],
      [404, DENIED_TEXT],
      [422, 'Une erreur est survenue'],
      [500, serverError],
      [503, serverError],
    ])('passes the request id to the toast on a %i', (status, message) => {
      failWith(status, { headers: { 'X-Request-Id': 'abc12345' } });

      expect(show).toHaveBeenCalledTimes(1);
      expect(show).toHaveBeenCalledWith(message, 'error', 'abc12345');
    });

    // Formats d'identifiant acceptés
    it.each([
      ['8 characters', 'abc12345'],
      ['64 characters', 'a'.repeat(64)],
      ['a dashed UUID', '123e4567-e89b-12d3-a456-426614174000'],
    ])('accepts a request id of %s', (_label, id) => {
      failWith(500, { headers: { 'X-Request-Id': id } });

      expect(show).toHaveBeenCalledTimes(1);
      expect(show).toHaveBeenCalledWith(serverError, 'error', id);
    });

    // Les blancs autour de l'en-tête sont retirés
    it('trims the X-Request-Id header', () => {
      failWith(500, { headers: { 'X-Request-Id': ' abc12345 ' } });

      expect(show).toHaveBeenCalledTimes(1);
      expect(show).toHaveBeenCalledWith(serverError, 'error', 'abc12345');
    });

    // Un identifiant absent ou invalide n'est jamais transmis
    it.each([
      ['absent', undefined],
      ['empty', ''],
      ['blank', '   '],
      ['7 characters', 'abc1234'],
      ['65 characters', 'a'.repeat(65)],
      ['containing a space', 'abc 12345'],
      ['containing an underscore', 'abc_12345'],
      ['an HTML fragment', '<b>abc1234</b>'],
      ['made of accented letters', 'éééééééé'],
    ])('calls show with the message only when the id is %s', (_label, id) => {
      failWith(500, { headers: id === undefined ? undefined : { 'X-Request-Id': id } });

      expect(show).toHaveBeenCalledTimes(1);
      expect(show.mock.calls[0]).toEqual([serverError]);
      expect(show.mock.calls[0]).toHaveLength(1);
    });

    // Jamais d'identifiant sur un 429
    it('never passes a request id on a 429', () => {
      failWith(429, { headers: { 'Retry-After': '30', 'X-Request-Id': 'abc12345' } });

      expect(show).toHaveBeenCalledTimes(1);
      expect(show.mock.calls[0]).toEqual(['Trop de tentatives, réessayez dans 30 secondes']);
      expect(show.mock.calls[0]).toHaveLength(1);
    });

    // 502/504 : réponse de nginx sans API, jamais de référence
    it.each([502, 504])('never passes a request id on a %i', (status: number) => {
      failWith(status, { headers: { 'X-Request-Id': 'abc12345' } });

      expect(show).toHaveBeenCalledTimes(1);
      expect(show.mock.calls[0]).toEqual(['Serveur injoignable']);
      expect(show.mock.calls[0]).toHaveLength(1);
    });

    // Jamais d'identifiant sur une erreur réseau
    it('never passes a request id on a network error', () => {
      http.get(url).subscribe({ error: () => undefined });
      httpMock.expectOne(url).error(new ProgressEvent('error'), {
        headers: new HttpHeaders({ 'X-Request-Id': 'abc12345' }),
      });

      expect(show).toHaveBeenCalledTimes(1);
      expect(show.mock.calls[0]).toEqual(['Serveur injoignable']);
      expect(show.mock.calls[0]).toHaveLength(1);
    });
  });
});
