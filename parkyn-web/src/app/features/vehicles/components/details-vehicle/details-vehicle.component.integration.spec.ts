import { HttpRequest, provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { environment } from '../../../../../environments/environment';
import { ErrorInterceptor } from '../../../../core/interceptors/error.interceptor';
import { ToastService } from '../../../../core/services/toast.service';
import { DetailsVehicleComponent } from './details-vehicle.component';

// Page d'arrivée vide : la liste réelle ferait ses propres appels HTTP
@Component({ selector: 'app-vehicles-stub', template: '' })
class VehiclesStubComponent {}

describe('DetailsVehicleComponent with the real ErrorInterceptor', () => {
  const vehiclesUrl = `${environment.apiUrl}/vehicles`;
  const vehicleUrl = `${vehiclesUrl}/42`;
  const reservationsUrl = `${environment.apiUrl}/reservations`;
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const emptyPage = { content: [], page: { number: 0, size: 10, totalElements: 0, totalPages: 0 } };
  const vehicle = {
    id: '42',
    plateNumber: 'AA-001-BB',
    brand: 'Renault',
    model: 'Clio',
    year: 2022,
    mileageKM: 1000,
    condition: 'GOOD',
    status: 'AVAILABLE',
    commissionedAt: '2022-01-01',
    createdAt: '2022-01-01T00:00:00Z',
  };
  const ACTION_LABELS = ['Modifier', 'Supprimer', 'Mettre en maintenance', 'Rendre disponible'];
  let httpMock: HttpTestingController;
  let show: ReturnType<typeof vi.spyOn>;
  let consoleError: ReturnType<typeof vi.spyOn>;
  let router: Router;
  let harness: RouterTestingHarness;
  let host: HTMLElement;

  const isVehicle = (r: HttpRequest<unknown>) => r.method === 'GET' && r.url === vehicleUrl;
  const isVehiclesList = (r: HttpRequest<unknown>) => r.method === 'GET' && r.url === vehiclesUrl;
  const isReservations = (r: HttpRequest<unknown>) =>
    r.method === 'GET' && r.url === reservationsUrl && r.params.get('vehicleId') === '42';

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    await TestBed.configureTestingModule({
      imports: [DetailsVehicleComponent],
      providers: [
        provideHttpClient(withInterceptors([ErrorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'vehicles', component: VehiclesStubComponent },
          { path: 'vehicles/:id', component: DetailsVehicleComponent },
        ]),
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
    await harness.navigateByUrl('/vehicles/42', DetailsVehicleComponent);
    harness.detectChanges();
    host = harness.routeNativeElement as HTMLElement;
  }

  // Répond sans effet à l'appel des réservations, s'il est parti
  function closeSideRequests(): void {
    httpMock.match(isReservations).forEach((r: TestRequest) => r.flush(emptyPage));
    harness.detectChanges();
  }

  function answerVehicle(status: number): void {
    const request = httpMock.expectOne(isVehicle);
    if (status === 0) {
      request.error(new ProgressEvent('error'));
    } else if (status === 200) {
      request.flush(vehicle, { status, statusText: 'OK' });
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
    expect(host.textContent).not.toContain('Informations du Véhicule');
    expect(host.textContent).not.toContain('Historique');
    expect(visibleActions()).toEqual([]);
  }

  describe('when the vehicle is not found or forbidden', () => {
    // La page reste sur la même URL : pas de redirection
    it.each([403, 404])('shows the not-found page in place on a %i', async (status: number) => {
      await open();
      const navigate = vi.spyOn(router, 'navigate');
      const navigateByUrl = vi.spyOn(router, 'navigateByUrl');

      answerVehicle(status);

      expect(byId('not-found')).not.toBeNull();
      expect(router.url).toBe('/vehicles/42');
      expect(navigate).not.toHaveBeenCalled();
      expect(navigateByUrl).not.toHaveBeenCalled();
    });

    // Le lecteur d'écran est dirigé vers le titre de la page affichée en place
    it.each([403, 404])('focuses the not-found title on a %i', async (status: number) => {
      await open();

      answerVehicle(status);
      await settle();

      const title = byId('not-found')?.querySelector('h1');
      expect(title).toBeTruthy();
      expect(document.activeElement).toBe(title);
    });

    it.each([403, 404])('links back to the vehicles list on a %i', async (status: number) => {
      await open();

      answerVehicle(status);

      const link = byId('not-found')?.querySelector<HTMLAnchorElement>(
        'a[data-testid="not-found-back"]',
      );
      expect(link).toBeTruthy();
      expect(link!.getAttribute('href')).toBe('/vehicles');
      expect(link!.textContent?.trim()).toBe('Retour aux véhicules');
    });

    // Le statut est déclaré géré : l'intercepteur ne toaste pas
    it.each([403, 404])('shows no toast on a %i', async (status: number) => {
      await open();

      answerVehicle(status);

      expect(show).not.toHaveBeenCalled();
    });

    it.each([403, 404])('hides the content and the actions on a %i', async (status: number) => {
      await open();

      answerVehicle(status);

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

        answerVehicle(status);

        expect(show).toHaveBeenCalledTimes(1);
        expect(show).toHaveBeenCalledWith(message);
      },
    );

    it.each(cases)(
      'shows no inline message and no not-found on a %i',
      async (status: number, message: string) => {
        await open();

        answerVehicle(status);

        expect(byId('not-found')).toBeNull();
        expect(host.querySelector('[role="alert"]')).toBeNull();
        expect(host.textContent).not.toContain(message);
        expect(host.textContent).not.toContain('Page introuvable');
      },
    );

    it.each(cases)('hides the content and the actions on a %i', async (status: number) => {
      await open();

      answerVehicle(status);

      expectNoContentNorActions();
    });
  });

  describe('when the vehicle fails to load', () => {
    const cases: [number, string[]][] = [
      [403, []],
      [404, []],
      [500, ['Erreur serveur interne']],
    ];

    // Une réservation demandée en parallèle pourrait afficher un second message différent
    it.each(cases)(
      'never requests the reservations and toasts only the vehicle status on a %i',
      async (status: number, toasts: string[]) => {
        await open();

        httpMock.expectOne(isVehicle).flush(null, { status, statusText: 'Status' });
        harness.detectChanges();
        const reservationRequests = httpMock.match(isReservations);

        expect(reservationRequests).toHaveLength(0);
        expect(show.mock.calls.map((call: unknown[]) => call[0])).toEqual(toasts);
      },
    );
  });

  describe('when the vehicle loads', () => {
    it('shows the vehicle and its actions without not-found nor toast', async () => {
      await open();

      answerVehicle(200);

      expect(host.textContent).toContain('Renault Clio');
      expect(host.textContent).toContain('AA-001-BB');
      expect(visibleActions()).toEqual(['Mettre en maintenance', 'Modifier', 'Supprimer']);
      expect(byId('not-found')).toBeNull();
      expect(show).not.toHaveBeenCalled();
    });

    // Dates sans décalage : lues en heure locale, le résultat ne dépend pas du fuseau
    it('lists reservations with times', async () => {
      await open();

      httpMock.expectOne(isVehicle).flush(vehicle, { status: 200, statusText: 'OK' });
      httpMock.expectOne(isReservations).flush(
        {
          content: [
            {
              id: 'r1',
              vehicleId: '42',
              driverId: '9',
              driverFirstName: 'Jeanne',
              driverLastName: 'Martin',
              agentId: '3',
              agentFirstName: null,
              agentLastName: null,
              startDate: '2026-01-10T09:30:00',
              endDate: '2026-01-12T17:00:00',
              returnedAt: null,
              conditionBefore: 'GOOD',
              mileageStart: 1000,
              notesBefore: null,
              conditionAfter: null,
              mileageEnd: null,
              damageReported: null,
              damageDetails: null,
              notesAfter: null,
              status: 'UPCOMING',
              cancelledAt: null,
              handedOverAt: null,
            },
          ],
          page: { number: 0, size: 10, totalElements: 1, totalPages: 1 },
        },
        { status: 200, statusText: 'OK' },
      );
      harness.detectChanges();

      const text = host.textContent?.replace(/\s+/g, ' ') ?? '';
      expect(text).toContain('Jeanne Martin');
      expect(text).toContain('10/01/2026 09:30');
      expect(text).toContain('12/01/2026 17:00');
    });

    // La page de détail n'affiche pas de liste de véhicules : aucun appel ne doit la demander
    it('does not request the vehicles list', async () => {
      await open();

      const listsAtOpening = httpMock.match(isVehiclesList);
      httpMock.expectOne(isVehicle).flush(vehicle, { status: 200, statusText: 'OK' });
      httpMock.expectOne(isReservations).flush(emptyPage, { status: 200, statusText: 'OK' });
      harness.detectChanges();
      const listsAfterLoad = httpMock.match(isVehiclesList);

      expect(listsAtOpening).toHaveLength(0);
      expect(listsAfterLoad).toHaveLength(0);
    });

    // L'appel des réservations part après la réponse du véhicule et son 403 déclenche le toast
    it('keeps the interceptor toast when the reservations call is forbidden', async () => {
      await open();

      httpMock.expectOne(isVehicle).flush(vehicle, { status: 200, statusText: 'OK' });
      httpMock.expectOne(isReservations).flush(null, { status: 403, statusText: 'Forbidden' });
      harness.detectChanges();

      expect(show).toHaveBeenCalledTimes(1);
      expect(show).toHaveBeenCalledWith(ACTION_DENIED_TEXT);
      expect(byId('not-found')).toBeNull();
      expect(host.textContent).toContain('Renault Clio');
    });
  });

  const isUpdate = (r: HttpRequest<unknown>) => r.method === 'PATCH' && r.url === vehicleUrl;
  const isStatus = (r: HttpRequest<unknown>) =>
    r.method === 'PATCH' && r.url === `${vehicleUrl}/status`;
  const isDelete = (r: HttpRequest<unknown>) => r.method === 'DELETE' && r.url === vehicleUrl;

  const MAINTENANCE = 'Mettre en maintenance';
  const MAKE_AVAILABLE = 'Rendre disponible';
  // Même texte pour 403 et 404 : un refus ne révèle pas sa cause
  const ACTION_DENIED_TEXT = 'Action impossible : élément introuvable ou accès refusé.';
  const DELETE_CONFLICT_TEXT =
    'Ce véhicule a des réservations à venir ou en cours : annulez-les avant de le supprimer.';
  const UPDATE_ALERT_TEXT = "Les informations du véhicule n'ont pas pu être validées.";
  const STATUS_CONFLICT_TEXT =
    "Ce changement de statut n'est pas possible dans l'état actuel du véhicule.";
  const OK = { status: 200, statusText: 'OK' };

  // Ouvre la page et affiche un véhicule avec les valeurs demandées
  async function openWith(overrides: object = {}): Promise<void> {
    await open();
    httpMock.expectOne(isVehicle).flush({ ...vehicle, ...overrides }, OK);
    closeSideRequests();
  }

  // Laisse le routeur terminer une éventuelle redirection
  async function settle(): Promise<void> {
    // whenStable ne rend jamais la main avec les timers simulés : on laisse la navigation se terminer
    await vi.advanceTimersByTimeAsync(0);
    harness.detectChanges();
  }

  // Referme les rechargements éventuels du véhicule et renvoie leur nombre
  function closeReloads(body: object = vehicle): number {
    const reloads = httpMock.match(isVehicle);
    reloads.forEach((reload: TestRequest) => reload.flush(body, OK));
    closeSideRequests();
    return reloads.length;
  }

  async function answerAction(
    isCall: (r: HttpRequest<unknown>) => boolean,
    body: object | string | null,
    status: number,
  ): Promise<void> {
    const request = httpMock.expectOne(isCall);
    if (status === 0) {
      request.error(new ProgressEvent('error'));
    } else {
      request.flush(body, { status, statusText: 'Status' });
    }
    harness.detectChanges();
    await settle();
  }

  function toasts(): unknown[] {
    return show.mock.calls.map((call: unknown[]) => call[0]);
  }

  function findButton(label: string, scope: ParentNode = host): HTMLButtonElement | undefined {
    return Array.from(scope.querySelectorAll<HTMLButtonElement>('button')).find(
      (candidate: HTMLButtonElement) => candidate.textContent?.trim() === label,
    );
  }

  function clickButton(label: string, scope: ParentNode = host): void {
    const button = findButton(label, scope);
    expect(button, `bouton « ${label} » introuvable`).toBeDefined();
    button!.click();
    harness.detectChanges();
  }

  function sortedActions(): string[] {
    return visibleActions().sort();
  }

  // Texte de la carte « STATUT », retrouvée par son libellé
  function statusCardText(): string {
    const label = Array.from(host.querySelectorAll<HTMLElement>('p')).find(
      (p: HTMLElement) => p.textContent?.trim() === 'STATUT',
    );
    expect(label, 'carte « STATUT » introuvable').toBeDefined();
    return label?.parentElement?.textContent ?? '';
  }

  function control(name: string): HTMLInputElement | null {
    return host.querySelector<HTMLInputElement>(`[formControlName="${name}"]`);
  }

  function fill(name: string, value: string): void {
    const element = control(name);
    expect(element, `champ ${name} introuvable`).not.toBeNull();
    element!.value = value;
    element!.dispatchEvent(new Event('input'));
    harness.detectChanges();
  }

  // Messages affichés sous un champ, retrouvés par l'aria-describedby de son champ
  function errorsOf(name: string): string[] {
    const id = control(name)?.getAttribute('aria-describedby');
    if (!id) return [];
    return Array.from(host.querySelectorAll(`div[id="${id}"] p[role="alert"]`)).map(
      (p: Element) => p.textContent?.trim() ?? '',
    );
  }

  // La modale de modification est la seule à contenir un formulaire
  function updateModalOpen(): boolean {
    return host.querySelector('form') !== null;
  }

  function modalSubmitButton(): HTMLButtonElement {
    return host.querySelector<HTMLButtonElement>('form button[type="submit"]')!;
  }

  function submitUpdate(): void {
    host.querySelector('form')!.dispatchEvent(new Event('submit'));
    harness.detectChanges();
  }

  function submitUpdateTwice(): void {
    const form = host.querySelector('form')!;
    form.dispatchEvent(new Event('submit'));
    form.dispatchEvent(new Event('submit'));
    harness.detectChanges();
  }

  async function startUpdate(): Promise<void> {
    await openWith();
    clickButton('Modifier');
    expect(updateModalOpen()).toBe(true);
    fill('brand', 'Peugeot');
    fill('model', '208');
  }

  // La modale de suppression est retrouvée par son titre
  function deleteModal(): HTMLElement | null {
    const title = Array.from(host.querySelectorAll('h3')).find(
      (h: Element) => h.textContent?.trim() === 'Supprimer le véhicule',
    );
    return title?.parentElement ?? null;
  }

  async function startDelete(): Promise<void> {
    await openWith();
    clickButton('Supprimer');
    expect(deleteModal(), 'modale de suppression introuvable').not.toBeNull();
  }

  function confirmDelete(): void {
    clickButton('Supprimer', deleteModal()!);
  }

  function confirmDeleteTwice(): void {
    const confirm = findButton('Supprimer', deleteModal()!);
    expect(confirm, 'bouton de confirmation introuvable').toBeDefined();
    confirm!.click();
    confirm!.click();
    harness.detectChanges();
  }

  async function startStatusChange(): Promise<void> {
    await openWith();
    expect(findButton(MAINTENANCE)).toBeDefined();
  }

  function changeStatus(): void {
    clickButton(MAINTENANCE);
  }

  function changeStatusTwice(): void {
    const button = findButton(MAINTENANCE);
    expect(button, `bouton « ${MAINTENANCE} » introuvable`).toBeDefined();
    button!.click();
    button!.click();
    harness.detectChanges();
  }

  describe('the actions while the vehicle is loading', () => {
    // Les actions n'ont de sens que sur un véhicule chargé
    it('offers no action until the vehicle is loaded', async () => {
      await open();

      const actionsWhileLoading = visibleActions();
      answerVehicle(200);

      expect(actionsWhileLoading).toEqual([]);
    });
  });

  describe('the status buttons', () => {
    it.each<[string, string, string, string]>([
      ['AVAILABLE', MAINTENANCE, 'MAINTENANCE', MAKE_AVAILABLE],
      ['MAINTENANCE', MAKE_AVAILABLE, 'AVAILABLE', MAINTENANCE],
    ])(
      'sends the new status from %s with the "%s" button and swaps the buttons',
      async (from: string, label: string, to: string, otherLabel: string) => {
        await openWith({ status: from });

        clickButton(label);
        const request = httpMock.expectOne(isStatus);
        const sent = { method: request.request.method, body: request.request.body };
        request.flush({ ...vehicle, status: to }, OK);
        closeReloads({ ...vehicle, status: to });
        harness.detectChanges();

        expect(sent).toEqual({ method: 'PATCH', body: { status: to } });
        expect(sortedActions()).toEqual([otherLabel, 'Modifier', 'Supprimer'].sort());
        expect(toasts()).toEqual([]);
      },
    );

    // Véhicule dehors (RESERVED calculé par l'API) : aucun bouton de statut, rien n'est envoyé
    it('shows "En cours d\'utilisation", offers no status button and never sends RESERVED', async () => {
      await openWith({ status: 'RESERVED' });

      const statusRequests = httpMock.match(isStatus);

      expect(sortedActions()).toEqual(['Modifier', 'Supprimer']);
      expect(host.textContent).not.toContain('Réservé');
      expect(statusCardText()).toContain("En cours d'utilisation");
      expect(statusCardText()).not.toContain('Statut inconnu');
      expect(statusRequests).toHaveLength(0);
    });

    it('reloads the vehicle after the action toast on a 422 and shows its new status', async () => {
      await startStatusChange();
      changeStatus();

      await answerAction(isStatus, 'Detail from the API', 422);
      const toastsBeforeReload = toasts();
      const reloads = closeReloads({ ...vehicle, status: 'RESERVED' });
      harness.detectChanges();

      expect(toastsBeforeReload).toEqual([STATUS_CONFLICT_TEXT]);
      expect(reloads).toBe(1);
      expect(toasts()).toEqual([STATUS_CONFLICT_TEXT]);
      expect(host.textContent).not.toContain('Detail from the API');
      expect(host.textContent).not.toContain('Réservé');
      expect(statusCardText()).toContain("En cours d'utilisation");
      expect(sortedActions()).toEqual(['Modifier', 'Supprimer']);
      expect(router.url).toBe('/vehicles/42');
    });
  });

  describe('the status display', () => {
    it.each<[string, string]>([
      ['AVAILABLE', 'Disponible'],
      ['RESERVED', "En cours d'utilisation"],
      ['MAINTENANCE', 'Maintenance'],
      ['RETIRED', 'Retiré'],
    ])('shows the %s status as "%s"', async (status: string, label: string) => {
      await openWith({ status });

      expect(statusCardText()).toContain(label);
      expect(statusCardText()).not.toContain('Statut inconnu');
    });
  });

  describe('the update modal', () => {
    it('opens with the vehicle values and sends nothing', async () => {
      await openWith();

      clickButton('Modifier');
      const requests = httpMock.match(isUpdate);

      expect(updateModalOpen()).toBe(true);
      expect(control('brand')!.value).toBe('Renault');
      expect(control('plateNumber')!.value).toBe('AA-001-BB');
      expect(requests).toHaveLength(0);
    });

    it('patches the form body, closes the modal and shows the returned values', async () => {
      await startUpdate();
      fill('year', '2023');

      submitUpdate();
      const request = httpMock.expectOne(isUpdate);
      const sent = { method: request.request.method, body: request.request.body };
      request.flush({ ...vehicle, brand: 'Peugeot', model: '208', year: 2023 }, OK);
      closeReloads({ ...vehicle, brand: 'Peugeot', model: '208', year: 2023 });
      harness.detectChanges();

      expect(sent.method).toBe('PATCH');
      expect(sent.body).toEqual({
        brand: 'Peugeot',
        model: '208',
        plateNumber: 'AA-001-BB',
        year: 2023,
        mileageKM: 1000,
        condition: 'GOOD',
        commissionedAt: '2022-01-01',
      });
      expect(updateModalOpen()).toBe(false);
      expect(host.textContent).toContain('Peugeot 208');
      expect(host.textContent).toContain('2023');
      expect(host.textContent).not.toContain('Renault Clio');
      expect(toasts()).toEqual([]);
    });

    it('disables the submit button once the form is sent', async () => {
      await startUpdate();

      submitUpdate();
      const disabledAfterSend = modalSubmitButton().disabled;
      httpMock.match(isUpdate).forEach((r: TestRequest) => r.flush(vehicle, OK));

      expect(disabledAfterSend).toBe(true);
    });

    // Un message du serveur est affiché sous le champ concerné
    it.each<[string, string]>([
      ['brand', 'La marque est invalide.'],
      ['model', 'Le modèle est invalide.'],
      ['plateNumber', "L'immatriculation est invalide."],
      ['year', "L'année est invalide."],
      ['mileageKM', 'Le kilométrage est invalide.'],
      ['commissionedAt', 'La date de mise en service est invalide.'],
    ])(
      'shows the server message under the %s field on a 400 with field errors',
      async (field: string, message: string) => {
        await startUpdate();
        submitUpdate();

        await answerAction(isUpdate, { errors: { [field]: [message] } }, 400);
        const reloads = closeReloads();

        expect(errorsOf(field)).toEqual([message]);
        expect(control(field)!.getAttribute('aria-invalid')).toBe('true');
        expect(host.querySelector('[data-testid="modal-alert"]')).toBeNull();
        expect(updateModalOpen()).toBe(true);
        expect(toasts()).toEqual([]);
        expect(modalSubmitButton().disabled).toBe(false);
        expect(reloads).toBe(0);
      },
    );

    it('shows each server message under its own field and leaves the other fields clean', async () => {
      await startUpdate();
      submitUpdate();

      await answerAction(
        isUpdate,
        { errors: { brand: ['La marque est invalide.'], year: ["L'année est invalide."] } },
        400,
      );
      closeReloads();

      expect(errorsOf('brand')).toEqual(['La marque est invalide.']);
      expect(errorsOf('year')).toEqual(["L'année est invalide."]);
      expect(errorsOf('model')).toEqual([]);
      expect(control('model')!.getAttribute('aria-invalid')).not.toBe('true');
    });

    // Corps illisible ou texte brut : alerte en haut de la modale, texte propre à l'action
    it.each<[string, object | string | null]>([
      ['empty body', null],
      ['unexpected object', { unexpected: true }],
      ['plain text', 'Cannot deserialize value of type Vehicle'],
    ])(
      'shows the action alert at the top of the modal on a 400 with an unreadable body (%s)',
      async (_label: string, body: object | string | null) => {
        await startUpdate();
        submitUpdate();

        await answerAction(isUpdate, body, 400);
        const reloads = closeReloads();

        const alert = host.querySelector('[data-testid="modal-alert"]');
        expect(alert?.textContent?.trim()).toBe(UPDATE_ALERT_TEXT);
        if (typeof body === 'string') {
          expect(host.textContent).not.toContain(body);
        }
        expect(host.querySelectorAll('[id$="-error"]')).toHaveLength(0);
        expect(updateModalOpen()).toBe(true);
        expect(toasts()).toEqual([]);
        expect(modalSubmitButton().disabled).toBe(false);
        expect(reloads).toBe(0);
      },
    );

    // 0 et 5xx : seul le toast de l'intercepteur, la modale reste ouverte pour réessayer
    it.each<[number, string]>([
      [500, 'Erreur serveur interne'],
      [0, 'Serveur injoignable'],
    ])(
      'keeps the modal open and shows only the interceptor toast on a %i',
      async (status: number, message: string) => {
        await startUpdate();
        submitUpdate();

        await answerAction(isUpdate, 'SQL boom', status);
        const reloads = closeReloads();

        expect(toasts()).toEqual([message]);
        expect(updateModalOpen()).toBe(true);
        expect(host.querySelector('[data-testid="modal-alert"]')).toBeNull();
        expect(host.querySelectorAll('[id$="-error"]')).toHaveLength(0);
        expect(host.textContent).not.toContain('SQL boom');
        expect(modalSubmitButton().disabled).toBe(false);
        expect(reloads).toBe(0);
      },
    );
  });

  describe('deleting the vehicle', () => {
    it('goes back to the list without any toast on a 204', async () => {
      await startDelete();
      confirmDelete();

      await answerAction(isDelete, null, 204);
      const reloads = closeReloads();

      expect(router.url).toBe('/vehicles');
      expect(toasts()).toEqual([]);
      expect(reloads).toBe(0);
    });

    // 403 et 409 : la page reste affichée, un seul toast d'action
    it.each<[number, string]>([
      [403, ACTION_DENIED_TEXT],
      [409, DELETE_CONFLICT_TEXT],
    ])(
      'shows one action toast and keeps the page on a %i',
      async (status: number, text: string) => {
        await startDelete();
        confirmDelete();

        await answerAction(isDelete, 'Detail from the API', status);
        const reloads = closeReloads();

        expect(toasts()).toEqual([text]);
        expect(router.url).toBe('/vehicles/42');
        expect(host.textContent).toContain('Renault Clio');
        expect(host.textContent).not.toContain('Detail from the API');
        expect(reloads).toBe(0);
      },
    );
  });

  interface ActionScenario {
    label: string;
    isCall: (r: HttpRequest<unknown>) => boolean;
    // Ouvre la page et prépare une action valide, sans l'envoyer
    prepare: () => Promise<void>;
    send: () => void;
    // Deux envois de suite, avant toute réponse du serveur
    sendTwice: () => void;
    successStatus: number;
    success: object | null;
    texts: Record<number, string>;
    modalOpen: () => boolean;
  }

  const scenarios: ActionScenario[] = [
    {
      label: 'update',
      isCall: isUpdate,
      prepare: startUpdate,
      send: submitUpdate,
      sendTwice: submitUpdateTwice,
      successStatus: 200,
      success: { ...vehicle, brand: 'Peugeot' },
      texts: { 403: ACTION_DENIED_TEXT, 404: ACTION_DENIED_TEXT },
      modalOpen: updateModalOpen,
    },
    {
      label: 'status change',
      isCall: isStatus,
      prepare: startStatusChange,
      send: changeStatus,
      sendTwice: changeStatusTwice,
      successStatus: 200,
      success: { ...vehicle, status: 'MAINTENANCE' },
      texts: { 403: ACTION_DENIED_TEXT, 404: ACTION_DENIED_TEXT, 422: STATUS_CONFLICT_TEXT },
      modalOpen: () => false,
    },
    {
      label: 'delete',
      isCall: isDelete,
      prepare: startDelete,
      send: confirmDelete,
      sendTwice: confirmDeleteTwice,
      successStatus: 204,
      success: null,
      texts: {
        403: ACTION_DENIED_TEXT,
        404: ACTION_DENIED_TEXT,
        409: DELETE_CONFLICT_TEXT,
      },
      modalOpen: () => deleteModal() !== null,
    },
  ];

  describe.each(scenarios)('the $label action when it fails', (s: ActionScenario) => {
    it('shows one action toast, keeps the page and closes the modal on a 403', async () => {
      await s.prepare();
      s.send();

      await answerAction(s.isCall, 'Detail from the API', 403);
      const reloads = closeReloads();

      expect(toasts()).toEqual([s.texts[403]]);
      expect(router.url).toBe('/vehicles/42');
      expect(host.textContent).toContain('Renault Clio');
      expect(host.textContent).not.toContain('Detail from the API');
      expect(s.modalOpen()).toBe(false);
      expect(reloads).toBe(0);
    });

    // Le véhicule n'existe plus : toast puis retour à la liste
    it('shows one action toast then goes back to the list on a 404', async () => {
      await s.prepare();
      s.send();

      await answerAction(s.isCall, 'Detail from the API', 404);
      const reloads = closeReloads();

      expect(toasts()).toEqual([s.texts[404]]);
      expect(router.url).toBe('/vehicles');
      expect(reloads).toBe(0);
    });

    // 0 et 5xx : seul le toast de l'intercepteur, la page reste en place
    it.each<[number, string]>([
      [500, 'Erreur serveur interne'],
      [0, 'Serveur injoignable'],
    ])(
      'shows only the interceptor toast and keeps the page on a %i',
      async (status: number, message: string) => {
        await s.prepare();
        s.send();

        await answerAction(s.isCall, 'SQL boom', status);
        const reloads = closeReloads();

        expect(toasts()).toEqual([message]);
        expect(router.url).toBe('/vehicles/42');
        expect(host.textContent).toContain('Renault Clio');
        expect(host.textContent).not.toContain('SQL boom');
        expect(reloads).toBe(0);
      },
    );

    it('sends the request only once when the action is triggered twice', async () => {
      await s.prepare();

      s.sendTwice();

      // Les requêtes sont refermées avant les assertions pour ne rien laisser d'ouvert
      const requests = httpMock.match(s.isCall);
      requests.forEach((request: TestRequest) =>
        request.flush(s.success, { status: s.successStatus, statusText: 'Status' }),
      );
      closeReloads();
      expect(requests).toHaveLength(1);
    });

    it.each([200, 403, 404, 500, 0])(
      'writes nothing to the console when the action ends with %i',
      async (status: number) => {
        await s.prepare();
        s.send();

        const answered = status === 200 ? s.successStatus : status;
        await answerAction(s.isCall, answered === s.successStatus ? s.success : null, answered);
        closeReloads();

        expect(consoleError).not.toHaveBeenCalled();
      },
    );
  });

  describe('console', () => {
    it.each([403, 404, 500, 0])(
      'logs nothing when the loading fails with %i',
      async (status: number) => {
        await open();

        answerVehicle(status);

        expect(consoleError).not.toHaveBeenCalled();
      },
    );
  });
});
