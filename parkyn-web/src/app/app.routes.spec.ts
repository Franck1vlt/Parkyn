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
import { authRoutes } from './auth/auth.routes';
import { AuthGuard } from './core/guards/auth.guard';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { HomeDriverComponent } from './features/home/home-driver.component';
import { ProfileComponent } from './features/profile/profile.component';
import { SessionsComponent } from './features/sessions/sessions.component';
import { DetailsReservationComponent } from './features/reservations/components/details-reservation/details-reservation.component';
import { NewReservationComponent } from './features/reservations/components/new-reservation/new-reservation.component';
import { ReservationsComponent } from './features/reservations/components/reservations/reservations.component';
import { DetailsUserComponent } from './features/users/components/details-user/details-user.component';
import { NewUserComponent } from './features/users/components/new-user/new-user.component';
import { UsersComponent } from './features/users/components/users/users.component';
import { DetailsVehicleComponent } from './features/vehicles/components/details-vehicle/details-vehicle.component';
import { NewVehicleComponent } from './features/vehicles/components/new-vehicle/new-vehicle.component';
import { VehiclesComponent } from './features/vehicles/components/vehicles/vehicles.component';
import { AuthService, CurrentUser, LoginResponse, Role } from './core/services/auth.service';
import { ToastService } from './core/services/toast.service';

// Catalogue des permissions posées en base par les migrations de l'API
const ALL_PERMISSIONS = [
  'reservation:read:own',
  'reservation:read:all',
  'reservation:create:own',
  'reservation:create:all',
  'reservation:update:own',
  'reservation:update:all',
  'reservation:cancel:own',
  'reservation:cancel:all',
  'reservation:return:all',
  'reservation:handover:all',
  'vehicle:read',
  'vehicle:create',
  'vehicle:update',
  'vehicle:delete',
  'vehicle:status:update',
  'user:read:own',
  'user:read:all',
  'user:create',
  'user:update',
  'user:status:update',
  'user:roles:assign',
  'roles:manage',
  'notification:read:own',
  'dashboard:read:all',
];

interface ProtectedRoute {
  url: string;
  component: Type<unknown>;
  // Une seule de ces permissions suffit pour ouvrir la route
  permissions: string[];
}

const PROTECTED_ROUTES: ProtectedRoute[] = [
  { url: '/users', component: UsersComponent, permissions: ['user:read:all'] },
  { url: '/users/1', component: DetailsUserComponent, permissions: ['user:read:all'] },
  { url: '/users/new', component: NewUserComponent, permissions: ['user:create'] },
  { url: '/vehicles', component: VehiclesComponent, permissions: ['vehicle:read'] },
  { url: '/vehicles/1', component: DetailsVehicleComponent, permissions: ['vehicle:read'] },
  { url: '/vehicles/new', component: NewVehicleComponent, permissions: ['vehicle:create'] },
  {
    url: '/reservations',
    component: ReservationsComponent,
    permissions: ['reservation:read:all', 'reservation:read:own'],
  },
  {
    url: '/reservations/1',
    component: DetailsReservationComponent,
    permissions: ['reservation:read:all', 'reservation:read:own'],
  },
  {
    url: '/reservations/new',
    component: NewReservationComponent,
    permissions: ['reservation:create:all', 'reservation:create:own'],
  },
];

// Lignes des tableaux de cas : [url, permissions qui l'ouvrent] et [url]
const ROUTE_REQUIREMENTS = PROTECTED_ROUTES.map((route): [string, string[]] => [
  route.url,
  route.permissions,
]);
const ROUTE_URLS = PROTECTED_ROUTES.map((route): [string] => [route.url]);

// Toutes les permissions du catalogue sauf celles qui ouvrent la route
const allExcept = (excluded: string[]): string[] =>
  ALL_PERMISSIONS.filter((permission) => !excluded.includes(permission));

