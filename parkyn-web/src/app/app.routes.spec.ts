import { HttpRequest, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { environment } from '../environments/environment';
import { routes } from './app.routes';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { ProfileComponent } from './features/profile/profile.component';
import { ReservationsComponent } from './features/reservations/components/reservations/reservations.component';
import { UsersComponent } from './features/users/components/users/users.component';
import { VehiclesComponent } from './features/vehicles/components/vehicles/vehicles.component';
import { AuthService } from './core/services/auth.service';
import { ToastService } from './core/services/toast.service';

describe('app routes', () => {
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  let httpMock: HttpTestingController;
  let router: Router;
  let harness: RouterTestingHarness;
  let host: HTMLElement | null;
  let activated: unknown;

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter(routes)],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    // Les écrans réels préviennent par toast en cas d'erreur : ici seul le routage compte
    vi.spyOn(TestBed.inject(ToastService), 'show').mockImplementation(() => {});
  });

  afterEach(() => {
    httpMock
      .match((r: HttpRequest<unknown>) => r.url === notificationsUrl)
      .forEach((r: TestRequest) => r.flush([]));
    httpMock.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function signIn(): void {
    const auth = TestBed.inject(AuthService);
    vi.spyOn(auth, 'isAuthenticated').mockReturnValue(true);
    vi.spyOn(auth, 'hasRole').mockReturnValue(true);
    vi.spyOn(auth, 'getRole').mockReturnValue('ADMIN');
  }

  // Referme les appels des écrans réels : les notifications reçoivent une liste vide, le reste une erreur
  function closeRequests(): void {
    httpMock
      .match(() => true)
      .forEach((request: TestRequest) => {
        if (request.request.url === notificationsUrl) {
          request.flush([]);
        } else {
          request.flush(null, { status: 500, statusText: 'Server Error' });
        }
      });
  }

  async function visit(url: string): Promise<void> {
    harness = await RouterTestingHarness.create();
    activated = await harness.navigateByUrl(url);
    harness.detectChanges();
    // Timers simulés : on laisse passer redirections et tâches en attente sans attendre la stabilité
    await vi.advanceTimersByTimeAsync(0);
    closeRequests();
    harness.detectChanges();
    host = harness.routeNativeElement as HTMLElement | null;
  }

  function notFoundBlock(): HTMLElement | null {
    return document.querySelector<HTMLElement>('[data-testid="not-found"]');
  }

  describe('with a session', () => {
    beforeEach(() => signIn());

    it.each(['/this-page-does-not-exist', '/reservations/abc/xyz', '/vehicles/1/edit/extra'])(
      'shows the not-found page and keeps the URL on %s',
      async (url: string) => {
        await visit(url);

        expect(notFoundBlock()).not.toBeNull();
        expect(notFoundBlock()!.querySelector('h1')?.textContent?.trim()).toBe('Page introuvable');
        expect(router.url).toBe(url);
      },
    );

    // La page garde la mise en page habituelle : en-tête puis contenu
    it('wraps the not-found block with the header and a main area', async () => {
      await visit('/this-page-does-not-exist');

      expect(host).not.toBeNull();
      expect(host!.querySelector('app-header nav')).not.toBeNull();
      const main = host!.querySelector('main');
      expect(main).not.toBeNull();
      expect(main!.querySelector('[data-testid="not-found"]')).not.toBeNull();
      expect(host!.querySelectorAll('h1')).toHaveLength(1);
    });

    it('focuses the title of the not-found page', async () => {
      await visit('/this-page-does-not-exist');

      const title = notFoundBlock()?.querySelector('h1');
      expect(title).toBeTruthy();
      expect(document.activeElement).toBe(title);
    });

    // Les routes connues passent avant `**`
    it.each<[string, Type<unknown>]>([
      ['/', DashboardComponent],
      ['/vehicles', VehiclesComponent],
      ['/users', UsersComponent],
      ['/reservations', ReservationsComponent],
      ['/profile', ProfileComponent],
    ])(
      'serves the real page on %s and not the not-found page',
      async (url: string, page: Type<unknown>) => {
        await visit(url);

        expect(activated).toBeInstanceOf(page);
        expect(notFoundBlock()).toBeNull();
        expect(router.url).toBe(url);
      },
    );
  });

  describe('without a session', () => {
    it.each(['/this-page-does-not-exist', '/reservations/abc/xyz'])(
      'sends the visitor to the login page from %s',
      async (url: string) => {
        await visit(url);

        expect(router.url).toBe('/login');
        expect(notFoundBlock()).toBeNull();
        expect(document.body.textContent).not.toContain('Page introuvable');
      },
    );

    // Les pages publiques restent accessibles sans session, sans redirection ni page 404
    it.each(['/login', '/register', '/verify-email', '/resend-verification'])(
      'keeps the visitor on the public page %s',
      async (url: string) => {
        await visit(url);

        expect(router.url).toBe(url);
        expect(notFoundBlock()).toBeNull();
      },
    );
  });
});
