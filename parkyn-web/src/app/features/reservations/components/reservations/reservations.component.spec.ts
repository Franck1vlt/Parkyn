import { HttpRequest } from '@angular/common/http';
import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { environment } from '../../../../../environments/environment';
import { provideTestApp } from '../../../../../testing/test-providers';
import { HANDLED_STATUSES } from '../../../../core/interceptors/error-handling';
import { Page } from '../../../../core/models/page.model';
import { AuthService, Role } from '../../../../core/services/auth.service';
import {
  ReservationResponse,
  ReservationStatus,
} from '../../../../core/services/reservations.service';
import { ToastService } from '../../../../core/services/toast.service';
import { VehicleResponse } from '../../../../core/services/vehicles.service';
import { ReservationsComponent } from './reservations.component';

describe('ReservationsComponent', () => {
  let fixture: ComponentFixture<ReservationsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ReservationsComponent],
      providers: [provideTestApp()],
    }).compileComponents();

    fixture = TestBed.createComponent(ReservationsComponent);
  });

  // Test de fumée : l'injection de dépendances et le gabarit se résolvent sans erreur
  it('renders without error', () => {
    expect(() => fixture.detectChanges()).not.toThrow();
    expect(fixture.nativeElement.childElementCount).toBeGreaterThan(0);
  });
});

