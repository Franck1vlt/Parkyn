import { HttpRequest, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { ErrorInterceptor } from '../../core/interceptors/error.interceptor';
import { Page } from '../../core/models/page.model';
import { ReservationResponse } from '../../core/services/reservations.service';
import { ToastService } from '../../core/services/toast.service';
import { VehicleResponse } from '../../core/services/vehicles.service';
import { HomeDriverComponent } from './home-driver.component';

describe('HomeDriverComponent with the real ErrorInterceptor', () => {
  const reservationsUrl = `${environment.apiUrl}/reservations`;
  const vehiclesUrl = `${environment.apiUrl}/vehicles`;
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const FORBIDDEN_TEXT = "Vous n'avez pas accès à la liste des réservations.";
  const DENIED_TEXT = 'Action impossible : élément introuvable ou accès refusé.';
  let fixture: ComponentFixture<HomeDriverComponent>;
  let httpMock: HttpTestingController;
  let show: ReturnType<typeof vi.spyOn>;

  const isReservations = (r: HttpRequest<unknown>) =>
    r.method === 'GET' && r.url === reservationsUrl;
  const isVehicles = (r: HttpRequest<unknown>) => r.method === 'GET' && r.url === vehiclesUrl;

  const emptyVehicles: Page<VehicleResponse> = {
    content: [],
    page: { number: 0, size: 10, totalElements: 0, totalPages: 1 },
  };

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await TestBed.configureTestingModule({
      imports: [HomeDriverComponent],
      providers: [
        provideHttpClient(withInterceptors([ErrorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    show = vi.spyOn(TestBed.inject(ToastService), 'show');
    fixture = TestBed.createComponent(HomeDriverComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    try {
      // Les requêtes restées ouvertes sont refermées explicitement
      httpMock
        .match((r: HttpRequest<unknown>) => r.url === notificationsUrl)
        .forEach((r) => r.flush([]));
      httpMock.match(isVehicles).forEach((r) => r.flush(emptyVehicles));
      httpMock.match(isReservations).forEach((r) =>
        r.flush({
          content: [] as ReservationResponse[],
          page: { number: 0, size: 5, totalElements: 0, totalPages: 1 },
        }),
      );
      httpMock.verify();
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  // Un 403 : le texte de l'action remplace le toast générique. Un 500 : seul l'intercepteur toaste.
  it.each<[number, string]>([
    [403, FORBIDDEN_TEXT],
    [500, 'Erreur serveur interne'],
  ])('shows exactly one toast on %i with the real ErrorInterceptor', (status, expected) => {
    httpMock.expectOne(isReservations).flush({ message: 'boom' }, { status, statusText: 'Status' });
    httpMock.expectOne(isVehicles).flush(emptyVehicles);
    fixture.detectChanges();

    expect(show).toHaveBeenCalledTimes(1);
    expect(show.mock.calls[0][0]).toBe(expected);
    expect(show.mock.calls[0][0]).not.toBe(DENIED_TEXT);
  });
});
