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
import { DetailsReservationComponent } from './details-reservation.component';

describe('DetailsReservationComponent with the real ErrorInterceptor', () => {
  const reservationUrl = `${environment.apiUrl}/reservations/42`;
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const reservation = {
    id: '42',
    vehicleId: '7',
    driverId: '9',
    driverFirstName: 'Jeanne',
    driverLastName: 'Martin',
    agentId: '3',
    agentFirstName: null,
    agentLastName: null,
    startDate: '2026-01-10',
    endDate: '2026-01-12',
    returnedAt: null,
    conditionBefore: 'GOOD',
    mileageStart: 1000,
    notesBefore: null,
    conditionAfter: null,
    mileageEnd: null,
    damageReported: null,
    damageDetails: null,
    notesAfter: null,
  };
  const ACTION_LABELS = ['Clôturer la réservation'];
  let httpMock: HttpTestingController;
  let show: ReturnType<typeof vi.spyOn>;
  let consoleError: ReturnType<typeof vi.spyOn>;
  let router: Router;
  let harness: RouterTestingHarness;
  let host: HTMLElement;

  const isReservation = (r: HttpRequest<unknown>) => r.method === 'GET' && r.url === reservationUrl;

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    await TestBed.configureTestingModule({
      imports: [DetailsReservationComponent],
      providers: [
        provideHttpClient(withInterceptors([ErrorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([{ path: 'reservations/:id', component: DetailsReservationComponent }]),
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
    await harness.navigateByUrl('/reservations/42', DetailsReservationComponent);
    harness.detectChanges();
    host = harness.routeNativeElement as HTMLElement;
  }

  function answerReservation(status: number): void {
    const request = httpMock.expectOne(isReservation);
    if (status === 0) {
      request.error(new ProgressEvent('error'));
    } else if (status === 200) {
      request.flush(reservation, { status, statusText: 'OK' });
    } else {
      request.flush(null, { status, statusText: 'Status' });
    }
    harness.detectChanges();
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
    expect(host.textContent).not.toContain('Détails de la Réservation');
    expect(visibleActions()).toEqual([]);
  }

  describe('when the reservation is not found or forbidden', () => {
    // La page reste sur la même URL : pas de redirection
    it.each([403, 404])('shows the not-found page in place on a %i', async (status: number) => {
      await open();
      const navigate = vi.spyOn(router, 'navigate');
      const navigateByUrl = vi.spyOn(router, 'navigateByUrl');

      answerReservation(status);

      expect(byId('not-found')).not.toBeNull();
      expect(router.url).toBe('/reservations/42');
      expect(navigate).not.toHaveBeenCalled();
      expect(navigateByUrl).not.toHaveBeenCalled();
    });

    // Le statut est déclaré géré : l'intercepteur ne toaste pas
    it.each([403, 404])('shows no toast on a %i', async (status: number) => {
      await open();

      answerReservation(status);

      expect(show).not.toHaveBeenCalled();
    });

    it.each([403, 404])('hides the content and the actions on a %i', async (status: number) => {
      await open();

      answerReservation(status);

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

        answerReservation(status);

        expect(show).toHaveBeenCalledTimes(1);
        expect(show).toHaveBeenCalledWith(message);
      },
    );

    it.each(cases)(
      'shows no inline message and no not-found on a %i',
      async (status: number, message: string) => {
        await open();

        answerReservation(status);

        expect(byId('not-found')).toBeNull();
        expect(host.querySelector('[role="alert"]')).toBeNull();
        expect(host.textContent).not.toContain(message);
        expect(host.textContent).not.toContain('Page introuvable');
      },
    );

    it.each(cases)('hides the content and the actions on a %i', async (status: number) => {
      await open();

      answerReservation(status);

      expectNoContentNorActions();
    });
  });

  describe('when the reservation loads', () => {
    it('shows the reservation and its actions without not-found nor toast', async () => {
      await open();

      answerReservation(200);

      expect(host.textContent).toContain('Détails de la Réservation');
      expect(host.textContent).toContain('Jeanne Martin');
      expect(host.textContent).toContain('En cours');
      expect(visibleActions()).toEqual(['Clôturer la réservation']);
      expect(byId('not-found')).toBeNull();
      expect(show).not.toHaveBeenCalled();
    });
  });

  describe('console', () => {
    it.each([403, 404, 500, 0])(
      'logs nothing when the loading fails with %i',
      async (status: number) => {
        await open();

        answerReservation(status);

        expect(consoleError).not.toHaveBeenCalled();
      },
    );
  });
});