describe('ReservationsComponent error display', () => {
  const reservationsUrl = `${environment.apiUrl}/reservations`;
  const vehiclesUrl = `${environment.apiUrl}/vehicles`;
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const LOAD_ERROR_TEXT = 'Impossible de charger la liste. Rechargez la page.';
  const LOAD_FORBIDDEN_TEXT = "Vous n'avez pas accès à la liste des réservations.";
  const HEADERS = ['#', 'Véhicule', 'Agent', 'Conducteur', 'Début', 'Fin', 'Statut', 'Actions'];

  let fixture: ComponentFixture<ReservationsComponent>;
  let httpMock: HttpTestingController;
  let show: ReturnType<typeof vi.spyOn>;
  let consoleError: ReturnType<typeof vi.spyOn>;
  let consoleLog: ReturnType<typeof vi.spyOn>;

  const isList = (r: HttpRequest<unknown>) => r.method === 'GET' && r.url === reservationsUrl;
  const isVehicles = (r: HttpRequest<unknown>) => r.method === 'GET' && r.url === vehiclesUrl;

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {});
    await TestBed.configureTestingModule({
      imports: [ReservationsComponent],
      providers: [provideTestApp()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    show = vi.spyOn(TestBed.inject(ToastService), 'show');
  });

  afterEach(() => {
    // Le header demande ses notifications et l'écran la liste des véhicules : on les referme
    httpMock.match((r) => r.url === notificationsUrl).forEach((r) => r.flush([]));
    httpMock.match(isVehicles).forEach((r) => r.flush(vehiclesPage([])));
    httpMock.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function start() {
    fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
  }

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function reservation(id: string): ReservationResponse {
    return {
      id,
      vehicleId: 'v1',
      driverId: 'd1',
      driverFirstName: 'Grace',
      driverLastName: 'Hopper',
      agentId: 'a1',
      agentFirstName: 'Ada',
      agentLastName: 'Lovelace',
      startDate: '2026-01-10T00:00:00Z',
      endDate: '2026-01-12T00:00:00Z',
      returnedAt: null,
      conditionBefore: 'GOOD',
      mileageStart: 1000,
      notesBefore: null,
      conditionAfter: null,
      mileageEnd: null,
      damageReported: null,
      damageDetails: null,
      notesAfter: null,
      status: 'UPCOMING',
      cancelledAt: null,
      handedOverAt: null,
    };
  }

  function pageOf(totalElements: number, totalPages: number): Page<ReservationResponse> {
    return {
      content: [reservation('r1')],
      page: { number: 0, size: 10, totalElements, totalPages },
    };
  }

  function vehiclesPage(content: VehicleResponse[]): Page<VehicleResponse> {
    return {
      content,
      page: { number: 0, size: 10, totalElements: content.length, totalPages: 1 },
    };
  }

  function vehicle(): VehicleResponse {
    return {
      id: 'v1',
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

  function answerList(body: object | null, status = 200) {
    httpMock.expectOne(isList).flush(body, { status, statusText: 'Status' });
    fixture.detectChanges();
  }

  function answerVehicles(body: object | null, status = 200) {
    httpMock.expectOne(isVehicles).flush(body, { status, statusText: 'Status' });
    fixture.detectChanges();
  }

  function buttonByText(text: string): HTMLButtonElement | undefined {
    return Array.from(host().querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === text,
    );
  }

  function loadError(): HTMLElement | null {
    return host().querySelector<HTMLElement>('[data-testid="reservations-load-error"]');
  }

  function headerTexts(): string[] {
    return Array.from(host().querySelectorAll('thead th')).map((th) => th.textContent!.trim());
  }

  function dataRows(): NodeListOf<Element> {
    return host().querySelectorAll('tbody tr');
  }

  function changeFilter(value: string) {
    const select = host().querySelector<HTMLSelectElement>('select')!;
    select.value = value;
    select.dispatchEvent(new Event('change'));
  }

  it('shows the rows, the result count and the vehicle names after a successful load', () => {
    start();
    answerList(pageOf(3, 1));
    answerVehicles(vehiclesPage([vehicle()]));

    expect(headerTexts()).toEqual(HEADERS);
    expect(dataRows()).toHaveLength(1);
    expect(dataRows()[0].textContent).toContain('Hopper');
    expect(dataRows()[0].querySelectorAll('td')[1].textContent?.trim()).toBe(
      'Peugeot 208 (AB-123-CD)',
    );
    expect(host().textContent).toContain('3 résultats');
    expect(loadError()).toBeNull();
  });

  // Dates sans décalage : lues en heure locale, le résultat ne dépend pas du fuseau
  it('shows start and end with the time', () => {
    start();
    answerList({
      content: [
        {
          ...reservation('r1'),
          startDate: '2026-01-10T09:30:00',
          endDate: '2026-01-12T17:00:00',
        },
      ],
      page: { number: 0, size: 10, totalElements: 1, totalPages: 1 },
    });

    const cells = dataRows()[0].querySelectorAll('td');
    expect(cells[4].textContent?.trim()).toBe('10/01/2026 09:30');
    expect(cells[5].textContent?.trim()).toBe('12/01/2026 17:00');
  });

  // Page d'une seule réservation dans le statut demandé, sans date de retour
  function pageWithStatus(status: string): Page<ReservationResponse> {
    return {
      content: [{ ...reservation('r1'), status: status as ReservationStatus, returnedAt: null }],
      page: { number: 0, size: 10, totalElements: 1, totalPages: 1 },
    };
  }

  function statusBadge(): HTMLElement {
    return dataRows()[0].querySelectorAll('td')[6].querySelector('span')!;
  }

  const FILTER_CHOICES: [string, string][] = [
    ['À venir', 'UPCOMING'],
    ['En attente de remise', 'AWAITING_HANDOVER'],
    ['Véhicule non rendu', 'ON_HOLD'],
    ['En cours', 'IN_PROGRESS'],
    ['Retournée', 'RETURNED'],
    ['Annulée', 'CANCELLED'],
  ];

  // Le badge suit le statut renvoyé par l'API, pas la date de retour
  it.each<[ReservationStatus, string]>([
    ['UPCOMING', 'À venir'],
    ['AWAITING_HANDOVER', 'En attente de remise'],
    ['ON_HOLD', 'Véhicule non rendu'],
    ['IN_PROGRESS', 'En cours'],
    ['RETURNED', 'Retournée'],
    ['CANCELLED', 'Annulée'],
  ])('shows the badge label of the %s status in the row', (status, label) => {
    start();
    answerList(pageWithStatus(status));

    expect(statusBadge().textContent?.trim()).toBe(label);
    expect(dataRows()[0].textContent).not.toContain('Actif');
  });

  it('shows a cancelled reservation as "Annulée" in gray, not "Actif"', () => {
    start();
    answerList(pageWithStatus('CANCELLED'));

    expect(statusBadge().textContent?.trim()).toBe('Annulée');
    expect(statusBadge().classList.contains('bg-gray-200')).toBe(true);
    expect(statusBadge().classList.contains('text-gray-600')).toBe(true);
    expect(dataRows()[0].textContent).not.toContain('Actif');
  });

  it('shows "Statut inconnu" and never the raw value for an unknown status', () => {
    start();
    answerList(pageWithStatus('SOMETHING_NEW'));

    expect(statusBadge().textContent?.trim()).toBe('Statut inconnu');
    expect(dataRows()[0].textContent).not.toContain('SOMETHING_NEW');
    expect(dataRows()[0].textContent).not.toContain('Actif');
  });

  it('offers All and one option per reservation status with their values', () => {
    start();
    answerList(pageOf(1, 1));

    const select = host().querySelector<HTMLSelectElement>('select')!;
    const choices = Array.from(select.options).map((o) => [o.textContent?.trim(), o.value]);

    expect(choices).toEqual([['Tous', ''], ...FILTER_CHOICES]);
    expect(select.textContent).not.toContain('Actif');
  });

  it.each(FILTER_CHOICES.map(([, value]) => value))(
    'requests the chosen status when the filter changes to %s',
    (value: string) => {
      start();
      answerList(pageOf(1, 1));

      changeFilter(value);

      const request = httpMock.expectOne(isList);
      expect(request.request.params.get('status')).toBe(value);
      expect(request.request.params.get('page')).toBe('0');
      request.flush(pageOf(1, 1));
      fixture.detectChanges();
    },
  );

  // Les en-têtes restent, le message d'erreur est sous le tableau, sans lignes, compteur ni pagination
  it.each([500, 403])(
    'keeps the table headers and shows the load error below them when the load fails with %i',
    (status: number) => {
      start();
      expect(fixture.componentInstance.isLoading()).toBe(true);

      answerList({ message: 'SQL boom' }, status);

      expect(headerTexts()).toEqual(HEADERS);
      expect(dataRows()).toHaveLength(0);
      expect(loadError()).not.toBeNull();
      expect(loadError()!.textContent?.trim()).toBe(LOAD_ERROR_TEXT);
      expect(loadError()!.querySelector('button')).toBeNull();
      const table = host().querySelector('table')!;
      expect(table.contains(loadError())).toBe(false);
      expect(table.compareDocumentPosition(loadError()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
      expect(host().textContent).not.toMatch(/résultats?/);
      expect(buttonByText('Previous')).toBeUndefined();
      expect(buttonByText('Next')).toBeUndefined();
      expect(fixture.componentInstance.isLoading()).toBe(false);
    },
  );

  // Un seul toast avec le texte de l'action, et le 403 est déclaré comme géré à l'intercepteur
  it('toasts the load-reservations message once on a 403 and declares 403 as handled', () => {
    start();
    const request = httpMock.expectOne(isList);
    expect(request.request.context.get(HANDLED_STATUSES)).toContain(403);
    request.flush({ message: 'forbidden' }, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();

    expect(show).toHaveBeenCalledTimes(1);
    expect(show.mock.calls[0][0]).toBe(LOAD_FORBIDDEN_TEXT);
  });

  // Le toast des autres statuts reste à la charge de l'intercepteur
  it('does not toast anything itself when the load fails with a 500', () => {
    start();
    answerList({ message: 'SQL boom' }, 500);

    expect(show).not.toHaveBeenCalled();
  });

  // Un échec au changement de page ou de filtre se comporte comme un échec du chargement initial
  it.each<[string, () => void]>([
    ['page change', () => buttonByText('Next')!.click()],
    ['filter change', () => changeFilter('IN_PROGRESS')],
  ])(
    'clears the loaded page, resets the page index and shows the load error when a %s fails',
    (_label: string, trigger: () => void) => {
      start();
      answerList(pageOf(25, 3));
      expect(dataRows()).toHaveLength(1);
      expect(host().textContent).toContain('25 résultats');

      trigger();
      answerList(null, 500);

      expect(dataRows()).toHaveLength(0);
      expect(headerTexts()).toEqual(HEADERS);
      expect(host().textContent).not.toMatch(/résultats?/);
      expect(loadError()?.textContent?.trim()).toBe(LOAD_ERROR_TEXT);
      expect(buttonByText('Previous')).toBeUndefined();
      expect(buttonByText('Next')).toBeUndefined();
      expect(fixture.componentInstance.currentPage()).toBe(0);
      expect(fixture.componentInstance.isLoading()).toBe(false);
    },
  );

  // Un chargement réussi après un échec réaffiche la liste
  it('hides the load error and shows the list again when a filter change succeeds after a failure', () => {
    start();
    answerList(null, 500);

    changeFilter('RETURNED');
    answerList(pageOf(3, 1));

    expect(loadError()).toBeNull();
    expect(dataRows()).toHaveLength(1);
    expect(host().textContent).toContain('3 résultats');
  });

  // L'échec est affiché par l'écran, jamais journalisé dans la console
  it.each<[string, number]>([
    ['fails with 500', 500],
    ['fails with 403', 403],
    ['succeeds', 200],
  ])(
    'never calls console.error nor console.log when the load %s',
    (_label: string, status: number) => {
      start();
      answerList(status === 200 ? pageOf(3, 1) : { message: 'boom' }, status);

      expect(consoleError).not.toHaveBeenCalled();
      expect(consoleLog).not.toHaveBeenCalled();
    },
  );

  // L'échec de GET /vehicles ne casse pas la liste et ne lève pas d'erreur RxJS non gérée
  it('keeps the list and shows a dash for the vehicle when the vehicles call fails with a 500', () => {
    start();
    answerList(pageOf(1, 1));
    answerVehicles({ message: 'SQL boom' }, 500);

    expect(dataRows()).toHaveLength(1);
    expect(dataRows()[0].querySelectorAll('td')[1].textContent?.trim()).toBe('—');
    expect(loadError()).toBeNull();
    expect(fixture.componentInstance.isLoading()).toBe(false);
    // RxJS relance une erreur non gérée dans un setTimeout(0) : on avance les timers simulés pour la déclencher
    expect(() => vi.advanceTimersByTime(0)).not.toThrow();
  });
});

describe('ReservationsComponent new reservation button by permission', () => {
  const reservationsUrl = `${environment.apiUrl}/reservations`;
  const vehiclesUrl = `${environment.apiUrl}/vehicles`;
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const authUrl = `${environment.apiUrl}/auth`;
  const NEW_LABEL = 'Nouvelle réservation';
  const emptyPage = { content: [], page: { number: 0, size: 10, totalElements: 0, totalPages: 0 } };

  let fixture: ComponentFixture<ReservationsComponent>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    await TestBed.configureTestingModule({
      imports: [ReservationsComponent],
      providers: [provideTestApp()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    // Le header demande ses notifications, l'écran ses réservations et ses véhicules
    httpMock.match((r) => r.url === notificationsUrl).forEach((r) => r.flush([]));
    httpMock
      .match((r) => r.url === reservationsUrl || r.url === vehiclesUrl)
      .forEach((r) => r.flush(emptyPage));
    httpMock.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // Profil chargé par le vrai AuthService (réponse de GET /auth/me), puis écran affiché
  function start(permissions: string[], role: Role) {
    TestBed.inject(AuthService).currentUserDetails().subscribe();
    httpMock.expectOne(`${authUrl}/me`).flush({
      id: 'u1',
      firstname: 'Jean',
      lastname: 'Dupont',
      email: 'jean@parkyn.app',
      role,
      permissions,
    });
    fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
  }

  function newReservationButton(): Element | undefined {
    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a, button')).find(
      (element) => element.textContent?.trim() === NEW_LABEL,
    );
  }

  // Créer pour soi (own) ou pour tous (all) donne le bouton ; lire ou annuler ne suffit pas
  it.each<[string, string[], Role, boolean]>([
    ['reservation:create:own alone', ['reservation:create:own'], 'DRIVER', true],
    ['reservation:create:all alone', ['reservation:create:all'], 'DRIVER', true],
    [
      'every other reservation permission',
      [
        'reservation:read:own',
        'reservation:read:all',
        'reservation:update:own',
        'reservation:update:all',
        'reservation:cancel:own',
        'reservation:cancel:all',
        'reservation:return:all',
        'reservation:handover:all',
      ],
      'ADMIN',
      false,
    ],
    ['no permission', [], 'ADMIN', false],
  ])(
    'shows the new reservation button only for a profile with %s',
    (_label, permissions, role, visible) => {
      start(permissions, role);

      expect(newReservationButton() !== undefined).toBe(visible);
    },
  );
});
