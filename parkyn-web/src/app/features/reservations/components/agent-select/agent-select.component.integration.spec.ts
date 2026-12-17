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
import { UserResponse } from '../../../../core/services/users.service';
import { AgentSelectComponent } from './agent-select.component';

describe('AgentSelectComponent with the real ErrorInterceptor', () => {
  const usersUrl = `${environment.apiUrl}/users`;
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const DEBOUNCE_MS = 200;
  const SEARCH_ERROR = 'Recherche impossible. Réessayez.';
  const FORBIDDEN_TOAST = "Vous n'avez pas accès à la recherche d'agents.";
  const alice = { id: 'agent-1', firstname: 'Alice', lastname: 'Lemaire' } as UserResponse;
  const bruno = { id: 'agent-2', firstname: 'Bruno', lastname: 'Petit' } as UserResponse;
  let fixture: ComponentFixture<AgentSelectComponent>;
  let httpMock: HttpTestingController;
  let show: ReturnType<typeof vi.spyOn>;
  let consoleError: ReturnType<typeof vi.spyOn>;
  let consoleLog: ReturnType<typeof vi.spyOn>;

  const isSearch = (query: string) => (r: HttpRequest<unknown>) =>
    r.method === 'GET' &&
    r.url === usersUrl &&
    r.params.get('role') === 'AGENT' &&
    r.params.get('search') === query;

  beforeEach(async () => {
    // Timers simulés : le debounce de la recherche et les relances du header
    vi.useFakeTimers();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {});
    await TestBed.configureTestingModule({
      imports: [AgentSelectComponent],
      providers: [
        provideHttpClient(withInterceptors([ErrorInterceptor])),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    show = vi.spyOn(TestBed.inject(ToastService), 'show');
    fixture = TestBed.createComponent(AgentSelectComponent);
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
  function succeed(query: string, content: UserResponse[]) {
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
      await search('al');

      fail('al', status);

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
      await search('al');
      fail('al', status);
      drainUnhandledErrors();

      await search('br');
      succeed('br', [bruno]);

      expect(resultLabels()).toEqual(['BP Bruno Petit']);
      expect(errorText()).toBeNull();
      expect(host().textContent).not.toContain('Recherche...');
    },
  );

  it.each([0, 500])(
    'sends a new request when the same query is typed again after a failure with a %i',
    async (status: number) => {
      await search('al');
      fail('al', status);
      drainUnhandledErrors();

      await search('al');
      succeed('al', [alice]);

      expect(resultLabels()).toEqual(['AL Alice Lemaire']);
      expect(errorText()).toBeNull();
      expect(host().textContent).not.toContain('Recherche...');
    },
  );

  it('clears the previous results when a following search fails', async () => {
    await search('al');
    succeed('al', [alice]);
    expect(resultLabels()).toHaveLength(1);

    await search('br');
    fail('br', 500);

    expect(resultLabels()).toEqual([]);
    expect(errorText()).not.toBeNull();
    drainUnhandledErrors();
  });

  it('shows the results without any error text when the search succeeds', async () => {
    await search('al');

    succeed('al', [alice, bruno]);

    expect(resultLabels()).toEqual(['AL Alice Lemaire', 'BP Bruno Petit']);
    expect(errorText()).toBeNull();
    expect(host().textContent).not.toContain('Recherche...');
    expect(show).not.toHaveBeenCalled();
  });

  it.each<[number, string]>([
    [0, 'Serveur injoignable'],
    [500, 'Erreur serveur interne'],
  ])('shows only the global interceptor toast on a %i', async (status: number, text: string) => {
    await search('al');

    fail('al', status);

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith(text);
    drainUnhandledErrors();
  });

  // Le 403 ne révèle pas sa cause : texte d'action général, jamais le texte commun des refus
  it('shows one action toast and the inline error on a 403, never the generic denied text', async () => {
    await search('al');

    fail('al', 403);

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
    await search('al');

    fail('al', 401);

    expect(show).not.toHaveBeenCalled();
    expect(errorText()?.textContent?.trim()).toBe(SEARCH_ERROR);
    drainUnhandledErrors();
  });

  it.each([0, 401, 403, 500])(
    'leaves no unhandled RxJS error after a %i',
    async (status: number) => {
      await search('al');

      fail('al', status);

      expect(() => vi.advanceTimersByTime(0)).not.toThrow();
    },
  );

  it.each([0, 401, 403, 500])('writes nothing to the console on a %i', async (status: number) => {
    await search('al');

    fail('al', status);
    drainUnhandledErrors();

    expect(consoleError).not.toHaveBeenCalled();
    expect(consoleLog).not.toHaveBeenCalled();
  });
});
