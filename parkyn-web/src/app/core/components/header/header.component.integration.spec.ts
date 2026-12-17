import { HttpRequest, provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { environment } from '../../../../environments/environment';
import { QUIET_ERRORS } from '../../interceptors/error-handling';
import { ErrorInterceptor } from '../../interceptors/error.interceptor';
import { AuthService, CurrentUser, Role } from '../../services/auth.service';
import { NotificationResponse } from '../../services/notifications.service';
import { ToastService } from '../../services/toast.service';
import { HeaderComponent } from './header.component';

describe('HeaderComponent notifications with the real ErrorInterceptor', () => {
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const REFRESH_MS = 120000;
  const LOAD_ERROR = 'Impossible de charger les notifications.';
  const EMPTY_TEXT = 'Aucune notification';
  const DENIED_TEXT = 'Action impossible : élément introuvable ou accès refusé.';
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
    // La fin de session redirige vers /login : on évite la vraie navigation
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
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

  // Indique si la requête a été envoyée avec le jeton de silence
  function isQuiet(request: TestRequest): boolean {
    return request.request.context.get(QUIET_ERRORS);
  }

  // Referme la requête de la liste : un tableau la réussit, un nombre la fait échouer
  function answerList(outcome: NotificationResponse[] | number, target = fixture): TestRequest[] {
    const requests = httpMock.match(isList);
    requests.forEach((r: TestRequest) => {
      if (Array.isArray(outcome)) r.flush(outcome);
      else if (outcome === 0) r.error(new ProgressEvent('error'));
      else r.flush('SQL boom', { status: outcome, statusText: 'Status' });
    });
    target.detectChanges();
    expect(requests).toHaveLength(1);
    return requests;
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
    return host().querySelector<HTMLButtonElement>('[data-testid="notifications-bell"]')!;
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
    return Array.from(host().querySelectorAll<HTMLElement>('[data-testid="notification-item"]'));
  }

  function itemLabels(): string[] {
    return items().map((a: HTMLElement) => a.textContent?.replace(/\s+/g, ' ').trim() ?? '');
  }

  function unreadDots(): number {
    return host().querySelectorAll('[data-testid="notification-unread-dot"]').length;
  }

  function badge(): string | null {
    const element = host().querySelector('[data-testid="notifications-badge"]');
    return element?.textContent?.trim() ?? null;
  }

  function markAllButton(): HTMLButtonElement {
    return host().querySelector<HTMLButtonElement>('[data-testid="notifications-mark-all"]')!;
  }

  const authUrl = `${environment.apiUrl}/auth`;
  const userA: CurrentUser = {
    id: 'u1',
    firstname: 'Alice',
    lastname: 'Martin',
    email: 'alice@example.com',
    role: 'ADMIN',
    permissions: [],
  };
  const userB: CurrentUser = {
    id: 'u2',
    firstname: 'Bruno',
    lastname: 'Durand',
    email: 'bruno@example.com',
    role: 'AGENT',
    permissions: [],
  };

  // Connecte un utilisateur par le vrai AuthService (réponse de GET /auth/me)
  function signIn(user: CurrentUser) {
    TestBed.inject(AuthService).currentUserDetails().subscribe();
    httpMock.expectOne(`${authUrl}/me`).flush(user);
  }

  // Fin de session par déconnexion explicite (POST /auth/logout répondu)
  function endSessionByLogout() {
    TestBed.inject(AuthService).logout();
    httpMock.expectOne({ method: 'POST', url: `${authUrl}/logout` }).flush(null);
  }

  // Fin de session par effacement local : le refresh est refusé (401)
  function endSessionByRefreshRefusal() {
    TestBed.inject(AuthService)
      .refresh()
      .subscribe({ error: () => {} });
    httpMock
      .expectOne({ method: 'POST', url: `${authUrl}/refresh` })
      .flush('', { status: 401, statusText: 'Unauthorized' });
  }

  const sessionEnds: [string, () => void][] = [
    ['an explicit logout', endSessionByLogout],
    ['a refused refresh clearing the local session', endSessionByRefreshRefusal],
  ];

  // Détruit le header de l'utilisateur A, termine sa session et connecte B
  async function switchToUserB(endSession: () => void) {
    fixtures.splice(0).forEach((f: ComponentFixture<HeaderComponent>) => f.destroy());
    endSession();
    await vi.advanceTimersByTimeAsync(0);
    signIn(userB);
  }

  it.each(sessionEnds)(
    'runs the initial and periodic loads for the next user after a 403 then %s',
    async (_label: string, endSession: () => void) => {
      signIn(userA);
      fixture = createHeader();
      answerList(403);
      await switchToUserB(endSession);

      fixture = createHeader();
      answerList([unread1]);
      await vi.advanceTimersByTimeAsync(REFRESH_MS);
      answerList([unread1, unread2]);

      expect(badge()).toBe('2');
      expect(show).toHaveBeenCalledTimes(1);
      expect(show).toHaveBeenCalledWith(DENIED_TEXT);
    },
  );

  const outageThenSessionEnd = sessionEnds.flatMap(([label, end]: [string, () => void]) =>
    [0, 500].map((status: number): [string, () => void, number] => [label, end, status]),
  );

  it.each(outageThenSessionEnd)(
    'toasts the first outage of the next user after an outage then %s (status %i)',
    async (_label: string, endSession: () => void, status: number) => {
      signIn(userA);
      fixture = createHeader();
      answerList(status);
      expect(show).toHaveBeenCalledTimes(1);
      await switchToUserB(endSession);

      fixture = createHeader();
      const requests = answerList(status);

      expect(isQuiet(requests[0])).toBe(false);
      expect(show).toHaveBeenCalledTimes(2);
    },
  );

  it.each([0, 500, 502, 504])(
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

  it.each([0, 500, 502, 504])(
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
    [404, DENIED_TEXT],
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

  // Après un 403 : un seul toast, puis plus aucune requête périodique
  it('shows one access denied toast on a 403 and stops the periodic reload', async () => {
    fixture = createHeader();
    answerList([]);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    answerList(403);

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith(DENIED_TEXT);

    await vi.advanceTimersByTimeAsync(3 * REFRESH_MS);
    const requests = httpMock.match(isList);
    requests.forEach((r: TestRequest) => r.flush([]));

    expect(requests).toHaveLength(0);
    expect(show).toHaveBeenCalledTimes(1);
  });

  it('reloads again when the menu is reopened after a 403', async () => {
    fixture = createHeader();
    answerList(403);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    expect(httpMock.match(isList)).toHaveLength(0);

    openMenu();
    answerList([unread1]);

    expect(badge()).toBe('1');
    expect(itemLabels()).toHaveLength(1);
    expect(errorElement()).toBeNull();
  });

  it('does not start any reload in a header recreated after a 403 until the menu is opened', async () => {
    const first = createHeader();
    answerList(403, first);
    first.destroy();

    fixture = createHeader();
    await vi.advanceTimersByTimeAsync(3 * REFRESH_MS);
    const requests = httpMock.match(isList);
    requests.forEach((r: TestRequest) => r.flush([]));

    expect(requests).toHaveLength(0);
    expect(show).toHaveBeenCalledTimes(1);

    openMenu();
    answerList([unread1]);

    expect(badge()).toBe('1');
  });

  // Panne (0, 5xx) : un seul toast global, puis silence jusqu'au retour de l'API
  it.each<[number, string]>([
    [0, 'Serveur injoignable'],
    [500, 'Erreur serveur interne'],
    [502, 'Serveur injoignable'],
    [504, 'Serveur injoignable'],
  ])(
    'shows one global toast on the first %i failure then stays silent on later reloads',
    async (status: number, text: string) => {
      fixture = createHeader();
      answerList(status);
      await vi.advanceTimersByTimeAsync(REFRESH_MS);
      answerList(status);
      await vi.advanceTimersByTimeAsync(REFRESH_MS);
      answerList(status);
      openMenu();
      answerList(status);

      expect(show).toHaveBeenCalledTimes(1);
      expect(show).toHaveBeenCalledWith(text);
    },
  );

  it('sends the first reload of a header without the quiet flag', () => {
    fixture = createHeader();

    const requests = answerList([]);

    expect(isQuiet(requests[0])).toBe(false);
  });

  it.each([0, 500, 502, 504])(
    'sends the periodic reload and the menu reload with the quiet flag after a %i failure',
    async (status: number) => {
      fixture = createHeader();
      answerList(status);
      await vi.advanceTimersByTimeAsync(REFRESH_MS);
      const periodic = answerList(status);
      openMenu();
      const onOpen = answerList(status);

      expect(isQuiet(periodic[0])).toBe(true);
      expect(isQuiet(onOpen[0])).toBe(true);
    },
  );

  it('sends the quiet flag on the reload that follows a failure and drops it after a success', async () => {
    fixture = createHeader();
    answerList(500);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    const whileDown = answerList([unread1]);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    const afterRecovery = answerList([unread1]);

    expect(isQuiet(whileDown[0])).toBe(true);
    expect(isQuiet(afterRecovery[0])).toBe(false);
  });

  it('shows a new toast when the API fails again after a success', async () => {
    fixture = createHeader();
    answerList(500);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    answerList(500);
    expect(show).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    answerList([]);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    answerList(500);

    expect(show).toHaveBeenCalledTimes(2);
    expect(show).toHaveBeenLastCalledWith('Erreur serveur interne');
  });

  it('keeps the inline load error visible while the global toast is silenced', async () => {
    fixture = createHeader();
    answerList(500);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    answerList(500);
    openMenu();
    answerList(500);

    expect(show).toHaveBeenCalledTimes(1);
    expect(errorElement()?.textContent?.trim()).toBe(LOAD_ERROR);
  });

  // Les actions de l'utilisateur toastent toujours, même pendant une panne signalée
  it('still toasts when marking one notification read fails during an outage', async () => {
    openWithLoaded([unread1, unread2]);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    answerList(500);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    answerList(500);
    expect(show).toHaveBeenCalledTimes(1);

    items()[0].click();
    failWrite(isMarkOne('n1'), 500);

    expect(show).toHaveBeenCalledTimes(2);
    expect(show).toHaveBeenLastCalledWith('Erreur serveur interne');
    expect(badge()).toBe('2');
  });

  it('still toasts when marking all notifications read fails during an outage', async () => {
    openWithLoaded([unread1, unread2]);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    answerList(0);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    answerList(0);
    expect(show).toHaveBeenCalledTimes(1);

    markAllButton().click();
    failWrite(isMarkAll, 0);

    expect(show).toHaveBeenCalledTimes(2);
    expect(show).toHaveBeenLastCalledWith('Serveur injoignable');
    expect(badge()).toBe('2');
  });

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

      expect(consoleError).not.toHaveBeenCalled();
      expect(consoleLog).not.toHaveBeenCalled();
    },
  );

  describe('HeaderComponent shared notifications across pages', () => {
    // Referme toutes les requêtes de liste en attente et renvoie leur nombre
    function drainList(): number {
      const requests = httpMock.match(isList);
      requests.forEach((r: TestRequest) => r.flush([]));
      return requests.length;
    }

    it('sends no GET when a new header replaces the previous one', () => {
      const first = createHeader();
      answerList([unread1], first);
      first.destroy();

      fixture = createHeader();

      expect(httpMock.match(isList)).toHaveLength(0);
    });

    it('shows the already loaded list and badge in the new header without any request', () => {
      const first = createHeader();
      answerList([unread1, read3], first);
      first.destroy();

      fixture = createHeader();
      expect(badge()).toBe('1');
      expect(httpMock.match(isList)).toHaveLength(0);

      // L'ouverture du menu lance un rechargement : la liste est déjà affichée pendant ce temps
      openMenu();
      expect(itemLabels()).toHaveLength(2);
      expect(itemLabels()[0]).toContain('Nouvelle réservation');
      answerList([unread1, read3]);
    });

    it('keeps a single 2 minutes timer when two headers exist at the same time', async () => {
      const first = createHeader();
      answerList([], first);
      createHeader();
      drainList();

      await vi.advanceTimersByTimeAsync(REFRESH_MS);

      expect(drainList()).toBe(1);
    });

    it('keeps the periodic reload running after the header is destroyed', async () => {
      const first = createHeader();
      answerList([], first);
      first.destroy();

      await vi.advanceTimersByTimeAsync(REFRESH_MS);
      const requests = httpMock.match(isList);
      requests.forEach((r: TestRequest) => r.flush([unread1]));
      expect(requests).toHaveLength(1);

      // Le rechargement fait sans header est visible dans le header suivant
      fixture = createHeader();
      expect(badge()).toBe('1');
    });

    it('shows the read state set in one header in the next header', () => {
      openWithLoaded([unread1, unread2]);
      items()[0].click();
      httpMock.expectOne(isMarkOne('n1')).flush(null);
      fixture.detectChanges();
      expect(badge()).toBe('1');
      fixture.destroy();

      fixture = createHeader();

      expect(badge()).toBe('1');
      expect(httpMock.match(isList)).toHaveLength(0);
    });
  });
});

describe('HeaderComponent navigation links by permission', () => {
  const authUrl = `${environment.apiUrl}/auth`;
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  // Catalogue des permissions posées en base par les migrations de l'API
  const ALL_PERMISSIONS = [
    'reservation:read:own',
    'reservation:read:all',
    'reservation:create:own',
    'reservation:create:all',
    'reservation:update:own',
    'reservation:update:all',
    'reservation:cancel:own',
    'reservation:cancel:all',
    'reservation:return:all',
    'reservation:handover:all',
    'vehicle:read',
    'vehicle:create',
    'vehicle:update',
    'vehicle:delete',
    'vehicle:status:update',
    'user:read:own',
    'user:read:all',
    'user:create',
    'user:update',
    'user:status:update',
    'user:roles:assign',
    'roles:manage',
    'notification:read:own',
    'dashboard:read:all',
  ];
  const LINK_HREFS = ['/reservations', '/vehicles', '/users'];
  // Permissions qui ouvrent chaque lien : une seule suffit
  const LINK_PERMISSIONS: Record<string, string[]> = {
    '/reservations': ['reservation:read:all', 'reservation:read:own'],
    '/vehicles': ['vehicle:read'],
    '/users': ['user:read:all'],
  };
  // Quatre cas par lien : permission présente ou non, menu mobile fermé ou ouvert
  const linkCases = LINK_HREFS.flatMap((href: string) =>
    [true, false].flatMap((granted: boolean) =>
      [false, true].map((menuOpen: boolean): [string, boolean, boolean] => [
        href,
        granted,
        menuOpen,
      ]),
    ),
  );

  let fixture: ComponentFixture<HeaderComponent>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    await TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    fixture?.destroy();
    httpMock
      .match((r: HttpRequest<unknown>) => r.url === notificationsUrl)
      .forEach((r: TestRequest) => r.flush([]));
    httpMock.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // Profil chargé par le vrai AuthService (réponse de GET /auth/me), puis header affiché
  function render(permissions: string[], role: Role = 'DRIVER') {
    const me: CurrentUser = {
      id: 'u1',
      firstname: 'Alice',
      lastname: 'Martin',
      email: 'alice@example.com',
      role,
      permissions,
    };
    TestBed.inject(AuthService).currentUserDetails().subscribe();
    httpMock.expectOne(`${authUrl}/me`).flush(me);
    fixture = TestBed.createComponent(HeaderComponent);
    fixture.detectChanges();
  }

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function buttonByText(text: string): HTMLButtonElement | undefined {
    return Array.from(host().querySelectorAll('button')).find(
      (b: HTMLButtonElement) => b.textContent?.trim() === text,
    );
  }

  function openMobileMenu() {
    buttonByText('Open main menu')!.click();
    fixture.detectChanges();
  }

  // Le bouton rond porte les initiales : AM pour Alice Martin
  function openProfileMenu() {
    buttonByText('AM')!.click();
    fixture.detectChanges();
  }

  // Nombre de liens vers cette adresse : un dans la barre, un de plus dans le menu mobile ouvert
  function linkCount(href: string): number {
    return host().querySelectorAll(`a[href="${href}"]`).length;
  }

  it.each(linkCases)(
    'shows the %s link only with its permission (permission granted: %s, mobile menu open: %s)',
    (href: string, granted: boolean, menuOpen: boolean) => {
      const opening = LINK_PERMISSIONS[href];
      // Accordée : la seule permission du lien ; refusée : tout le catalogue sauf celles du lien
      render(granted ? [opening[0]] : ALL_PERMISSIONS.filter((p: string) => !opening.includes(p)));
      if (menuOpen) openMobileMenu();

      const expected = granted ? (menuOpen ? 2 : 1) : 0;
      expect(linkCount(href)).toBe(expected);
    },
  );

  // Sans permission, la navigation disparaît mais le profil et la déconnexion restent
  it('shows no navigation link without permission but keeps the profile and logout entries', () => {
    render([], 'ADMIN');
    openMobileMenu();
    openProfileMenu();

    LINK_HREFS.forEach((href: string) => expect(linkCount(href)).toBe(0));
    expect(linkCount('/profile')).toBe(1);
    expect(buttonByText('Se déconnecter')).toBeDefined();
  });

  // Lire ses seules réservations suffit pour voir le lien
  it.each([false, true])(
    'shows the reservations link with reservation:read:own alone (mobile menu open: %s)',
    (menuOpen: boolean) => {
      render(['reservation:read:own']);
      if (menuOpen) openMobileMenu();

      expect(linkCount('/reservations')).toBe(menuOpen ? 2 : 1);
    },
  );
});

// Page d'arrivée vide : la vraie page ferait ses propres appels HTTP
@Component({ selector: 'app-sessions-stub', template: '' })
class SessionsStubComponent {}

describe('HeaderComponent profile menu sessions link', () => {
  const authUrl = `${environment.apiUrl}/auth`;
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  let fixture: ComponentFixture<HeaderComponent>;
  let httpMock: HttpTestingController;
  let router: Router;

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    await TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'profile/sessions', component: SessionsStubComponent }]),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    fixture?.destroy();
    httpMock
      .match((r: HttpRequest<unknown>) => r.url === notificationsUrl)
      .forEach((r: TestRequest) => r.flush([]));
    httpMock.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // Profil sans aucune permission chargé par le vrai AuthService, puis header affiché
  function render(): void {
    const me: CurrentUser = {
      id: 'u1',
      firstname: 'Alice',
      lastname: 'Martin',
      email: 'alice@example.com',
      role: 'DRIVER',
      permissions: [],
    };
    TestBed.inject(AuthService).currentUserDetails().subscribe();
    httpMock.expectOne(`${authUrl}/me`).flush(me);
    fixture = TestBed.createComponent(HeaderComponent);
    fixture.detectChanges();
  }

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function buttonByText(text: string): HTMLButtonElement | undefined {
    return Array.from(host().querySelectorAll('button')).find(
      (b: HTMLButtonElement) => b.textContent?.trim() === text,
    );
  }

  // Le bouton rond porte les initiales : AM pour Alice Martin
  function openProfileMenu(): void {
    buttonByText('AM')!.click();
    fixture.detectChanges();
  }

  function sessionsLink(): HTMLAnchorElement | undefined {
    return Array.from(host().querySelectorAll('a')).find(
      (a: HTMLAnchorElement) => a.textContent?.trim() === 'Mes sessions',
    );
  }

  it('shows a Mes sessions link to /profile/sessions in the profile menu, whatever the permissions', () => {
    render();
    openProfileMenu();

    const link = sessionsLink();

    expect(link, 'lien « Mes sessions » introuvable').toBeDefined();
    expect(link!.getAttribute('href')).toBe('/profile/sessions');
  });

  it('places the sessions link below the profile link and above the logout button', () => {
    render();
    openProfileMenu();

    const profileLink = host().querySelector<HTMLAnchorElement>('a[href="/profile"]')!;
    const link = sessionsLink();
    const logout = buttonByText('Se déconnecter')!;

    expect(link, 'lien « Mes sessions » introuvable').toBeDefined();
    const afterProfile = profileLink.compareDocumentPosition(link!);
    const beforeLogout = link!.compareDocumentPosition(logout);
    expect(afterProfile & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(beforeLogout & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('closes the profile menu and opens the sessions page when the link is clicked', async () => {
    render();
    openProfileMenu();
    const link = sessionsLink();
    expect(link, 'lien « Mes sessions » introuvable').toBeDefined();

    link!.click();
    fixture.detectChanges();
    // Timers simulés : on laisse la navigation se terminer sans attendre la stabilité
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();

    expect(sessionsLink()).toBeUndefined();
    expect(buttonByText('Se déconnecter')).toBeUndefined();
    expect(router.url).toBe('/profile/sessions');
  });
});
