import { HttpRequest, provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../environments/environment';
import { ErrorInterceptor } from '../../interceptors/error.interceptor';
import { NotificationResponse } from '../../services/notifications.service';
import { ToastService } from '../../services/toast.service';
import { HeaderComponent } from './header.component';

describe('HeaderComponent notifications with the real ErrorInterceptor', () => {
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const REFRESH_MS = 120000;
  const LOAD_ERROR = 'Impossible de charger les notifications.';
  const EMPTY_TEXT = 'Aucune notification';
  const unread1: NotificationResponse = {
    id: 'n1',
    type: 'NEW_RESERVATION',
    isRead: false,
    reservationId: 'r1',
    createdAt: '2026-01-10T09:30:00Z',
  };
  const unread2: NotificationResponse = {
    id: 'n2',
    type: 'VEHICLE_MAINTENANCE',
    isRead: false,
    reservationId: null,
    createdAt: '2026-01-10T10:30:00Z',
  };
  const read3: NotificationResponse = {
    id: 'n3',
    type: 'RESERVATION_ENDING_SOON',
    isRead: true,
    reservationId: 'r3',
    createdAt: '2026-01-09T08:00:00Z',
  };
  const fixtures: ComponentFixture<HeaderComponent>[] = [];
  let fixture: ComponentFixture<HeaderComponent>;
  let httpMock: HttpTestingController;
  let show: ReturnType<typeof vi.spyOn>;
  let consoleError: ReturnType<typeof vi.spyOn>;
  let consoleLog: ReturnType<typeof vi.spyOn>;

  const isList = (r: HttpRequest<unknown>) => r.method === 'GET' && r.url === notificationsUrl;
  const isMarkOne = (id: string) => (r: HttpRequest<unknown>) =>
    r.method === 'PATCH' && r.url === `${notificationsUrl}/${id}/read`;
  const isMarkAll = (r: HttpRequest<unknown>) =>
    r.method === 'PATCH' && r.url === `${notificationsUrl}/read-all`;

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {});
    await TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [
        provideHttpClient(withInterceptors([ErrorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    show = vi.spyOn(TestBed.inject(ToastService), 'show');
  });

  afterEach(() => {
    // Détruit les headers avant de refermer les requêtes restantes
    fixtures.splice(0).forEach((f: ComponentFixture<HeaderComponent>) => f.destroy());
    httpMock
      .match((r: HttpRequest<unknown>) => r.url === notificationsUrl)
      .forEach((r: TestRequest) => r.flush([]));
    httpMock.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function createHeader(): ComponentFixture<HeaderComponent> {
    const created = TestBed.createComponent(HeaderComponent);
    fixtures.push(created);
    created.detectChanges();
    return created;
  }

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  // Vide l'éventuelle erreur non gérée : elle est vérifiée dans son propre test
  function drainUnhandledErrors() {
    try {
      vi.advanceTimersByTime(0);
    } catch {
      // ignoré ici
    }
  }

  // Referme la requête de la liste : un tableau la réussit, un nombre la fait échouer
  function answerList(outcome: NotificationResponse[] | number, target = fixture) {
    const requests = httpMock.match(isList);
    requests.forEach((r: TestRequest) => {
      if (Array.isArray(outcome)) r.flush(outcome);
      else if (outcome === 0) r.error(new ProgressEvent('error'));
      else r.flush('SQL boom', { status: outcome, statusText: 'Status' });
    });
    target.detectChanges();
    expect(requests).toHaveLength(1);
    if (typeof outcome === 'number') drainUnhandledErrors();
  }

  // Referme une requête d'écriture avec une erreur, sans vider les erreurs non gérées
  function failWrite(matcher: (r: HttpRequest<unknown>) => boolean, status: number) {
    const requests = httpMock.match(matcher);
    requests.forEach((r: TestRequest) => {
      if (status === 0) r.error(new ProgressEvent('error'));
      else r.flush('SQL boom', { status, statusText: 'Status' });
    });
    fixture.detectChanges();
    expect(requests).toHaveLength(1);
  }

  function bellButton(): HTMLButtonElement {
    return Array.from(host().querySelectorAll('button')).find((b: HTMLButtonElement) =>
      b.textContent?.includes('View notifications'),
    )!;
  }

  // Ouvre le menu : l'ouverture relance un chargement
  function openMenu() {
    bellButton().click();
    fixture.detectChanges();
  }

  // Header créé, premier chargement répondu, menu ouvert, rechargement d'ouverture répondu
  function openWithLoaded(list: NotificationResponse[]) {
    fixture = createHeader();
    answerList(list);
    openMenu();
    answerList(list);
  }

  function errorElement(): HTMLElement | null {
    return host().querySelector<HTMLElement>('[data-testid="notifications-error"]');
  }

  function items(): HTMLElement[] {
    return Array.from(host().querySelectorAll<HTMLElement>('a.cursor-pointer'));
  }

  function itemLabels(): string[] {
    return items().map((a: HTMLElement) => a.textContent?.replace(/\s+/g, ' ').trim() ?? '');
  }

  function unreadDots(): number {
    return host().querySelectorAll('a.cursor-pointer span.bg-orange-400').length;
  }

  function badge(): string | null {
    return host().querySelector('span.bg-red-500')?.textContent?.trim() ?? null;
  }

  function markAllButton(): HTMLButtonElement {
    return Array.from(host().querySelectorAll('button')).find((b: HTMLButtonElement) =>
      b.textContent?.includes('Marquer toutes comme lues'),
    )!;
  }

  it('stops the refresh interval of a header once it is destroyed', async () => {
    const first = createHeader();
    answerList([], first);
    first.destroy();
    fixture = createHeader();
    answerList([]);

    await vi.advanceTimersByTimeAsync(REFRESH_MS);

    const requests = httpMock.match(isList);
    requests.forEach((r: TestRequest) => r.flush([]));
    expect(requests).toHaveLength(1);
  });

  it.each([0, 500])(
    'shows the load error and not the empty text when the first load fails with a %i',
    (status: number) => {
      fixture = createHeader();
      answerList(status);

      openMenu();
      answerList(status);

      expect(errorElement()).not.toBeNull();
      expect(errorElement()!.textContent?.trim()).toBe(LOAD_ERROR);
      expect(host().textContent).not.toContain(EMPTY_TEXT);
      expect(items()).toHaveLength(0);
    },
  );

  it('shows the empty text and no load error when the list loads empty', () => {
    fixture = createHeader();
    answerList([]);

    openMenu();
    answerList([]);

    expect(host().textContent).toContain(EMPTY_TEXT);
    expect(errorElement()).toBeNull();
    expect(show).not.toHaveBeenCalled();
  });

  it('removes the load error and shows the list and badge after a successful reload', () => {
    fixture = createHeader();
    answerList(500);
    openMenu();

    answerList([unread1, read3]);

    expect(errorElement()).toBeNull();
    expect(host().textContent).not.toContain(EMPTY_TEXT);
    expect(itemLabels()).toHaveLength(2);
    expect(itemLabels()[0]).toContain('Nouvelle réservation');
    expect(itemLabels()[1]).toContain('Réservation bientôt terminée');
    expect(badge()).toBe('1');
  });

  it('recovers on the periodic reload after a failed first load', async () => {
    fixture = createHeader();
    answerList(500);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);

    answerList([unread1, unread2]);
    openMenu();
    answerList([unread1, unread2]);

    expect(badge()).toBe('2');
    expect(errorElement()).toBeNull();
    expect(itemLabels()).toHaveLength(2);
  });

  it.each([0, 500])(
    'keeps the loaded list above the load error when a reload fails with a %i',
    (status: number) => {
      fixture = createHeader();
      answerList([unread1, read3]);
      openMenu();

      answerList(status);

      expect(itemLabels()).toHaveLength(2);
      expect(itemLabels()[0]).toContain('Nouvelle réservation');
      expect(badge()).toBe('1');
      expect(errorElement()?.textContent?.trim()).toBe(LOAD_ERROR);
      expect(host().textContent).not.toContain(EMPTY_TEXT);
      // Le message est placé avant la première notification
      const position = errorElement()!.compareDocumentPosition(items()[0]);
      expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    },
  );

  it.each<[number, string]>([
    [404, 'Ressource introuvable'],
    [500, 'Erreur serveur interne'],
  ])(
    'keeps the notification unread, shows one global toast and no unhandled error when marking it read fails with a %i',
    (status: number, text: string) => {
      openWithLoaded([unread1, unread2]);

      items()[0].click();
      failWrite(isMarkOne('n1'), status);

      expect(unreadDots()).toBe(2);
      expect(badge()).toBe('2');
      expect(show).toHaveBeenCalledTimes(1);
      expect(show).toHaveBeenCalledWith(text);
      expect(() => vi.advanceTimersByTime(0)).not.toThrow();
    },
  );

  it.each<[number, string]>([
    [0, 'Serveur injoignable'],
    [500, 'Erreur serveur interne'],
  ])(
    'keeps all notifications unread, shows one global toast and no unhandled error when marking all read fails with a %i',
    (status: number, text: string) => {
      openWithLoaded([unread1, unread2]);

      markAllButton().click();
      failWrite(isMarkAll, status);

      expect(unreadDots()).toBe(2);
      expect(badge()).toBe('2');
      expect(show).toHaveBeenCalledTimes(1);
      expect(show).toHaveBeenCalledWith(text);
      expect(() => vi.advanceTimersByTime(0)).not.toThrow();
    },
  );

  it('shows no toast when a reload fails with a 401', () => {
    fixture = createHeader();
    answerList([unread1]);
    openMenu();

    answerList(401);

    expect(show).not.toHaveBeenCalled();
  });

  it('shows one access denied toast on a 403 and keeps reloading afterwards', async () => {
    fixture = createHeader();
    answerList([]);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);

    answerList(403);

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('Accès refusé');

    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    answerList([unread1]);

    expect(badge()).toBe('1');
    expect(show).toHaveBeenCalledTimes(1);
  });

  it.each<[number, string]>([
    [0, 'Serveur injoignable'],
    [500, 'Erreur serveur interne'],
  ])(
    'shows one global toast per failed reload on repeated %i failures',
    async (status: number, text: string) => {
      fixture = createHeader();
      answerList(status);
      await vi.advanceTimersByTimeAsync(REFRESH_MS);
      answerList(status);
      await vi.advanceTimersByTimeAsync(REFRESH_MS);
      answerList(status);

      expect(show).toHaveBeenCalledTimes(3);
      show.mock.calls.forEach((call: unknown[]) => expect(call).toEqual([text]));
    },
  );

  it.each([0, 401, 403, 500])(
    'writes nothing to the console when a load fails with a %i',
    (status: number) => {
      fixture = createHeader();
      answerList([unread1]);
      openMenu();

      answerList(status);

      expect(consoleError).not.toHaveBeenCalled();
      expect(consoleLog).not.toHaveBeenCalled();
    },
  );

  it.each([0, 404, 500])(
    'writes nothing to the console when a write fails with a %i',
    (status: number) => {
      openWithLoaded([unread1, unread2]);

      items()[0].click();
      failWrite(isMarkOne('n1'), status);
      markAllButton().click();
      failWrite(isMarkAll, status);
      drainUnhandledErrors();

      expect(consoleError).not.toHaveBeenCalled();
      expect(consoleLog).not.toHaveBeenCalled();
    },
  );
});
