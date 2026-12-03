import { HttpRequest, provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { environment } from '../../../../../environments/environment';
import { ErrorInterceptor } from '../../../../core/interceptors/error.interceptor';
import { ToastService } from '../../../../core/services/toast.service';
import { DetailsVehicleComponent } from './details-vehicle.component';

describe('DetailsVehicleComponent with the real ErrorInterceptor', () => {
  const vehiclesUrl = `${environment.apiUrl}/vehicles`;
  const vehicleUrl = `${vehiclesUrl}/42`;
  const reservationsUrl = `${environment.apiUrl}/reservations`;
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const emptyPage = { content: [], page: { number: 0, size: 10, totalElements: 0, totalPages: 0 } };
  const vehicle = {
    id: '42',
    plateNumber: 'AA-001-BB',
    brand: 'Renault',
    model: 'Clio',
    year: 2022,
    mileageKM: 1000,
    condition: 'GOOD',
    status: 'AVAILABLE',
    commissionedAt: '2022-01-01',
    createdAt: '2022-01-01T00:00:00Z',
  };
  const ACTION_LABELS = ['Modifier', 'Supprimer', 'Mettre en maintenance', 'Rendre disponible'];
  let httpMock: HttpTestingController;
  let show: ReturnType<typeof vi.spyOn>;
  let consoleError: ReturnType<typeof vi.spyOn>;
  let router: Router;
  let harness: RouterTestingHarness;
  let host: HTMLElement;

  const isVehicle = (r: HttpRequest<unknown>) => r.method === 'GET' && r.url === vehicleUrl;
  const isVehiclesList = (r: HttpRequest<unknown>) => r.method === 'GET' && r.url === vehiclesUrl;
  const isReservations = (r: HttpRequest<unknown>) =>
    r.method === 'GET' && r.url === reservationsUrl && r.params.get('vehicleId') === '42';

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    await TestBed.configureTestingModule({
      imports: [DetailsVehicleComponent],
      providers: [
        provideHttpClient(withInterceptors([ErrorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([{ path: 'vehicles/:id', component: DetailsVehicleComponent }]),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    show = vi.spyOn(TestBed.inject(ToastService), 'show');
  });

  afterEach(() => {
    httpMock
      .match((r: HttpRequest<unknown>) => r.url === notificationsUrl)
      .forEach((r: TestRequest) => r.flush([]));
    httpMock.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function open(): Promise<void> {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/vehicles/42', DetailsVehicleComponent);
    harness.detectChanges();
    host = harness.routeNativeElement as HTMLElement;
  }

  // Répond sans effet à l'appel des réservations, s'il est parti
  function closeSideRequests(): void {
    httpMock.match(isReservations).forEach((r: TestRequest) => r.flush(emptyPage));
    harness.detectChanges();
  }

  function answerVehicle(status: number): void {
    const request = httpMock.expectOne(isVehicle);
    if (status === 0) {
      request.error(new ProgressEvent('error'));
    } else if (status === 200) {
      request.flush(vehicle, { status, statusText: 'OK' });
    } else {
      request.flush(null, { status, statusText: 'Status' });
    }
    closeSideRequests();
  }

  function byId(id: string): HTMLElement | null {
    return host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  }

  function buttonLabels(): string[] {
    return Array.from(host.querySelectorAll<HTMLButtonElement>('button')).map(
      (button: HTMLButtonElement) => button.textContent?.trim() ?? '',
    );
  }

  function visibleActions(): string[] {
    return buttonLabels().filter((label: string) => ACTION_LABELS.includes(label));
  }

  function expectNoContentNorActions(): void {
    expect(host.textContent).not.toContain('Informations du Véhicule');
    expect(host.textContent).not.toContain('Historique');
    expect(visibleActions()).toEqual([]);
  }

  describe('when the vehicle is not found or forbidden', () => {
    // La page reste sur la même URL : pas de redirection
    it.each([403, 404])('shows the not-found page in place on a %i', async (status: number) => {
      await open();
      const navigate = vi.spyOn(router, 'navigate');
      const navigateByUrl = vi.spyOn(router, 'navigateByUrl');

      answerVehicle(status);

      expect(byId('not-found')).not.toBeNull();
      expect(router.url).toBe('/vehicles/42');
      expect(navigate).not.toHaveBeenCalled();
      expect(navigateByUrl).not.toHaveBeenCalled();
    });

    // Le statut est déclaré géré : l'intercepteur ne toaste pas
    it.each([403, 404])('shows no toast on a %i', async (status: number) => {
      await open();

      answerVehicle(status);

      expect(show).not.toHaveBeenCalled();
    });

    it.each([403, 404])('hides the content and the actions on a %i', async (status: number) => {
      await open();

      answerVehicle(status);

      expectNoContentNorActions();
    });
  });

  describe('when the loading fails for another reason', () => {
    const cases: [number, string][] = [
      [500, 'Erreur serveur interne'],
      [0, 'Serveur injoignable'],
      [429, 'Trop de tentatives, réessayez plus tard'],
    ];

    // Seul le toast global de l'intercepteur prévient l'utilisateur
    it.each(cases)(
      'shows only the interceptor toast on a %i',
      async (status: number, message: string) => {
        await open();

        answerVehicle(status);

        expect(show).toHaveBeenCalledTimes(1);
        expect(show).toHaveBeenCalledWith(message);
      },
    );

    it.each(cases)(
      'shows no inline message and no not-found on a %i',
      async (status: number, message: string) => {
        await open();

        answerVehicle(status);

        expect(byId('not-found')).toBeNull();
        expect(host.querySelector('[role="alert"]')).toBeNull();
        expect(host.textContent).not.toContain(message);
        expect(host.textContent).not.toContain('Page introuvable');
      },
    );

    it.each(cases)('hides the content and the actions on a %i', async (status: number) => {
      await open();

      answerVehicle(status);

      expectNoContentNorActions();
    });
  });

  describe('when the vehicle fails to load', () => {
    const cases: [number, string[]][] = [
      [403, []],
      [404, []],
      [500, ['Erreur serveur interne']],
    ];

    // Une réservation demandée en parallèle pourrait afficher un second message différent
    it.each(cases)(
      'never requests the reservations and toasts only the vehicle status on a %i',
      async (status: number, toasts: string[]) => {
        await open();

        httpMock.expectOne(isVehicle).flush(null, { status, statusText: 'Status' });
        harness.detectChanges();
        const reservationRequests = httpMock.match(isReservations);

        expect(reservationRequests).toHaveLength(0);
        expect(show.mock.calls.map((call: unknown[]) => call[0])).toEqual(toasts);
      },
    );
  });

  describe('when the vehicle loads', () => {
    it('shows the vehicle and its actions without not-found nor toast', async () => {
      await open();

      answerVehicle(200);

      expect(host.textContent).toContain('Renault Clio');
      expect(host.textContent).toContain('AA-001-BB');
      expect(visibleActions()).toEqual(['Mettre en maintenance', 'Modifier', 'Supprimer']);
      expect(byId('not-found')).toBeNull();
      expect(show).not.toHaveBeenCalled();
    });

    // La page de détail n'affiche pas de liste de véhicules : aucun appel ne doit la demander
    it('does not request the vehicles list', async () => {
      await open();

      const listsAtOpening = httpMock.match(isVehiclesList);
      httpMock.expectOne(isVehicle).flush(vehicle, { status: 200, statusText: 'OK' });
      httpMock.expectOne(isReservations).flush(emptyPage, { status: 200, statusText: 'OK' });
      harness.detectChanges();
      const listsAfterLoad = httpMock.match(isVehiclesList);

      expect(listsAtOpening).toHaveLength(0);
      expect(listsAfterLoad).toHaveLength(0);
    });

    // L'appel des réservations part après la réponse du véhicule et son 403 déclenche le toast
    it('keeps the interceptor toast when the reservations call is forbidden', async () => {
      await open();

      httpMock.expectOne(isVehicle).flush(vehicle, { status: 200, statusText: 'OK' });
      httpMock.expectOne(isReservations).flush(null, { status: 403, statusText: 'Forbidden' });
      harness.detectChanges();

      expect(show).toHaveBeenCalledTimes(1);
      expect(show).toHaveBeenCalledWith('Accès refusé');
      expect(byId('not-found')).toBeNull();
      expect(host.textContent).toContain('Renault Clio');
    });
  });

  describe('console', () => {
    it.each([403, 404, 500, 0])(
      'logs nothing when the loading fails with %i',
      async (status: number) => {
        await open();

        answerVehicle(status);

        expect(consoleError).not.toHaveBeenCalled();
      },
    );
  });
});
