import { HttpRequest, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { ReservationsService } from './reservations.service';

describe('ReservationsService list parameters', () => {
  const reservationsUrl = `${environment.apiUrl}/reservations`;
  let service: ReservationsService;
  let httpMock: HttpTestingController;

  const isList = (r: HttpRequest<unknown>) => r.method === 'GET' && r.url === reservationsUrl;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ReservationsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  // Le tri demandé par l'écran d'accueil part tel quel vers l'API
  it('sends page, size and sort when a sort is given', () => {
    service.getReservations(0, 5, undefined, undefined, 'startDate,desc').subscribe();

    const request = httpMock.expectOne(isList);
    expect(request.request.params.get('page')).toBe('0');
    expect(request.request.params.get('size')).toBe('5');
    expect(request.request.params.get('sort')).toBe('startDate,desc');
    expect(request.request.params.has('status')).toBe(false);
    request.flush({ content: [], page: { number: 0, size: 5, totalElements: 0, totalPages: 0 } });
  });

  // Sans tri, la requête reste celle des autres écrans
  it('sends no sort parameter when none is given', () => {
    service.getReservations(2, 10).subscribe();

    const request = httpMock.expectOne(isList);
    expect(request.request.params.get('sort')).toBeNull();
    expect(request.request.params.keys().sort()).toEqual(['page', 'size']);
    request.flush({ content: [], page: { number: 2, size: 10, totalElements: 0, totalPages: 0 } });
  });
});