describe('app routes', () => {
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const authUrl = `${environment.apiUrl}/auth`;
  const dataUrls = ['users', 'vehicles', 'reservations'].map(
    (resource) => `${environment.apiUrl}/${resource}`,
  );
  let httpMock: HttpTestingController;
  let router: Router;
  let harness: RouterTestingHarness;
  let host: HTMLElement | null;
  let activated: unknown;
  let consoleLog: ReturnType<typeof vi.spyOn>;
  // URL des appels refermés par closeRequests : sert à prouver qu'un écran n'a rien demandé
  let requestedUrls: string[];

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    requestedUrls = [];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {});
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

  // Ouvre la session par un vrai login, sans charger le profil
  function signInWithoutProfile(): void {
    const loginResponse: LoginResponse = {
      access_token: 'access-1',
      expired_at: '2026-11-06T10:15:00Z',
      refresh_expired_at: '2026-11-13T10:00:00Z',
      token_type: 'Bearer',
    };
    TestBed.inject(AuthService).login('jean@parkyn.app', 'secret').subscribe();
    httpMock.expectOne(`${authUrl}/login`).flush(loginResponse);
  }

  // Session complète : le profil et ses permissions viennent d'une vraie réponse de /auth/me
  function signInWith(permissions: string[], role: Role): void {
    signInWithoutProfile();
    const me: CurrentUser = {
      id: 'u1',
      firstname: 'Jean',
      lastname: 'Dupont',
      email: 'jean@parkyn.app',
      role,
      permissions,
    };
    TestBed.inject(AuthService).currentUserDetails().subscribe();
    httpMock.expectOne(`${authUrl}/me`).flush(me);
  }

  // Referme les appels des écrans réels : les notifications reçoivent une liste vide, le reste une erreur
  function closeRequests(): void {
    let pending = httpMock.match(() => true);
    // Une réponse peut déclencher d'autres appels : on referme jusqu'à ce qu'il n'en reste plus
    while (pending.length > 0) {
      pending.forEach((request: TestRequest) => {
        requestedUrls.push(request.request.url);
        if (request.request.url === notificationsUrl) {
          request.flush([]);
        } else {
          request.flush(null, { status: 500, statusText: 'Server Error' });
        }
      });
      pending = httpMock.match(() => true);
    }
  }

  async function visit(url: string): Promise<void> {
    harness = await RouterTestingHarness.create();
    await navigateTo(url);
  }

  // Navigation suivante dans le même routeur
  async function navigateTo(url: string): Promise<void> {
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
    beforeEach(() => signInWith(ALL_PERMISSIONS, 'ADMIN'));

    it.each(['/this-page-does-not-exist', '/reservations/abc/xyz', '/vehicles/1/edit/extra'])(
      'shows the not-found page and keeps the URL on %s',
      async (url: string) => {
        await visit(url);

        expect(notFoundBlock()).not.toBeNull();
        expect(notFoundBlock()!.querySelector('h1')?.textContent?.trim()).toBe('Page introuvable');
        expect(router.url).toBe(url);
      },
    );

    it('links back to the home page on an unknown route', async () => {
      await visit('/this-page-does-not-exist');

      const link = notFoundBlock()?.querySelector<HTMLAnchorElement>(
        'a[data-testid="not-found-back"]',
      );
      expect(link).toBeTruthy();
      expect(link!.getAttribute('href')).toBe('/');
      expect(link!.textContent?.trim()).toBe("Retour à l'accueil");
    });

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

  describe('with the permissions of the profile', () => {
    // Chaque permission ouvre sa route, quel que soit le rôle : ici un rôle sans rapport
    it.each(
      PROTECTED_ROUTES.flatMap((route: ProtectedRoute) =>
        route.permissions.map((permission: string): [string, string, Type<unknown>] => [
          route.url,
          permission,
          route.component,
        ]),
      ),
    )(
      'opens %s with the single permission %s',
      async (url: string, permission: string, page: Type<unknown>) => {
        signInWith([permission], 'DRIVER');

        await visit(url);

        expect(activated).toBeInstanceOf(page);
        expect(notFoundBlock()).toBeNull();
        expect(router.url).toBe(url);
      },
    );

    // Sans la permission requise, la route ne matche pas : page 404, URL inchangée
    it.each(ROUTE_REQUIREMENTS)(
      'shows the not-found page on %s when the profile lacks its permission',
      async (url: string, required: string[]) => {
        signInWith(allExcept(required), 'ADMIN');

        await visit(url);

        expect(notFoundBlock()).not.toBeNull();
        expect(notFoundBlock()!.querySelector('h1')?.textContent?.trim()).toBe('Page introuvable');
        expect(router.url).toBe(url);
      },
    );

    // Un profil sans aucune permission est refusé sur toutes les routes protégées
    it.each(ROUTE_URLS)(
      'shows the not-found page on %s when the profile has no permission at all',
      async (url: string) => {
        signInWith([], 'ADMIN');

        await visit(url);

        expect(notFoundBlock()).not.toBeNull();
        expect(router.url).toBe(url);
      },
    );

    // Des permissions voisines (portée, ressource ou action différente) n'ouvrent pas la route
    it.each<[string, string[]]>([
      ['/users', ['user:read:own']],
      ['/users', ['vehicle:read']],
      ['/vehicles', ['vehicle:update']],
    ])(
      'keeps %s closed for the neighbouring permissions %j',
      async (url: string, owned: string[]) => {
        signInWith(owned, 'ADMIN');

        await visit(url);

        expect(notFoundBlock()).not.toBeNull();
        expect(router.url).toBe(url);
      },
    );

    // La page 404 ne dit pas pourquoi : ni nom de permission, ni code 403, ni « interdit »
    it.each(['/users', '/vehicles/new', '/reservations'])(
      'does not reveal why access to %s was refused',
      async (url: string) => {
        signInWith([], 'ADMIN');

        await visit(url);

        const text = (document.body.textContent ?? '').toLowerCase();
        expect(notFoundBlock()).not.toBeNull();
        ALL_PERMISSIONS.forEach((permission: string) => expect(text).not.toContain(permission));
        expect(text).not.toContain('403');
        expect(text).not.toContain('interdit');
      },
    );

    // Une route refusée n'affiche pas l'écran : il n'envoie aucune requête de données
    it.each(ROUTE_REQUIREMENTS)(
      'sends no data request when %s is refused',
      async (url: string, required: string[]) => {
        signInWith(allExcept(required), 'ADMIN');

        await visit(url);

        expect(notFoundBlock()).not.toBeNull();
        const dataRequests = requestedUrls.filter((requested: string) =>
          dataUrls.some((dataUrl: string) => requested.startsWith(dataUrl)),
        );
        expect(dataRequests).toEqual([]);
      },
    );

    // Session ouverte mais profil pas encore chargé : aucune permission connue, donc refus
    it.each(['/users', '/vehicles', '/reservations'])(
      'shows the not-found page on %s when the session has no loaded profile',
      async (url: string) => {
        signInWithoutProfile();

        await visit(url);

        expect(notFoundBlock()).not.toBeNull();
        expect(router.url).toBe(url);
      },
    );

    // Refresh refusé : la session et les permissions sont effacées, la route suivante mène à la connexion
    it('sends the visitor to the login page once the refresh is refused', async () => {
      signInWith(['user:read:all', 'vehicle:read'], 'DRIVER');
      await visit('/users');
      expect(activated).toBeInstanceOf(UsersComponent);

      TestBed.inject(AuthService)
        .refresh()
        .subscribe({ error: () => {} });
      httpMock
        .expectOne(`${authUrl}/refresh`)
        .flush(null, { status: 401, statusText: 'Unauthorized' });
      await navigateTo('/vehicles');

      expect(router.url).toBe('/login');
      expect(activated).not.toBeInstanceOf(VehiclesComponent);
      expect(notFoundBlock()).toBeNull();
    });

    // Le contrôle d'accès n'écrit rien dans la console, que la route soit ouverte ou refusée
    it.each<[string, string[], Role, string]>([
      ['refused', [], 'ADMIN', '/users'],
      ['allowed', ['vehicle:read'], 'DRIVER', '/vehicles'],
    ])(
      'writes nothing to the console when a route is %s',
      async (outcome: string, permissions: string[], role: Role, url: string) => {
        signInWith(permissions, role);

        await visit(url);

        expect(consoleLog).not.toHaveBeenCalled();
        if (outcome === 'refused') {
          expect(notFoundBlock()).not.toBeNull();
        } else {
          expect(activated).toBeInstanceOf(VehiclesComponent);
        }
      },
    );

    // Le profil ne demande aucune permission : un connecté sans permission y accède
    it('opens the profile page for a signed-in user without any permission', async () => {
      signInWith([], 'DRIVER');

      await visit('/profile');

      expect(activated).toBeInstanceOf(ProfileComponent);
      expect(notFoundBlock()).toBeNull();
      expect(router.url).toBe('/profile');
    });

    // Les sessions sont celles de l'utilisateur lui-même : aucune permission requise
    it('opens the sessions page for a signed-in user without any permission', async () => {
      signInWith([], 'DRIVER');

      await visit('/profile/sessions');

      expect(activated).toBeInstanceOf(SessionsComponent);
      expect(notFoundBlock()).toBeNull();
      expect(router.url).toBe('/profile/sessions');
      expect(requestedUrls).toContain(`${authUrl}/sessions`);
    });
  });

  describe('home on /', () => {
    const dashboardUrl = `${environment.apiUrl}/dashboard`;

    // Sans droit sur le tableau de bord, la lecture des réservations ouvre l'accueil du conducteur
    it.each(['reservation:read:own', 'reservation:read:all'])(
      'opens the driver home on / with reservation read permission and no dashboard permission (%s)',
      async (permission: string) => {
        signInWith([permission], 'DRIVER');

        await visit('/');

        expect(activated).toBeInstanceOf(HomeDriverComponent);
        expect(activated).not.toBeInstanceOf(DashboardComponent);
        expect(notFoundBlock()).toBeNull();
        expect(router.url).toBe('/');
        expect(requestedUrls).not.toContain(dashboardUrl);
      },
    );

    // Le choix suit les permissions du profil : le rôle n'y change rien
    it.each<[string, string[], Role, Type<unknown>]>([
      [
        'read permission only with the ADMIN role',
        ['reservation:read:own'],
        'ADMIN',
        HomeDriverComponent,
      ],
      ['every permission with the DRIVER role', ALL_PERMISSIONS, 'DRIVER', DashboardComponent],
    ])(
      'chooses the home from permissions and not from the role: %s',
      async (_label: string, permissions: string[], role: Role, page: Type<unknown>) => {
        signInWith(permissions, role);

        await visit('/');

        expect(activated).toBeInstanceOf(page);
        expect(router.url).toBe('/');
      },
    );

    // Le droit sur le tableau de bord l'emporte sur la lecture des réservations
    it('keeps the dashboard on / when the profile has both dashboard and reservation permissions', async () => {
      signInWith(['dashboard:read:all', 'reservation:read:own'], 'DRIVER');

      await visit('/');

      expect(activated).toBeInstanceOf(DashboardComponent);
      expect(activated).not.toBeInstanceOf(HomeDriverComponent);
      expect(router.url).toBe('/');
    });

    it('keeps the dashboard on / for an agent profile', async () => {
      signInWith(
        [
          'dashboard:read:all',
          'user:read:all',
          'vehicle:read',
          'vehicle:update',
          'reservation:read:all',
          'reservation:create:all',
        ],
        'AGENT',
      );

      await visit('/');

      expect(activated).toBeInstanceOf(DashboardComponent);
      expect(activated).not.toBeInstanceOf(HomeDriverComponent);
      expect(router.url).toBe('/');
    });

    // Décision actée : sans aucune des deux permissions, rien ne change
    it('keeps the dashboard on / when the profile has no permission', async () => {
      signInWith([], 'DRIVER');

      await visit('/');

      expect(activated).toBeInstanceOf(DashboardComponent);
      expect(activated).not.toBeInstanceOf(HomeDriverComponent);
      expect(router.url).toBe('/');
    });
  });

  describe('route declarations', () => {
    const publicPaths = authRoutes.map((route) => route.path);
    const withoutPermission = ['profile', 'profile/sessions', '', '**'];

    // Seule l'authentification est exigée : AuthGuard, et aucune liste de permissions
    it('guards the sessions route with AuthGuard alone and declares no permission on it', () => {
      const route = routes.find((candidate) => candidate.path === 'profile/sessions');

      expect(route, 'route profile/sessions introuvable').toBeDefined();
      expect(route!.component).toBe(SessionsComponent);
      expect(route!.canActivate).toContain(AuthGuard);
      expect(route!.data?.['permissions']).toBeUndefined();
    });

    // Une route protégée sans liste de permissions serait ouverte à tous les connectés
    it('declares a non-empty permission list on every protected route', () => {
      const protectedRoutes = routes.filter(
        (route) =>
          !publicPaths.includes(route.path) && !withoutPermission.includes(route.path ?? ''),
      );
      // La liste attendue évite un test vide si une route est renommée
      expect(protectedRoutes.map((route) => `/${route.path}`).sort()).toEqual(
        [
          '/users',
          '/users/:id',
          '/users/new',
          '/vehicles',
          '/vehicles/:id',
          '/vehicles/new',
          '/reservations',
          '/reservations/:id',
          '/reservations/new',
        ].sort(),
      );

      const withoutList = protectedRoutes
        .filter((route) => {
          const permissions: unknown = route.data?.['permissions'];
          return (
            !Array.isArray(permissions) ||
            permissions.length === 0 ||
            !permissions.every((p) => typeof p === 'string' && p.length > 0)
          );
        })
        .map((route) => route.path);
      expect(withoutList).toEqual([]);
    });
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

    // Sans session, une route protégée mène à la connexion et non à la page 404
    it.each([
      '/',
      '/users',
      '/users/new',
      '/vehicles/1',
      '/reservations',
      '/profile',
      '/profile/sessions',
    ])('sends the visitor to the login page from the protected route %s', async (url: string) => {
      await visit(url);

      expect(router.url).toBe('/login');
      expect(notFoundBlock()).toBeNull();
      expect(document.body.textContent).not.toContain('Page introuvable');
    });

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
