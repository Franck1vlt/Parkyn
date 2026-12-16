import { HttpRequest } from '@angular/common/http';
import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { provideTestApp } from '../../../testing/test-providers';
import { HANDLED_STATUSES } from '../../core/interceptors/error-handling';
import { Page } from '../../core/models/page.model';
import { AuthService, CurrentUser, Role } from '../../core/services/auth.service';
import { ReservationResponse } from '../../core/services/reservations.service';
import { ToastService } from '../../core/services/toast.service';
import { VehicleResponse } from '../../core/services/vehicles.service';
import { HomeDriverComponent } from './home-driver.component';

describe('HomeDriverComponent', () => {
  const reservationsUrl = `${environment.apiUrl}/reservations`;
  const vehiclesUrl = `${environment.apiUrl}/vehicles`;
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const TITLE = 'Mes dernières réservations';
  const EMPTY_TEXT = 'Aucune réservation pour le moment.';
  const ERROR_TEXT = 'Impossible de charger la liste. Rechargez la page.';
  const FORBIDDEN_TEXT = "Vous n'avez pas accès à la liste des réservations.";

  let fixture: ComponentFixture<HomeDriverComponent>;
  let httpMock: HttpTestingController;
  let show: ReturnType<typeof vi.spyOn>;
  let consoleError: ReturnType<typeof vi.spyOn>;
  let consoleLog: ReturnType<typeof vi.spyOn>;

  const isReservations = (r: HttpRequest<unknown>) =>
    r.method === 'GET' && r.url === reservationsUrl;
  const isVehicles = (r: HttpRequest<unknown>) => r.method === 'GET' && r.url === vehiclesUrl;

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {});
    await TestBed.configureTestingModule({
      imports: [HomeDriverComponent],
      providers: [provideTestApp()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    show = vi.spyOn(TestBed.inject(ToastService), 'show');
  });

  afterEach(() => {
    try {
      httpMock
        .match((r: HttpRequest<unknown>) => r.url === notificationsUrl)
        .forEach((r) => r.flush([]));
      httpMock.match(isVehicles).forEach((r) => r.flush(pageOf<VehicleResponse>([])));
      httpMock.verify();
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  // Referme toutes les requêtes restées ouvertes (liste vide pour les pages, tableau vide sinon)
  function drain(): void {
    httpMock
      .match(() => true)
      .forEach((r) => {
        r.flush(r.request.url === notificationsUrl ? [] : pageOf<unknown>([]));
      });
  }

  // Profil chargé par le vrai AuthService (réponse de GET /auth/me)
  function asUser(permissions: string[], role: Role = 'DRIVER') {
    const user: CurrentUser = {
      id: 'u1',
      firstname: 'Ada',
      lastname: 'Lovelace',
      email: 'ada@example.com',
      role,
      permissions,
    };
    TestBed.inject(AuthService).currentUserDetails().subscribe();
    httpMock.expectOne(`${environment.apiUrl}/auth/me`).flush(user);
  }

  function start() {
    fixture = TestBed.createComponent(HomeDriverComponent);
    fixture.detectChanges();
  }

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function pageOf<T>(content: T[]): Page<T> {
    return {
      content,
      page: { number: 0, size: 5, totalElements: content.length, totalPages: 1 },
    };
  }

  function vehicle(id = 'v1'): VehicleResponse {
    return {
      id,
      plateNumber: 'AB-123-CD',
      brand: 'Peugeot',
      model: '208',
      year: 2022,
      mileageKM: 1000,
      condition: 'GOOD',
      status: 'AVAILABLE',
      commissionedAt: '2022-01-01',
      createdAt: '2022-01-01T00:00:00Z',
    };
  }

  // Dates sans décalage : lues en heure locale, le résultat ne dépend pas du fuseau
  function reservation(
    id: string,
    overrides: Partial<ReservationResponse> = {},
  ): ReservationResponse {
    return {
      id,
      vehicleId: 'v1',
      driverId: 'd1',
      driverFirstName: 'Grace',
      driverLastName: 'Hopper',
      agentId: 'a1',
      agentFirstName: 'Ada',
      agentLastName: 'Lovelace',
      startDate: '2026-01-10T09:30:00',
      endDate: '2026-01-12T17:00:00',
      returnedAt: null,
      conditionBefore: 'GOOD',
      mileageStart: null,
      notesBefore: null,
      conditionAfter: null,
      mileageEnd: null,
      damageReported: null,
      damageDetails: null,
      notesAfter: null,
      status: 'UPCOMING',
      cancelledAt: null,
      handedOverAt: null,
      ...overrides,
    };
  }

  function answerReservations(body: object | null, status = 200) {
    httpMock.expectOne(isReservations).flush(body, { status, statusText: 'Status' });
    fixture.detectChanges();
  }

  function answerVehicles(body: object | null, status = 200) {
    httpMock.expectOne(isVehicles).flush(body, { status, statusText: 'Status' });
    fixture.detectChanges();
  }

  // Charge l'écran avec ces réservations et le véhicule v1
  function loadWith(reservations: ReservationResponse[]) {
    start();
    answerReservations(pageOf(reservations));
    answerVehicles(pageOf([vehicle()]));
  }

  function items(): HTMLElement[] {
    return Array.from(host().querySelectorAll<HTMLElement>('main li'));
  }

  function textOf(element: Element): string {
    return (element.textContent ?? '').replace(/\s+/g, ' ').trim();
  }

  function errorBlock(): HTMLElement | null {
    return host().querySelector<HTMLElement>('[data-testid="home-driver-error"]');
  }

  function statusBlock(): HTMLElement | null {
    return host().querySelector<HTMLElement>('[role="status"]');
  }

  // Plus petit élément dont le texte est exactement celui du badge
  function badgeIn(item: HTMLElement, label: string): HTMLElement | undefined {
    return Array.from(item.querySelectorAll<HTMLElement>('*')).find(
      (el) => el.children.length === 0 && textOf(el) === label,
    );
  }

  // La portée (les siennes ou toutes) est filtrée par le backend : l'écran envoie la même requête
  it('requests the 5 latest reservations sorted by start date descending', () => {
    try {
      start();

      const request = httpMock.expectOne(isReservations);
      expect(request.request.params.get('page')).toBe('0');
      expect(request.request.params.get('size')).toBe('5');
      expect(request.request.params.get('sort')).toBe('startDate,desc');
      expect(request.request.context.get(HANDLED_STATUSES)).toContain(403);
    } finally {
      drain();
    }
  });

  it('renders one list item per reservation in the order received', () => {
    loadWith([reservation('r3'), reservation('r1'), reservation('r2')]);

    expect(items()).toHaveLength(3);
    const hrefs = items().map((item) => item.querySelector('a')?.getAttribute('href'));
    expect(hrefs).toEqual(['/reservations/r3', '/reservations/r1', '/reservations/r2']);
  });

  it('shows the vehicle label and the period with times', () => {
    loadWith([reservation('r1')]);

    const text = textOf(items()[0]);
    expect(text).toContain('Peugeot 208 (AB-123-CD)');
    expect(text).toContain('10/01/2026 09:30 → 12/01/2026 17:00');
  });

  it('shows the status badge from the shared status table', () => {
    loadWith([
      reservation('r1', { status: 'IN_PROGRESS' }),
      reservation('r2', { status: 'CANCELLED' }),
    ]);

    const inProgress = badgeIn(items()[0], 'En cours');
    expect(inProgress).toBeDefined();
    expect(inProgress!.className).toContain('bg-blue-100');
    const cancelled = badgeIn(items()[1], 'Annulée');
    expect(cancelled).toBeDefined();
    expect(cancelled!.className).toContain('bg-gray-200');
  });

  it('links each reservation to its detail page', () => {
    loadWith([reservation('r1'), reservation('r2')]);

    for (const id of ['r1', 'r2']) {
      const link = host().querySelector<HTMLAnchorElement>(`main a[href="/reservations/${id}"]`);
      expect(link, `lien vers ${id}`).not.toBeNull();
      // Le lien porte un nom accessible : texte visible ou aria-label
      const name = textOf(link!) || link!.getAttribute('aria-label')?.trim();
      expect(name).toBeTruthy();
    }
  });

  it('has one h1 and a reservations card titled "Mes dernières réservations"', () => {
    loadWith([reservation('r1')]);

    const main = host().querySelector('main');
    expect(main).not.toBeNull();
    const headings = host().querySelectorAll('h1');
    expect(headings).toHaveLength(1);
    expect(textOf(headings[0])).toBe('Accueil');
    expect(headings[0].classList.contains('sr-only')).toBe(true);
    expect(main!.contains(headings[0])).toBe(true);
    const titles = Array.from(main!.querySelectorAll('h2')).map(textOf);
    expect(titles).toEqual([TITLE]);
  });

  it('shows a loading status before the answer and no empty text', () => {
    try {
      start();

      expect(statusBlock()).not.toBeNull();
      expect(textOf(statusBlock()!)).toBe('Chargement…');
      expect(host().textContent).not.toContain(EMPTY_TEXT);
      expect(errorBlock()).toBeNull();
      expect(items()).toHaveLength(0);
    } finally {
      drain();
    }
  });

  it('shows the empty message and a new reservation link when the user can create', () => {
    asUser(['reservation:read:own', 'reservation:create:own']);
    start();
    answerReservations(pageOf([]));
    answerVehicles(pageOf([vehicle()]));

    expect(host().textContent).toContain(EMPTY_TEXT);
    const link = host().querySelector<HTMLAnchorElement>('main a[href="/reservations/new"]');
    expect(link).not.toBeNull();
    expect(textOf(link!)).toBe('Nouvelle réservation');
    expect(statusBlock()).toBeNull();
    expect(errorBlock()).toBeNull();
  });

  it('shows the empty message without the new reservation link when the user cannot create', () => {
    asUser(['reservation:read:own']);
    start();
    answerReservations(pageOf([]));
    answerVehicles(pageOf([vehicle()]));

    expect(host().textContent).toContain(EMPTY_TEXT);
    expect(host().querySelector('a[href="/reservations/new"]')).toBeNull();
    expect(host().textContent).not.toContain('Nouvelle réservation');
  });

  it('keeps the list with a dash for the vehicle when the vehicles call fails', () => {
    start();
    answerReservations(pageOf([reservation('r1'), reservation('r2')]));
    answerVehicles({ message: 'SQL boom' }, 500);

    expect(items()).toHaveLength(2);
    expect(textOf(items()[0])).toContain('—');
    expect(textOf(items()[0])).not.toContain('Peugeot');
    expect(errorBlock()).toBeNull();
    expect(show).not.toHaveBeenCalled();
    // RxJS relance une erreur non gérée dans un setTimeout(0) : on avance les timers simulés pour la déclencher
    expect(() => vi.advanceTimersByTime(0)).not.toThrow();
  });

  it('shows the inline error and no empty text when the load fails with 500', () => {
    start();
    answerReservations({ message: 'SQL boom' }, 500);

    expect(errorBlock()).not.toBeNull();
    expect(textOf(errorBlock()!)).toBe(ERROR_TEXT);
    expect(host().textContent).not.toContain(EMPTY_TEXT);
    expect(items()).toHaveLength(0);
    expect(statusBlock()).toBeNull();
    // Le toast d'un 500 est celui de l'intercepteur, jamais celui du composant
    expect(show).not.toHaveBeenCalled();
  });

  it('toasts the load-reservations message once and shows the inline error on 403', () => {
    start();
    answerReservations({ message: 'forbidden' }, 403);

    expect(show).toHaveBeenCalledTimes(1);
    expect(show.mock.calls[0][0]).toBe(FORBIDDEN_TEXT);
    expect(errorBlock()).not.toBeNull();
    expect(textOf(errorBlock()!)).toBe(ERROR_TEXT);
    expect(host().textContent).not.toContain(EMPTY_TEXT);
  });

  it('shows the inline error and does not toast itself on 404', () => {
    start();
    answerReservations({ message: 'not found' }, 404);

    expect(errorBlock()).not.toBeNull();
    expect(textOf(errorBlock()!)).toBe(ERROR_TEXT);
    expect(host().textContent).not.toContain(EMPTY_TEXT);
    expect(show).not.toHaveBeenCalled();
  });

  // L'échec s'affiche dans l'écran, jamais dans la console
  it.each<[string, number]>([
    ['succeeds', 200],
    ['fails', 500],
  ])(
    'never calls console.error nor console.log on success and on failure (load %s)',
    (_label: string, status: number) => {
      start();
      answerReservations(
        status === 200 ? pageOf([reservation('r1')]) : { message: 'boom' },
        status,
      );
      if (status === 200) {
        answerVehicles(pageOf([vehicle()]));
      }

      expect(consoleError).not.toHaveBeenCalled();
      expect(consoleLog).not.toHaveBeenCalled();
    },
  );
});
