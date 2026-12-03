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
import { DetailsUserComponent } from './details-user.component';

describe('DetailsUserComponent with the real ErrorInterceptor', () => {
  const usersUrl = `${environment.apiUrl}/users`;
  const userUrl = `${usersUrl}/42`;
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const emptyPage = { content: [], page: { number: 0, size: 10, totalElements: 0, totalPages: 0 } };
  const user = {
    id: '42',
    firstname: 'Jeanne',
    lastname: 'Martin',
    email: 'jeanne.martin@example.com',
    role: 'DRIVER',
    active: true,
    createdAt: '2022-01-01T00:00:00Z',
  };
  const ACTION_LABELS = ['Modifier', 'Supprimer'];
  let httpMock: HttpTestingController;
  let show: ReturnType<typeof vi.spyOn>;
  let consoleError: ReturnType<typeof vi.spyOn>;
  let router: Router;
  let harness: RouterTestingHarness;
  let host: HTMLElement;

  const isUser = (r: HttpRequest<unknown>) => r.method === 'GET' && r.url === userUrl;
  const isUsersList = (r: HttpRequest<unknown>) => r.method === 'GET' && r.url === usersUrl;

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    await TestBed.configureTestingModule({
      imports: [DetailsUserComponent],
      providers: [
        provideHttpClient(withInterceptors([ErrorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([{ path: 'users/:id', component: DetailsUserComponent }]),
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
    await harness.navigateByUrl('/users/42', DetailsUserComponent);
    harness.detectChanges();
    host = harness.routeNativeElement as HTMLElement;
  }

  // Répond sans effet à la liste des utilisateurs, si elle est demandée
  function closeSideRequests(): void {
    httpMock.match(isUsersList).forEach((r: TestRequest) => r.flush(emptyPage));
    harness.detectChanges();
  }

  function answerUser(status: number): void {
    const request = httpMock.expectOne(isUser);
    if (status === 0) {
      request.error(new ProgressEvent('error'));
    } else if (status === 200) {
      request.flush(user, { status, statusText: 'OK' });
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
    expect(host.textContent).not.toContain("Informations de l'utilisateur");
    expect(host.textContent).not.toContain('jeanne.martin@example.com');
    expect(visibleActions()).toEqual([]);
  }

  describe('when the user is not found or forbidden', () => {
    // La page reste sur la même URL : pas de redirection
    it.each([403, 404])('shows the not-found page in place on a %i', async (status: number) => {
      await open();
      const navigate = vi.spyOn(router, 'navigate');
      const navigateByUrl = vi.spyOn(router, 'navigateByUrl');

      answerUser(status);

      expect(byId('not-found')).not.toBeNull();
      expect(router.url).toBe('/users/42');
      expect(navigate).not.toHaveBeenCalled();
      expect(navigateByUrl).not.toHaveBeenCalled();
    });

    // Le statut est déclaré géré : l'intercepteur ne toaste pas
    it.each([403, 404])('shows no toast on a %i', async (status: number) => {
      await open();

      answerUser(status);

      expect(show).not.toHaveBeenCalled();
    });

    it.each([403, 404])('hides the content and the actions on a %i', async (status: number) => {
      await open();

      answerUser(status);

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

        answerUser(status);

        expect(show).toHaveBeenCalledTimes(1);
        expect(show).toHaveBeenCalledWith(message);
      },
    );

    it.each(cases)(
      'shows no inline message and no not-found on a %i',
      async (status: number, message: string) => {
        await open();

        answerUser(status);

        expect(byId('not-found')).toBeNull();
        expect(host.querySelector('[role="alert"]')).toBeNull();
        expect(host.textContent).not.toContain(message);
        expect(host.textContent).not.toContain('Page introuvable');
      },
    );

    it.each(cases)('hides the content and the actions on a %i', async (status: number) => {
      await open();

      answerUser(status);

      expectNoContentNorActions();
    });
  });

  describe('when the user fails to load', () => {
    const cases: [number, string[]][] = [
      [403, []],
      [404, []],
      [500, ['Erreur serveur interne']],
    ];

    // Une requête parallèle pourrait afficher un second message différent
    it.each(cases)(
      'never sends another request and toasts only the user status on a %i',
      async (status: number, toasts: string[]) => {
        await open();

        httpMock.expectOne(isUser).flush(null, { status, statusText: 'Status' });
        harness.detectChanges();
        const otherRequests = httpMock.match(() => true);

        expect(
          otherRequests.filter((r: TestRequest) => !r.request.url.startsWith(notificationsUrl)),
        ).toHaveLength(0);
        expect(show.mock.calls.map((call: unknown[]) => call[0])).toEqual(toasts);
        otherRequests.forEach((r: TestRequest) => r.flush([]));
      },
    );
  });

  describe('when the user loads', () => {
    it('shows the user and its actions without not-found nor toast', async () => {
      await open();

      answerUser(200);

      expect(host.textContent).toContain('Jeanne Martin');
      expect(host.textContent).toContain('jeanne.martin@example.com');
      expect(visibleActions()).toEqual(['Modifier', 'Supprimer']);
      expect(byId('not-found')).toBeNull();
      expect(show).not.toHaveBeenCalled();
    });

    // La page de détail n'affiche pas de liste d'utilisateurs : aucun appel ne doit la demander
    it('does not request the users list', async () => {
      await open();

      const listsAtOpening = httpMock.match(isUsersList);
      httpMock.expectOne(isUser).flush(user, { status: 200, statusText: 'OK' });
      harness.detectChanges();
      const listsAfterLoad = httpMock.match(isUsersList);

      expect(listsAtOpening).toHaveLength(0);
      expect(listsAfterLoad).toHaveLength(0);
    });
  });

  describe('console', () => {
    it.each([403, 404, 500, 0])(
      'logs nothing when the loading fails with %i',
      async (status: number) => {
        await open();

        answerUser(status);

        expect(consoleError).not.toHaveBeenCalled();
      },
    );
  });
});
