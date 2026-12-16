import { HttpRequest, provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { environment } from '../../../../../environments/environment';
import { ErrorInterceptor } from '../../../../core/interceptors/error.interceptor';
import { ToastService } from '../../../../core/services/toast.service';
import { VehicleResponse } from '../../../../core/services/vehicles.service';
import { VehicleSelectComponent } from './vehicle-select.component';

describe('VehicleSelectComponent with the real ErrorInterceptor', () => {
  const vehiclesUrl = `${environment.apiUrl}/vehicles`;
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const DEBOUNCE_MS = 300;
  const SEARCH_ERROR = 'Recherche impossible. Réessayez.';
  const FORBIDDEN_TOAST = "Vous n'avez pas accès à la recherche de véhicules.";
  const clio = {
    id: 'vehicle-1',
    brand: 'Renault',
    model: 'Clio',
    plateNumber: 'AB-123-CD',
  } as VehicleResponse;
  const peugeot = {
    id: 'vehicle-2',
    brand: 'Peugeot',
    model: '208',
    plateNumber: 'EF-456-GH',
  } as VehicleResponse;
  let fixture: ComponentFixture<VehicleSelectComponent>;
  let httpMock: HttpTestingController;
  let show: ReturnType<typeof vi.spyOn>;
  let consoleError: ReturnType<typeof vi.spyOn>;
  let consoleLog: ReturnType<typeof vi.spyOn>;

  const isSearch = (query: string) => (r: HttpRequest<unknown>) =>
    r.method === 'GET' && r.url === vehiclesUrl && r.params.get('search') === query;

  beforeEach(async () => {
    // Timers simulés : le debounce de la recherche et les relances du header
    vi.useFakeTimers();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {});
    await TestBed.configureTestingModule({
      imports: [VehicleSelectComponent],
      providers: [
        provideHttpClient(withInterceptors([ErrorInterceptor])),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    show = vi.spyOn(TestBed.inject(ToastService), 'show');
    fixture = TestBed.createComponent(VehicleSelectComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock
      .match((r: HttpRequest<unknown>) => r.url === notificationsUrl)
      .forEach((r: TestRequest) => r.flush([]));
    httpMock.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  async function search(query: string) {
    const input = host().querySelector<HTMLInputElement>('input')!;
    input.value = query;
    input.dispatchEvent(new Event('input'));
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    fixture.detectChanges();
  }

  // Referme la requête de recherche avec un succès avant toute assertion
  function succeed(query: string, content: VehicleResponse[]) {
    const requests = httpMock.match(isSearch(query));
    requests.forEach((r: TestRequest) => r.flush({ content }));
    fixture.detectChanges();
    expect(requests).toHaveLength(1);
  }

  // Referme la requête de recherche avec une erreur avant toute assertion
  function fail(query: string, status: number) {
    const requests = httpMock.match(isSearch(query));
    requests.forEach((r: TestRequest) => {
      if (status === 0) r.error(new ProgressEvent('error'));
      else r.flush('SQL boom', { status, statusText: 'Status' });
    });
    fixture.detectChanges();
    expect(requests).toHaveLength(1);
  }

  // Vide l'éventuelle erreur non gérée : elle est vérifiée dans son propre test
  function drainUnhandledErrors() {
    try {
      vi.advanceTimersByTime(0);
    } catch {
      // ignoré ici
    }
  }

  function errorText(): HTMLElement | null {
    return host().querySelector<HTMLElement>('[data-testid="search-error"]');
  }

  function resultLabels(): string[] {
    return Array.from(host().querySelectorAll('li')).map(
      (li: Element) => li.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    );
  }

  it.each([0, 500])(
    'shows the inline search error and no stuck loading text or result on a %i',
    async (status: number) => {
      await search('cl');

      fail('cl', status);

      expect(errorText()).not.toBeNull();
      expect(errorText()!.textContent?.trim()).toBe(SEARCH_ERROR);
      expect(host().textContent).not.toContain('Recherche...');
      expect(resultLabels()).toEqual([]);
      drainUnhandledErrors();
    },
  );

  it.each([0, 500])(
    'sends a new request and shows its results after a search failed with a %i',
    async (status: number) => {
      await search('cl');
      fail('cl', status);
      drainUnhandledErrors();

      await search('pe');
      succeed('pe', [peugeot]);

      expect(resultLabels()).toEqual(['P2 Peugeot 208 (EF-456-GH)']);
      expect(errorText()).toBeNull();
      expect(host().textContent).not.toContain('Recherche...');
    },
  );

  it.each([0, 500])(
    'sends a new request when the same query is typed again after a failure with a %i',
    async (status: number) => {
      await search('cl');
      fail('cl', status);
      drainUnhandledErrors();

      await search('cl');
      succeed('cl', [clio]);

      expect(resultLabels()).toEqual(['RC Renault Clio (AB-123-CD)']);
      expect(errorText()).toBeNull();
      expect(host().textContent).not.toContain('Recherche...');
    },
  );

  it('clears the previous results when a following search fails', async () => {
    await search('cl');
    succeed('cl', [clio]);
    expect(resultLabels()).toHaveLength(1);

    await search('pe');
    fail('pe', 500);

    expect(resultLabels()).toEqual([]);
    expect(errorText()).not.toBeNull();
    drainUnhandledErrors();
  });

  it('sends the range as from and to when searching', async () => {
    const range = { from: '2030-01-10T08:30:00.000Z', to: '2030-01-12T16:00:00.000Z' };
    fixture.componentRef.setInput('range', range);

    await search('cl');

    const request = httpMock.expectOne(isSearch('cl'));
    expect(request.request.params.get('from')).toBe(range.from);
    expect(request.request.params.get('to')).toBe(range.to);
    expect(request.request.params.get('status')).toBe('AVAILABLE');
    expect(request.request.params.get('size')).toBe('10');
    request.flush({ content: [clio] });
  });

  it('sends neither from nor to without a complete range', async () => {
    await search('cl');

    const request = httpMock.expectOne(isSearch('cl'));
    expect(request.request.params.has('from')).toBe(false);
    expect(request.request.params.has('to')).toBe(false);
    expect(request.request.params.get('status')).toBe('AVAILABLE');
    request.flush({ content: [clio] });
  });

  it('shows the results without any error text when the search succeeds', async () => {
    await search('cl');

    succeed('cl', [clio, peugeot]);

    expect(resultLabels()).toEqual(['RC Renault Clio (AB-123-CD)', 'P2 Peugeot 208 (EF-456-GH)']);
    expect(errorText()).toBeNull();
    expect(host().textContent).not.toContain('Recherche...');
    expect(show).not.toHaveBeenCalled();
  });

  it.each<[number, string]>([
    [0, 'Serveur injoignable'],
    [500, 'Erreur serveur interne'],
  ])('shows only the global interceptor toast on a %i', async (status: number, text: string) => {
    await search('cl');

    fail('cl', status);

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith(text);
    drainUnhandledErrors();
  });

  // Le 403 ne révèle pas sa cause : texte d'action général, jamais le texte commun des refus
  it('shows one action toast and the inline error on a 403, never the generic denied text', async () => {
    await search('cl');

    fail('cl', 403);

    expect(show).toHaveBeenCalledTimes(1);
    expect(show.mock.calls[0][0]).toBe(FORBIDDEN_TOAST);
    expect(show).not.toHaveBeenCalledWith(
      'Action impossible : élément introuvable ou accès refusé.',
    );
    expect(errorText()?.textContent?.trim()).toBe(SEARCH_ERROR);
    expect(host().textContent).not.toContain('SQL boom');
    drainUnhandledErrors();
  });

  it('shows no toast but the inline error on a 401', async () => {
    await search('cl');

    fail('cl', 401);

    expect(show).not.toHaveBeenCalled();
    expect(errorText()?.textContent?.trim()).toBe(SEARCH_ERROR);
    drainUnhandledErrors();
  });

  it.each([0, 401, 403, 500])(
    'leaves no unhandled RxJS error after a %i',
    async (status: number) => {
      await search('cl');

      fail('cl', status);

      expect(() => vi.advanceTimersByTime(0)).not.toThrow();
    },
  );

  it.each([0, 401, 403, 500])('writes nothing to the console on a %i', async (status: number) => {
    await search('cl');

    fail('cl', status);
    drainUnhandledErrors();

    expect(consoleError).not.toHaveBeenCalled();
    expect(consoleLog).not.toHaveBeenCalled();
  });
});
