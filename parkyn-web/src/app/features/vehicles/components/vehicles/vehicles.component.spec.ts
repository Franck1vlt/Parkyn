import { HttpRequest } from '@angular/common/http';
import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { environment } from '../../../../../environments/environment';
import { HANDLED_STATUSES } from '../../../../core/interceptors/error-handling';
import { Page } from '../../../../core/models/page.model';
import { AuthService, Role } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { VehicleResponse } from '../../../../core/services/vehicles.service';
import { provideTestApp } from '../../../../../testing/test-providers';
import { VehiclesComponent } from './vehicles.component';

describe('VehiclesComponent', () => {
  let fixture: ComponentFixture<VehiclesComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [VehiclesComponent],
      providers: [provideTestApp()],
    }).compileComponents();

    fixture = TestBed.createComponent(VehiclesComponent);
  });

  // Test de fumée : l'injection de dépendances et le gabarit se résolvent sans erreur
  it('renders without error', () => {
    expect(() => fixture.detectChanges()).not.toThrow();
    expect(fixture.nativeElement.childElementCount).toBeGreaterThan(0);
  });
});

describe('VehiclesComponent error display', () => {
  const vehiclesUrl = `${environment.apiUrl}/vehicles`;
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const LOAD_ERROR_TEXT = 'Impossible de charger la liste. Rechargez la page.';
  // Même texte pour 403 et 404 : un refus ne révèle pas sa cause
  const DELETE_DENIED_TEXT = 'Action impossible : élément introuvable ou accès refusé.';
  const LOAD_FORBIDDEN_TEXT = "Vous n'avez pas accès à la liste des véhicules.";
  const DELETE_CONFLICT_TEXT =
    'Ce véhicule a des réservations à venir ou en cours : annulez-les avant de le supprimer.';

  let fixture: ComponentFixture<VehiclesComponent>;
  let httpMock: HttpTestingController;
  let show: ReturnType<typeof vi.spyOn>;
  let consoleError: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    await TestBed.configureTestingModule({
      imports: [VehiclesComponent],
      providers: [provideTestApp()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    show = vi.spyOn(TestBed.inject(ToastService), 'show');
    fixture = TestBed.createComponent(VehiclesComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    // Le header demande ses notifications : on les referme avant la vérification
    httpMock.match((r) => r.url === notificationsUrl).forEach((r) => r.flush([]));
    httpMock.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  const isList = (r: HttpRequest<unknown>) => r.method === 'GET' && r.url === vehiclesUrl;
  const isDelete = (r: HttpRequest<unknown>) =>
    r.method === 'DELETE' && r.url.startsWith(`${vehiclesUrl}/`);

  function vehicle(id: string): VehicleResponse {
    return {
      id,
      plateNumber: `AA-${id}-BB`,
      brand: 'Renault',
      model: 'Clio',
      year: 2022,
      mileageKM: 1000,
      condition: 'GOOD',
      status: 'AVAILABLE',
      commissionedAt: '2022-01-01',
      createdAt: '2022-01-01T00:00:00Z',
    };
  }

  function pageOf(totalElements: number, totalPages: number, number = 0): Page<VehicleResponse> {
    return { content: [vehicle('1')], page: { number, size: 10, totalElements, totalPages } };
  }

  function answerList(body: object | null, status = 200) {
    httpMock.expectOne(isList).flush(body, { status, statusText: 'Status' });
    fixture.detectChanges();
  }

  // Page chargée avec un véhicule et trois pages au total
  function loadFirstPage() {
    answerList(pageOf(25, 3));
  }

  function buttonByText(text: string): HTMLButtonElement | undefined {
    return Array.from(host().querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === text,
    );
  }

  function clickDelete() {
    const button = host().querySelector<HTMLButtonElement>('app-vehicle-card button');
    expect(button).not.toBeNull();
    button!.click();
  }

  function answerDelete(status: number) {
    httpMock.expectOne(isDelete).flush(null, { status, statusText: 'Status' });
    fixture.detectChanges();
  }

  function loadError(): HTMLElement | null {
    return host().querySelector<HTMLElement>('[data-testid="vehicles-load-error"]');
  }

  function changeFilter(value: string) {
    const select = host().querySelector<HTMLSelectElement>('select')!;
    select.value = value;
    select.dispatchEvent(new Event('change'));
  }

  // Un chargement réussi affiche le nombre de résultats et aucune erreur
  it('shows the result count after a successful load', () => {
    answerList(pageOf(3, 1));

    expect(host().textContent).toContain('3 résultats');
    expect(loadError()).toBeNull();
  });

  // Au premier échec, un message remplace la liste, le compteur et la pagination
  it('shows an inline message instead of a fake empty list when the first load fails', () => {
    answerList({ message: 'SQL boom' }, 500);

    expect(host().textContent).not.toContain('0 résultats');
    expect(host().textContent).not.toMatch(/résultats?/);
    expect(loadError()).not.toBeNull();
    expect(loadError()!.textContent?.trim()).toBe(LOAD_ERROR_TEXT);
    expect(loadError()!.querySelector('button')).toBeNull();
    expect(buttonByText('Previous')).toBeUndefined();
    expect(buttonByText('Next')).toBeUndefined();
  });

  // Un échec de chargement met fin à l'état de chargement
  it('stops the loading state when the load fails', () => {
    expect(fixture.componentInstance.isLoading()).toBe(true);

    answerList(null, 500);

    expect(fixture.componentInstance.isLoading()).toBe(false);
  });

  // Un 403 au chargement est déclaré géré et affiche un seul toast dédié
  it('toasts the load-vehicles message on a 403 and declares 403 as handled', () => {
    const request = httpMock.expectOne(isList);
    expect(request.request.context.get(HANDLED_STATUSES)).toContain(403);
    request.flush({ message: 'forbidden' }, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();

    expect(show).toHaveBeenCalledTimes(1);
    expect(show.mock.calls[0][0]).toBe(LOAD_FORBIDDEN_TEXT);
  });

  // Un 403 de chargement ne laisse pas un faux compteur à 0
  it('shows the load error and no fake count when the list load returns a 403', () => {
    answerList({ message: 'forbidden' }, 403);

    expect(host().textContent).not.toContain('0 résultats');
    expect(host().textContent).not.toMatch(/résultats?/);
    expect(loadError()).not.toBeNull();
    expect(loadError()!.textContent?.trim()).toBe(LOAD_ERROR_TEXT);
  });

  // Une suppression réussie recharge la liste sans toast
  it('reloads the list after a successful delete', () => {
    loadFirstPage();

    clickDelete();
    answerDelete(204);

    expect(httpMock.match(isList)).toHaveLength(1);
    expect(show).not.toHaveBeenCalled();
  });

  // Un 404 à la suppression affiche le texte commun des refus
  it('toasts the general denied message when the delete returns a 404', () => {
    loadFirstPage();

    clickDelete();
    answerDelete(404);
    // Le rechargement n'est pas l'objet de ce test : on referme sa requête
    httpMock.match(isList);

    expect(show).toHaveBeenCalledTimes(1);
    expect(show.mock.calls[0][0]).toBe(DELETE_DENIED_TEXT);
  });

  // Le véhicule a disparu, la liste doit se rafraîchir
  it('reloads the list after a delete that returns a 404', () => {
    loadFirstPage();

    clickDelete();
    answerDelete(404);

    expect(httpMock.match(isList)).toHaveLength(1);
  });

  // Un 403 à la suppression affiche le même texte que le 404, sans rechargement
  it('toasts the general denied message and does not reload when the delete returns a 403', () => {
    loadFirstPage();

    clickDelete();
    answerDelete(403);

    expect(show).toHaveBeenCalledTimes(1);
    expect(show.mock.calls[0][0]).toBe(DELETE_DENIED_TEXT);
    httpMock.expectNone(isList);
  });

  // Le véhicule existe toujours : un toast et aucun rechargement
  it('toasts the active-reservations message and does not reload when the delete returns a 409', () => {
    loadFirstPage();

    clickDelete();
    answerDelete(409);

    expect(show).toHaveBeenCalledTimes(1);
    expect(show.mock.calls[0][0]).toBe(DELETE_CONFLICT_TEXT);
    httpMock.expectNone(isList);
  });

  // La liste reste affichée, sans message de chargement
  it('keeps the list and shows no load error when the delete returns a 409', () => {
    loadFirstPage();

    clickDelete();
    answerDelete(409);
    // Pas de rechargement attendu : on referme l'éventuelle requête pour isoler l'affichage
    httpMock.match(isList);

    expect(host().querySelectorAll('app-vehicle-card')).toHaveLength(1);
    expect(host().textContent).toContain('25 résultats');
    expect(loadError()).toBeNull();
  });

  // Suppression refusée : la liste reste affichée, sans message de chargement
  it('keeps the list and shows no load error when the delete returns a 403', () => {
    loadFirstPage();

    clickDelete();
    answerDelete(403);

    expect(host().querySelectorAll('app-vehicle-card')).toHaveLength(1);
    expect(host().textContent).toContain('25 résultats');
    expect(loadError()).toBeNull();
  });

  // Suppression d'un véhicule disparu : le rechargement vide est une liste légitime
  it('shows an empty list and no load error after a 404 delete and a successful empty reload', () => {
    loadFirstPage();

    clickDelete();
    answerDelete(404);
    answerList({ content: [], page: { number: 0, size: 10, totalElements: 0, totalPages: 0 } });

    expect(host().querySelectorAll('app-vehicle-card')).toHaveLength(0);
    expect(host().textContent).toContain('0 résultats');
    expect(loadError()).toBeNull();
  });

  // Récupération : un chargement réussi efface l'erreur et réaffiche la liste
  it('hides the load error and shows the list again when a filter change succeeds after a failure', () => {
    answerList(null, 500);
    expect(loadError()).not.toBeNull();

    changeFilter('MAINTENANCE');
    answerList(pageOf(3, 1));

    expect(loadError()).toBeNull();
    expect(host().querySelectorAll('app-vehicle-card')).toHaveLength(1);
    expect(host().textContent).toContain('3 résultats');
  });

  // La requête de suppression déclare les statuts 403, 404 et 409 comme gérés
  it('sends the delete request with 403, 404 and 409 declared as handled', () => {
    loadFirstPage();

    clickDelete();

    const request = httpMock.expectOne(isDelete);
    expect(request.request.context.get(HANDLED_STATUSES)).toContain(403);
    expect(request.request.context.get(HANDLED_STATUSES)).toContain(404);
    expect(request.request.context.get(HANDLED_STATUSES)).toContain(409);
    request.flush(null, { status: 204, statusText: 'No Content' });
    httpMock.match(isList);
  });

  // Aucune erreur n'est écrite dans la console, quel que soit l'échec
  it.each([
    ['a failed load', () => answerList(null, 500)],
    [
      'a failed delete',
      () => {
        loadFirstPage();
        clickDelete();
        answerDelete(404);
        httpMock.match(isList);
      },
    ],
    ['a 403 on load', () => answerList({ message: 'forbidden' }, 403)],
    [
      'a 403 on delete',
      () => {
        loadFirstPage();
        clickDelete();
        answerDelete(403);
      },
    ],
    [
      'a 409 on delete',
      () => {
        loadFirstPage();
        clickDelete();
        answerDelete(409);
        httpMock.match(isList);
      },
    ],
  ])('never calls console.error after %s', (_label, scenario) => {
    scenario();

    expect(consoleError).not.toHaveBeenCalled();
  });

  // Un échec de page ou de filtre vaut un échec initial
  it.each([
    ['page change', () => buttonByText('Next')!.click()],
    [
      'filter change',
      () => {
        const select = host().querySelector<HTMLSelectElement>('select')!;
        select.value = 'MAINTENANCE';
        select.dispatchEvent(new Event('change'));
      },
    ],
  ])('clears the loaded page and shows the load error when a %s fails', (_label, trigger) => {
    loadFirstPage();
    expect(host().querySelectorAll('app-vehicle-card')).toHaveLength(1);
    expect(host().textContent).toContain('25 résultats');

    trigger();
    answerList(null, 500);

    expect(host().querySelectorAll('app-vehicle-card')).toHaveLength(0);
    expect(host().textContent).not.toMatch(/résultats?/);
    expect(loadError()?.textContent?.trim()).toBe(LOAD_ERROR_TEXT);
    expect(buttonByText('Previous')).toBeUndefined();
    expect(buttonByText('Next')).toBeUndefined();
  });

  // Page effacée, l'index repasse à 0 comme après un échec initial
  it('resets the page index to 0 when a page change fails', () => {
    loadFirstPage();

    buttonByText('Next')!.click();
    expect(fixture.componentInstance.currentPage()).toBe(1);
    answerList(null, 500);

    expect(fixture.componentInstance.currentPage()).toBe(0);
  });
});

describe('VehiclesComponent status filter', () => {
  const vehiclesUrl = `${environment.apiUrl}/vehicles`;
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const emptyPage = { content: [], page: { number: 0, size: 10, totalElements: 0, totalPages: 0 } };

  let fixture: ComponentFixture<VehiclesComponent>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    await TestBed.configureTestingModule({
      imports: [VehiclesComponent],
      providers: [provideTestApp()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(VehiclesComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.match((r) => r.url === notificationsUrl).forEach((r) => r.flush([]));
    httpMock.match((r) => r.url === vehiclesUrl).forEach((r) => r.flush(emptyPage));
    httpMock.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const isList = (r: HttpRequest<unknown>) => r.method === 'GET' && r.url === vehiclesUrl;

  function statusSelect(): HTMLSelectElement {
    return (fixture.nativeElement as HTMLElement).querySelector<HTMLSelectElement>('select')!;
  }

  // « En cours d'utilisation » (RESERVED) est un filtre, placé après « Disponible »
  it('offers exactly All, Available, In use, Maintenance and Retired with their values', () => {
    const select = (fixture.nativeElement as HTMLElement).querySelector<HTMLSelectElement>(
      'select',
    );

    expect(select).not.toBeNull();
    const choices = Array.from(select!.options).map((option) => [
      option.textContent?.trim(),
      option.value,
    ]);
    expect(choices).toEqual([
      ['Tous', ''],
      ['Disponible', 'AVAILABLE'],
      ["En cours d'utilisation", 'RESERVED'],
      ['Maintenance', 'MAINTENANCE'],
      ['Retiré', 'RETIRED'],
    ]);
  });

  it('requests status RESERVED when "En cours d\'utilisation" is chosen', () => {
    httpMock.expectOne(isList).flush(emptyPage);
    fixture.detectChanges();

    const select = statusSelect();
    select.value = 'RESERVED';
    select.dispatchEvent(new Event('change'));

    const request = httpMock.expectOne(isList);
    expect(request.request.params.get('status')).toBe('RESERVED');
    expect(request.request.params.get('page')).toBe('0');
    request.flush(emptyPage);
  });

  it('shows a vehicle that is out as "En cours d\'utilisation" in the list', () => {
    const outVehicle: VehicleResponse = {
      id: '1',
      plateNumber: 'AA-001-BB',
      brand: 'Renault',
      model: 'Clio',
      year: 2022,
      mileageKM: 1000,
      condition: 'GOOD',
      status: 'RESERVED',
      commissionedAt: '2022-01-01',
      createdAt: '2022-01-01T00:00:00Z',
    };

    httpMock.expectOne(isList).flush({
      content: [outVehicle],
      page: { number: 0, size: 10, totalElements: 1, totalPages: 1 },
    });
    fixture.detectChanges();

    const cards = (fixture.nativeElement as HTMLElement).querySelectorAll('app-vehicle-card');
    expect(cards).toHaveLength(1);
    expect(cards[0].textContent).toContain("En cours d'utilisation");
    expect(cards[0].textContent).not.toContain('Statut inconnu');
  });
});

describe('VehiclesComponent add button by permission', () => {
  const vehiclesUrl = `${environment.apiUrl}/vehicles`;
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const authUrl = `${environment.apiUrl}/auth`;
  const ADD_LABEL = 'Ajouter un véhicule';
  const emptyPage = { content: [], page: { number: 0, size: 10, totalElements: 0, totalPages: 0 } };

  let fixture: ComponentFixture<VehiclesComponent>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    await TestBed.configureTestingModule({
      imports: [VehiclesComponent],
      providers: [provideTestApp()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    // Le header demande ses notifications et l'écran sa liste : on les referme avant la vérification
    httpMock.match((r) => r.url === notificationsUrl).forEach((r) => r.flush([]));
    httpMock.match((r) => r.url === vehiclesUrl).forEach((r) => r.flush(emptyPage));
    httpMock.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // Profil chargé par le vrai AuthService (réponse de GET /auth/me), puis écran affiché
  function start(permissions: string[], role: Role) {
    TestBed.inject(AuthService).currentUserDetails().subscribe();
    httpMock.expectOne(`${authUrl}/me`).flush({
      id: 'u1',
      firstname: 'Jean',
      lastname: 'Dupont',
      email: 'jean@parkyn.app',
      role,
      permissions,
    });
    fixture = TestBed.createComponent(VehiclesComponent);
    fixture.detectChanges();
  }

  function addButton(): Element | undefined {
    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a, button')).find(
      (element) => element.textContent?.trim() === ADD_LABEL,
    );
  }

  // Seule vehicle:create donne le bouton d'ajout, pas les autres permissions sur les véhicules
  it.each<[string, string[], Role, boolean]>([
    ['vehicle:create alone', ['vehicle:create'], 'DRIVER', true],
    [
      'every other vehicle permission',
      ['vehicle:read', 'vehicle:update', 'vehicle:delete', 'vehicle:status:update'],
      'ADMIN',
      false,
    ],
    ['no permission', [], 'ADMIN', false],
  ])('shows the add button only for a profile with %s', (_label, permissions, role, visible) => {
    start(permissions, role);

    expect(addButton() !== undefined).toBe(visible);
  });
});
