import { HttpRequest } from '@angular/common/http';
import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { provideTestApp } from '../../../testing/test-providers';
import { AuthService, Role } from '../../core/services/auth.service';
import { ProfileComponent } from './profile.component';

describe('ProfileComponent', () => {
  let fixture: ComponentFixture<ProfileComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProfileComponent],
      providers: [provideTestApp()],
    }).compileComponents();

    fixture = TestBed.createComponent(ProfileComponent);
  });

  // Test de fumée : l'injection de dépendances et le gabarit se résolvent sans erreur
  it('renders without error', () => {
    expect(() => fixture.detectChanges()).not.toThrow();
    expect(fixture.nativeElement.childElementCount).toBeGreaterThan(0);
  });
});

describe('ProfileComponent role badge and permission cards', () => {
  const authUrl = `${environment.apiUrl}/auth`;
  const notificationsUrl = `${environment.apiUrl}/notifications`;

  // Carte du profil et permission du catalogue qui l'autorise
  const CARDS: [string, string][] = [
    ['Gestion des véhicules', 'vehicle:update'],
    ['Gestion des réservations', 'reservation:create:all'],
    ['Gestion des utilisateurs', 'user:create'],
    ['Gestion des conducteurs', 'user:update'],
    ['Réactiver les utilisateurs', 'user:status:update'],
    ['Administration', 'roles:manage'],
  ];
  const ALL_PERMISSIONS = CARDS.map(([, permission]) => permission);
  // Permissions du rôle AGENT dans le catalogue : aucune gestion des rôles
  const AGENT_CATALOG = [
    'reservation:read:all',
    'reservation:create:all',
    'reservation:update:all',
    'reservation:cancel:all',
    'reservation:return:all',
    'vehicle:read',
    'vehicle:update',
    'vehicle:status:update',
    'user:read:all',
    'user:create',
    'user:update',
    'user:status:update',
    'notification:read:own',
    'dashboard:read:all',
  ];

  let fixture: ComponentFixture<ProfileComponent>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    await TestBed.configureTestingModule({
      imports: [ProfileComponent],
      providers: [provideTestApp()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock
      .match((r: HttpRequest<unknown>) => r.url === notificationsUrl)
      .forEach((r) => r.flush([]));
    httpMock.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // Profil chargé par le vrai AuthService (réponse de GET /auth/me), puis écran affiché
  function start(role: Role, permissions: string[], tenant: { tenant_name?: string | null } = {}) {
    TestBed.inject(AuthService).currentUserDetails().subscribe();
    httpMock.expectOne(`${authUrl}/me`).flush({
      id: 'u1',
      firstname: 'Jean',
      lastname: 'Dupont',
      email: 'jean@parkyn.app',
      role,
      permissions,
      ...tenant,
    });
    fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();
  }

  // Cartes autorisées, lues dans la liste que le gabarit affiche
  function allowedByCard(): Record<string, boolean> {
    return Object.fromEntries(
      fixture.componentInstance.permissions.map((card) => [card.label, card.allowed]),
    );
  }

  const noneAllowed = Object.fromEntries(CARDS.map(([label]) => [label, false]));

  // Le badge affiche le rôle du profil, quelles que soient les permissions
  it.each<Role>(['ADMIN', 'AGENT', 'DRIVER'])(
    'shows the %s role of the profile in the badge',
    (role) => {
      start(role, ALL_PERMISSIONS);

      const spans = (fixture.nativeElement as HTMLElement).querySelectorAll('span');
      const badge = Array.from(spans).find((span) => span.textContent?.trim() === role);

      expect(badge, `badge « ${role} » introuvable`).toBeDefined();
    },
  );

  // Une carte n'est autorisée que par sa propre permission, jamais par le rôle
  it.each(CARDS)('allows only the card "%s" for a driver holding only %s', (label, permission) => {
    start('DRIVER', [permission]);

    expect(allowedByCard()).toEqual({ ...noneAllowed, [label]: true });
  });

  it('allows no card for an administrator without any permission', () => {
    start('ADMIN', []);

    expect(allowedByCard()).toEqual(noneAllowed);
  });

  // Changement de comportement : l'AGENT du catalogue gère aussi les utilisateurs
  it('allows five cards and not the administration for an agent with the catalog permissions', () => {
    const fiveCards = Object.fromEntries(
      CARDS.filter(([label]) => label !== 'Administration').map(([label]) => [label, true]),
    );
    start('AGENT', AGENT_CATALOG);

    expect(allowedByCard()).toEqual({ ...noneAllowed, ...fiveCards });
  });

  // Élément sans enfant dont le texte, espaces retirés, vaut exactement la valeur cherchée
  function leafWithText(text: string): HTMLElement | undefined {
    const all = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('*');
    return Array.from(all).find(
      (el) => el.children.length === 0 && el.textContent?.trim() === text,
    );
  }

  it('shows the tenant name under the email with an Organisation label', () => {
    start('ADMIN', ALL_PERMISSIONS, { tenant_name: 'Acme Fleet' });

    expect(leafWithText('Organisation'), 'libellé « Organisation » introuvable').toBeDefined();
    expect(leafWithText('Acme Fleet'), 'nom « Acme Fleet » introuvable').toBeDefined();
  });

  // Nom absent, null, vide ou fait d'espaces : aucune ligne d'organisation
  it.each<[string, { tenant_name?: string | null }]>([
    ['absent', {}],
    ['null', { tenant_name: null }],
    ['empty', { tenant_name: '' }],
    ['blank', { tenant_name: '   ' }],
  ])('shows no organisation line when the tenant name is %s', (_label, tenant) => {
    start('ADMIN', ALL_PERMISSIONS, tenant);

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).not.toContain('Organisation');
    expect(text).not.toContain('null');
    expect(text).not.toContain('undefined');
  });

  it('renders an HTML-looking tenant name as plain text', () => {
    const name = '<img src=x onerror=alert(1)>';
    start('ADMIN', ALL_PERMISSIONS, { tenant_name: name });

    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain(name);
    // Le logo du header est une image légitime : on cherche seulement celle que le nom pourrait injecter
    expect(root.querySelector('img[onerror]')).toBeNull();
  });

  it('shows the tenant name regardless of role and permissions', () => {
    start('DRIVER', [], { tenant_name: 'Acme Fleet' });

    expect(leafWithText('Acme Fleet'), 'nom « Acme Fleet » introuvable').toBeDefined();
  });

  it('truncates a long tenant name and exposes it in the title attribute', () => {
    const name = 'Société Anonyme de Gestion de Flottes de Véhicules Utilitaires du Grand Est';
    start('ADMIN', ALL_PERMISSIONS, { tenant_name: name });

    const element = leafWithText(name);
    expect(element, 'nom du tenant introuvable').toBeDefined();
    expect(element?.getAttribute('title')).toBe(name);
    expect(element?.classList.contains('truncate')).toBe(true);
  });
});
