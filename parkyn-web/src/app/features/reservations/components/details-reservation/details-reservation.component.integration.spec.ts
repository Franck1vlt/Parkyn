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
import { ReservationStatus } from '../../../../core/services/reservations.service';
import { ToastService } from '../../../../core/services/toast.service';
import { DetailsReservationComponent } from './details-reservation.component';

describe('DetailsReservationComponent with the real ErrorInterceptor', () => {
  const reservationUrl = `${environment.apiUrl}/reservations/42`;
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const reservation = {
    id: '42',
    vehicleId: '7',
    driverId: '9',
    driverFirstName: 'Jeanne',
    driverLastName: 'Martin',
    agentId: '3',
    agentFirstName: null,
    agentLastName: null,
    startDate: '2026-01-10',
    endDate: '2026-01-12',
    returnedAt: null,
    conditionBefore: 'GOOD',
    mileageStart: 1000,
    notesBefore: null,
    conditionAfter: null,
    mileageEnd: null,
    damageReported: null,
    damageDetails: null,
    notesAfter: null,
    status: 'IN_PROGRESS',
    cancelledAt: null,
    handedOverAt: '2026-01-10T08:00:00Z',
  };
  const HANDOVER = 'Remettre les clés';
  const CLOSE = 'Clôturer la réservation';
  const CANCEL = 'Annuler la réservation';
  const CONFIRM_CANCEL = "Confirmer l'annulation";
  const BACK = 'Retour';
  const ACTION_LABELS = [HANDOVER, CLOSE, CANCEL];
  // Même texte pour 403 et 404 : un refus ne révèle pas sa cause
  const ACTION_DENIED_TEXT = 'Action impossible : élément introuvable ou accès refusé.';
  const CANCEL_CONFLICT_TEXT =
    'Cette réservation ne peut plus être annulée (véhicule déjà remis ou réservation déjà clôturée).';
  let httpMock: HttpTestingController;
  let show: ReturnType<typeof vi.spyOn>;
  let consoleError: ReturnType<typeof vi.spyOn>;
  let router: Router;
  let harness: RouterTestingHarness;
  let host: HTMLElement;

  const isReservation = (r: HttpRequest<unknown>) => r.method === 'GET' && r.url === reservationUrl;
  const isHandover = (r: HttpRequest<unknown>) =>
    r.method === 'POST' && r.url === `${reservationUrl}/handover`;
  const isReturn = (r: HttpRequest<unknown>) =>
    r.method === 'POST' && r.url === `${reservationUrl}/return`;
  const isCancel = (r: HttpRequest<unknown>) =>
    r.method === 'POST' && r.url === `${reservationUrl}/cancel`;

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    await TestBed.configureTestingModule({
      imports: [DetailsReservationComponent],
      providers: [
        provideHttpClient(withInterceptors([ErrorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([{ path: 'reservations/:id', component: DetailsReservationComponent }]),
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
    await harness.navigateByUrl('/reservations/42', DetailsReservationComponent);
    harness.detectChanges();
    host = harness.routeNativeElement as HTMLElement;
  }

  function answerReservation(status: number, body: object = reservation): void {
    const request = httpMock.expectOne(isReservation);
    if (status === 0) {
      request.error(new ProgressEvent('error'));
    } else if (status === 200) {
      request.flush(body, { status, statusText: 'OK' });
    } else {
      request.flush(null, { status, statusText: 'Status' });
    }
    harness.detectChanges();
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
    expect(host.textContent).not.toContain('Détails de la Réservation');
    expect(visibleActions()).toEqual([]);
  }

  describe('when the reservation is not found or forbidden', () => {
    // La page reste sur la même URL : pas de redirection
    it.each([403, 404])('shows the not-found page in place on a %i', async (status: number) => {
      await open();
      const navigate = vi.spyOn(router, 'navigate');
      const navigateByUrl = vi.spyOn(router, 'navigateByUrl');

      answerReservation(status);

      expect(byId('not-found')).not.toBeNull();
      expect(router.url).toBe('/reservations/42');
      expect(navigate).not.toHaveBeenCalled();
      expect(navigateByUrl).not.toHaveBeenCalled();
    });

    // Le lecteur d'écran est dirigé vers le titre de la page affichée en place
    it.each([403, 404])('focuses the not-found title on a %i', async (status: number) => {
      await open();

      answerReservation(status);
      // Timers simulés : on laisse passer les tâches en attente sans attendre la stabilité
      await vi.advanceTimersByTimeAsync(0);
      harness.detectChanges();

      const title = byId('not-found')?.querySelector('h1');
      expect(title).toBeTruthy();
      expect(document.activeElement).toBe(title);
    });

    it.each([403, 404])('links back to the reservations list on a %i', async (status: number) => {
      await open();

      answerReservation(status);

      const link = byId('not-found')?.querySelector<HTMLAnchorElement>(
        'a[data-testid="not-found-back"]',
      );
      expect(link).toBeTruthy();
      expect(link!.getAttribute('href')).toBe('/reservations');
      expect(link!.textContent?.trim()).toBe('Retour aux réservations');
    });

    // Le statut est déclaré géré : l'intercepteur ne toaste pas
    it.each([403, 404])('shows no toast on a %i', async (status: number) => {
      await open();

      answerReservation(status);

      expect(show).not.toHaveBeenCalled();
    });

    it.each([403, 404])('hides the content and the actions on a %i', async (status: number) => {
      await open();

      answerReservation(status);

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

        answerReservation(status);

        expect(show).toHaveBeenCalledTimes(1);
        expect(show).toHaveBeenCalledWith(message);
      },
    );

    it.each(cases)(
      'shows no inline message and no not-found on a %i',
      async (status: number, message: string) => {
        await open();

        answerReservation(status);

        expect(byId('not-found')).toBeNull();
        expect(host.querySelector('[role="alert"]')).toBeNull();
        expect(host.textContent).not.toContain(message);
        expect(host.textContent).not.toContain('Page introuvable');
      },
    );

    it.each(cases)('hides the content and the actions on a %i', async (status: number) => {
      await open();

      answerReservation(status);

      expectNoContentNorActions();
    });
  });

  describe('when the reservation loads', () => {
    it('shows the reservation and its actions without not-found nor toast', async () => {
      await open();

      answerReservation(200);

      expect(host.textContent).toContain('Détails de la Réservation');
      expect(host.textContent).toContain('Jeanne Martin');
      expect(host.textContent).toContain('En cours');
      expect(visibleActions()).toEqual(['Clôturer la réservation']);
      expect(byId('not-found')).toBeNull();
      expect(show).not.toHaveBeenCalled();
    });

    // Dates sans décalage : lues en heure locale, le résultat ne dépend pas du fuseau
    it('shows the period with times', async () => {
      await open();

      answerReservation(200, {
        ...reservation,
        startDate: '2026-01-10T09:30:00',
        endDate: '2026-01-12T17:00:00',
      });

      const text = host.textContent?.replace(/\s+/g, ' ') ?? '';
      expect(text).toContain('10/01/2026 09:30');
      expect(text).toContain('12/01/2026 17:00');
    });
  });

  // Ouvre la page et affiche une réservation dans le statut demandé
  async function openWith(status: ReservationStatus, overrides: object = {}): Promise<void> {
    await open();
    answerReservation(200, { ...reservation, status, ...overrides });
  }

  function clickButton(label: string): void {
    const button = Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find(
      (candidate: HTMLButtonElement) => candidate.textContent?.trim() === label,
    );
    expect(button, `bouton « ${label} » introuvable`).toBeDefined();
    button!.click();
    harness.detectChanges();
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

  function check(name: string, checked: boolean): void {
    const element = control(name);
    expect(element, `case ${name} introuvable`).not.toBeNull();
    element!.checked = checked;
    element!.dispatchEvent(new Event('change'));
    harness.detectChanges();
  }

  function pickCondition(condition: string): void {
    const select = host.querySelector<HTMLSelectElement>('app-condition-select select');
    expect(select, 'sélecteur d’état introuvable').not.toBeNull();
    select!.value = condition;
    select!.dispatchEvent(new Event('change'));
    harness.detectChanges();
  }

  interface ReturnOptions {
    condition?: string;
    mileageEnd?: string;
    damage?: boolean;
    details?: string;
    notes?: string;
  }

  function fillReturn(options: ReturnOptions = {}): void {
    pickCondition(options.condition ?? 'GOOD');
    fill('mileageEnd', options.mileageEnd ?? '1500');
    check('damageReported', options.damage ?? false);
    fill('damageDetails', options.details ?? '');
    fill('notesAfter', options.notes ?? '');
  }

  function submitModal(): void {
    host.querySelector('form')!.dispatchEvent(new Event('submit'));
    harness.detectChanges();
  }

  function modalSubmitButton(): HTMLButtonElement {
    return host.querySelector<HTMLButtonElement>('form button[type="submit"]')!;
  }

  function answerCall(
    isCall: (r: HttpRequest<unknown>) => boolean,
    body: object | string | null,
    status: number,
  ): void {
    const request = httpMock.expectOne(isCall);
    if (status === 0) {
      request.error(new ProgressEvent('error'));
    } else {
      request.flush(body, { status, statusText: 'Status' });
    }
    harness.detectChanges();
  }

  // Messages affichés sous un champ, retrouvés par l'aria-describedby de son champ
  function errorsOf(name: string): string[] {
    const id = control(name)?.getAttribute('aria-describedby');
    return id ? errorsById(id) : [];
  }

  function errorsById(id: string): string[] {
    return Array.from(host.querySelectorAll(`div[id="${id}"] p[role="alert"]`)).map(
      (p: Element) => p.textContent?.trim() ?? '',
    );
  }

  function toasts(): unknown[] {
    return show.mock.calls.map((call: unknown[]) => call[0]);
  }

  async function startHandover(): Promise<void> {
    await openWith('AWAITING_HANDOVER', { mileageStart: null, handedOverAt: null });
    clickButton(HANDOVER);
    fill('mileageStart', '1200');
  }

  async function startReturn(): Promise<void> {
    await openWith('IN_PROGRESS');
    clickButton(CLOSE);
    fillReturn();
  }

  async function startCancel(): Promise<void> {
    await openWith('UPCOMING', { mileageStart: null, handedOverAt: null });
    clickButton(CANCEL);
  }

  function confirmCancel(): void {
    clickButton(CONFIRM_CANCEL);
  }

  function cancelConfirmButton(): HTMLButtonElement | undefined {
    const buttons = byId('cancel-modal')?.querySelectorAll<HTMLButtonElement>('button');
    return Array.from(buttons ?? []).find(
      (button: HTMLButtonElement) => button.textContent?.trim() === CONFIRM_CANCEL,
    );
  }

  describe('actions according to the status', () => {
    // L'ordre des boutons n'est pas imposé : on compare les listes triées
    it.each<[ReservationStatus, string[]]>([
      ['AWAITING_HANDOVER', [HANDOVER, CANCEL]],
      ['IN_PROGRESS', [CLOSE]],
      ['UPCOMING', [CANCEL]],
      ['ON_HOLD', [CANCEL]],
      ['RETURNED', []],
      ['CANCELLED', []],
    ])('offers the right actions for %s', async (status: ReservationStatus, actions: string[]) => {
      await openWith(status);

      expect(visibleActions().sort()).toEqual([...actions].sort());
    });

    it('offers no action while the reservation is loading', async () => {
      await open();

      expect(visibleActions()).toEqual([]);

      answerReservation(200);
    });
  });

  // Texte de la carte « Statut », retrouvée par son libellé
  function statusCardText(): string {
    const label = Array.from(host.querySelectorAll<HTMLElement>('p')).find(
      (p: HTMLElement) => p.textContent?.trim() === 'Statut',
    );
    expect(label, 'carte « Statut » introuvable').toBeDefined();
    return label?.parentElement?.textContent ?? '';
  }

  describe('the status card', () => {
    // Le badge suit le statut de l'API ; pour RETURNED la date de retour reste en dessous
    it.each<[ReservationStatus, string, object]>([
      ['UPCOMING', 'À venir', {}],
      ['AWAITING_HANDOVER', 'En attente de remise', {}],
      ['ON_HOLD', 'Véhicule non rendu', {}],
      ['IN_PROGRESS', 'En cours', {}],
      ['RETURNED', 'Retournée', { returnedAt: '2026-01-12T10:00:00Z' }],
      ['CANCELLED', 'Annulée', { cancelledAt: '2026-01-09T09:00:00Z' }],
    ])(
      'shows the label of the %s status in the status card',
      async (status: ReservationStatus, label: string, overrides: object) => {
        await openWith(status, overrides);

        expect(statusCardText()).toContain(label);
        if (status !== 'IN_PROGRESS') {
          expect(statusCardText()).not.toContain('En cours');
        }
        if (status === 'RETURNED') {
          expect(statusCardText()).toContain('Retourné le 12/01/2026');
        } else {
          expect(statusCardText()).not.toContain('Retourné le');
        }
      },
    );

    it('never shows "En cours" for a cancelled reservation', async () => {
      await openWith('CANCELLED', { cancelledAt: '2026-01-09T09:00:00Z' });

      expect(statusCardText()).not.toContain('En cours');
      expect(statusCardText()).toContain('Annulée');
    });

    it('shows "Annulée" in the status card after the cancel is confirmed', async () => {
      await startCancel();

      confirmCancel();
      answerCall(
        isCancel,
        { ...reservation, status: 'CANCELLED', cancelledAt: '2026-01-09T09:00:00Z' },
        200,
      );

      expect(statusCardText()).toContain('Annulée');
      expect(statusCardText()).not.toContain('En cours');
    });

    it('shows "Statut inconnu" for an unknown status', async () => {
      await openWith('SOMETHING_NEW' as ReservationStatus);

      expect(statusCardText()).toContain('Statut inconnu');
      expect(statusCardText()).not.toContain('SOMETHING_NEW');
      expect(statusCardText()).not.toContain('En cours');
    });
  });

  describe('the departure mileage', () => {
    // Avant la remise le kilométrage est nul : un tiret, pas « km » seul
    it('shows a dash when the handover has not happened yet', async () => {
      await openWith('AWAITING_HANDOVER', { mileageStart: null, handedOverAt: null });

      expect(byId('mileage-start')?.textContent?.trim()).toBe('—');
    });

    it('shows the mileage with its unit once it is known', async () => {
      await openWith('IN_PROGRESS');

      expect(byId('mileage-start')?.textContent?.trim()).toMatch(/^1\D?000 km$/);
    });
  });

  describe('the handover modal', () => {
    it('opens with the mileage field only and sends nothing', async () => {
      await openWith('AWAITING_HANDOVER', { mileageStart: null, handedOverAt: null });

      clickButton(HANDOVER);

      const modal = byId('handover-modal');
      expect(modal).not.toBeNull();
      expect(control('mileageStart')?.getAttribute('type')).toBe('number');
      expect(modal!.querySelectorAll('input')).toHaveLength(1);
      expect(modal!.querySelector('select, textarea, app-condition-select')).toBeNull();
      expect(httpMock.match(isHandover)).toHaveLength(0);
    });

    // Un formulaire invalide ne part pas : la modale reste ouverte
    it.each<[string, string]>([
      ['empty', ''],
      ['negative', '-1'],
      ['decimal', '1.5'],
    ])('sends nothing when the mileage is %s', async (_label: string, value: string) => {
      await startHandover();
      fill('mileageStart', value);

      submitModal();

      expect(httpMock.match(isHandover)).toHaveLength(0);
      expect(byId('handover-modal')).not.toBeNull();
      expect(toasts()).toEqual([]);
    });

    it('accepts a mileage of 0', async () => {
      await startHandover();
      fill('mileageStart', '0');

      submitModal();

      const request = httpMock.expectOne(isHandover);
      expect(request.request.body).toEqual({ mileageStart: 0 });
      request.flush({ ...reservation, mileageStart: 0 }, { status: 200, statusText: 'OK' });
    });

    it('posts the mileage, closes the modal and shows the returned reservation', async () => {
      await startHandover();

      submitModal();
      const request = httpMock.expectOne(isHandover);
      expect(request.request.body).toEqual({ mileageStart: 1200 });
      request.flush(
        { ...reservation, status: 'IN_PROGRESS', mileageStart: 1200 },
        { status: 200, statusText: 'OK' },
      );
      harness.detectChanges();

      expect(byId('handover-modal')).toBeNull();
      expect(visibleActions()).toEqual([CLOSE]);
      expect(byId('mileage-start')?.textContent?.trim()).toMatch(/^1\D?200 km$/);
      expect(toasts()).toEqual([]);
      // La réponse suffit : la réservation n'est pas rechargée
      expect(httpMock.match(isReservation)).toHaveLength(0);
    });

    it('shows the server message under the mileage field on a 400 with field errors', async () => {
      await startHandover();
      submitModal();

      answerCall(
        isHandover,
        { errors: { mileageStart: ['Le kilométrage doit être positif.'] } },
        400,
      );

      expect(errorsOf('mileageStart')).toEqual(['Le kilométrage doit être positif.']);
      expect(control('mileageStart')!.getAttribute('aria-invalid')).toBe('true');
      expect(byId('modal-alert')).toBeNull();
      expect(byId('handover-modal')).not.toBeNull();
      expect(toasts()).toEqual([]);
      expect(modalSubmitButton().disabled).toBe(false);
      expect(httpMock.match(isReservation)).toHaveLength(0);
    });

    // Kilométrage inférieur à celui du véhicule : le serveur répond un texte brut
    it('shows a fixed text under the mileage field on a 400 with a plain text body', async () => {
      await startHandover();
      submitModal();

      answerCall(
        isHandover,
        'Le kilométrage ne peut pas être inférieur à celui du véhicule (1500 km)',
        400,
      );

      expect(errorsOf('mileageStart')).toEqual([
        'Le kilométrage ne peut pas être inférieur à celui du véhicule.',
      ]);
      expect(control('mileageStart')!.getAttribute('aria-invalid')).toBe('true');
      expect(host.textContent).not.toContain('1500 km');
      expect(byId('modal-alert')).toBeNull();
      expect(byId('handover-modal')).not.toBeNull();
      expect(toasts()).toEqual([]);
      expect(modalSubmitButton().disabled).toBe(false);
    });
  });

  describe('the return modal', () => {
    it('opens with its fields and sends nothing', async () => {
      await openWith('IN_PROGRESS');

      clickButton(CLOSE);

      expect(byId('return-modal')).not.toBeNull();
      expect(control('mileageEnd')).not.toBeNull();
      expect(httpMock.match(isReturn)).toHaveLength(0);
    });

    // Un formulaire invalide ne part pas : la modale reste ouverte
    it.each<[string, ReturnOptions, object]>([
      ['no condition is chosen', { condition: '' }, {}],
      ['the mileage is empty', { mileageEnd: '' }, {}],
      ['the mileage is below the departure mileage', { mileageEnd: '999' }, {}],
      ['the mileage is not an integer', { mileageEnd: '1500.5' }, {}],
      [
        'the mileage is 0 even when the departure mileage is 0',
        { mileageEnd: '0' },
        { mileageStart: 0 },
      ],
      ['damage is reported without details', { damage: true, details: '' }, {}],
    ])(
      'sends nothing when %s',
      async (_label: string, options: ReturnOptions, overrides: object) => {
        await openWith('IN_PROGRESS', overrides);
        clickButton(CLOSE);
        fillReturn(options);

        submitModal();

        expect(httpMock.match(isReturn)).toHaveLength(0);
        expect(byId('return-modal')).not.toBeNull();
        expect(toasts()).toEqual([]);
      },
    );

    it('accepts a return mileage equal to the departure mileage', async () => {
      await openWith('IN_PROGRESS');
      clickButton(CLOSE);
      fillReturn({ mileageEnd: '1000' });

      submitModal();

      const request = httpMock.expectOne(isReturn);
      expect(request.request.body.mileageEnd).toBe(1000);
      request.flush({ ...reservation, status: 'RETURNED' }, { status: 200, statusText: 'OK' });
    });

    it('posts the return form, closes the modal and shows the returned reservation', async () => {
      await startReturn();
      fill('notesAfter', 'RAS');

      submitModal();
      const request = httpMock.expectOne(isReturn);
      expect(request.request.body).toEqual({
        conditionAfter: 'GOOD',
        mileageEnd: 1500,
        damageReported: false,
        damageDetails: '',
        notesAfter: 'RAS',
      });
      request.flush(
        {
          ...reservation,
          status: 'RETURNED',
          returnedAt: '2026-01-12T10:00:00Z',
          conditionAfter: 'GOOD',
          mileageEnd: 1500,
          damageReported: false,
          notesAfter: 'RAS',
        },
        { status: 200, statusText: 'OK' },
      );
      harness.detectChanges();

      expect(byId('return-modal')).toBeNull();
      expect(visibleActions()).toEqual([]);
      expect(host.textContent).toContain('Retourné le 12/01/2026');
      expect(host.textContent).toContain('Informations de retour');
      expect(toasts()).toEqual([]);
      expect(httpMock.match(isReservation)).toHaveLength(0);
    });

    it('posts the damage details when damage is reported', async () => {
      await openWith('IN_PROGRESS');
      clickButton(CLOSE);
      fillReturn({ damage: true, details: 'Rayure sur la portière' });

      submitModal();

      const request = httpMock.expectOne(isReturn);
      expect(request.request.body.damageReported).toBe(true);
      expect(request.request.body.damageDetails).toBe('Rayure sur la portière');
      request.flush({ ...reservation, status: 'RETURNED' }, { status: 200, statusText: 'OK' });
    });

    it('shows the server messages under each field on a 400 with field errors', async () => {
      await startReturn();
      submitModal();

      answerCall(
        isReturn,
        {
          errors: {
            mileageEnd: ['Le kilométrage de retour est invalide.'],
            conditionAfter: ["L'état est obligatoire."],
            damageDetails: ['Les détails des dommages sont obligatoires.'],
          },
        },
        400,
      );

      expect(errorsOf('mileageEnd')).toEqual(['Le kilométrage de retour est invalide.']);
      expect(errorsOf('damageDetails')).toEqual(['Les détails des dommages sont obligatoires.']);
      expect(errorsById('conditionAfter-error')).toEqual(["L'état est obligatoire."]);
      expect(control('mileageEnd')!.getAttribute('aria-invalid')).toBe('true');
      expect(control('damageDetails')!.getAttribute('aria-invalid')).toBe('true');
      expect(control('notesAfter')!.getAttribute('aria-invalid')).not.toBe('true');
      expect(byId('modal-alert')).toBeNull();
      expect(byId('return-modal')).not.toBeNull();
      expect(toasts()).toEqual([]);
      expect(modalSubmitButton().disabled).toBe(false);
    });
  });

  describe('the cancel modal', () => {
    it.each<ReservationStatus>(['UPCOMING', 'AWAITING_HANDOVER', 'ON_HOLD'])(
      'opens a confirmation with its two buttons from %s and sends nothing',
      async (status: ReservationStatus) => {
        await openWith(status);

        clickButton(CANCEL);

        const modal = byId('cancel-modal');
        expect(modal).not.toBeNull();
        const labels = Array.from(modal!.querySelectorAll('button')).map(
          (button: HTMLButtonElement) => button.textContent?.trim() ?? '',
        );
        expect(labels.sort()).toEqual([BACK, CONFIRM_CANCEL].sort());
        expect(modal!.querySelector('p')?.textContent?.trim()).toMatch(/annul/i);
        expect(byId('handover-modal')).toBeNull();
        expect(byId('return-modal')).toBeNull();
        expect(httpMock.match(isCancel)).toHaveLength(0);
      },
    );

    it('closes the modal and sends nothing when going back', async () => {
      await startCancel();

      clickButton(BACK);

      expect(byId('cancel-modal')).toBeNull();
      expect(httpMock.match(isCancel)).toHaveLength(0);
      expect(visibleActions()).toEqual([CANCEL]);
      expect(toasts()).toEqual([]);
    });

    it('posts an empty body once confirmed, closes the modal and shows the returned reservation', async () => {
      await startCancel();

      confirmCancel();
      const requests = httpMock.match(isCancel);
      requests.forEach((request: TestRequest) =>
        request.flush(
          {
            ...reservation,
            driverFirstName: 'Paul',
            status: 'CANCELLED',
            cancelledAt: '2026-01-09T09:00:00Z',
          },
          { status: 200, statusText: 'OK' },
        ),
      );
      harness.detectChanges();

      expect(requests).toHaveLength(1);
      expect(requests[0].request.method).toBe('POST');
      expect(requests[0].request.body).toEqual({});
      expect(byId('cancel-modal')).toBeNull();
      expect(visibleActions()).toEqual([]);
      expect(host.textContent).toContain('Paul Martin');
      expect(host.textContent).not.toContain('Jeanne');
      expect(toasts()).toEqual([]);
      // La réponse suffit : la réservation n'est pas rechargée
      expect(httpMock.match(isReservation)).toHaveLength(0);
    });
  });

  interface ActionScenario {
    label: string;
    modalId: string;
    isCall: (r: HttpRequest<unknown>) => boolean;
    // Ouvre la modale et saisit des valeurs valides, sans envoyer
    prepare: () => Promise<void>;
    // Envoie le formulaire ou confirme dans la modale
    send: () => void;
    confirmButton: () => HTMLButtonElement | undefined;
    texts: Record<number, string>;
    success: object;
    // Réservation renvoyée par le rechargement après un 404 ou un 409
    reloaded: { status: ReservationStatus; actions: string[] };
  }

  // Actions dont le serveur peut répondre un 400 (l'annulation n'a pas de corps à valider)
  interface ActionScenarioWith400 extends ActionScenario {
    alert400: string;
    unreadable400: (object | string | null)[];
  }

  const scenarios: (ActionScenario | ActionScenarioWith400)[] = [
    {
      label: 'handover',
      modalId: 'handover-modal',
      isCall: isHandover,
      prepare: startHandover,
      send: submitModal,
      confirmButton: modalSubmitButton,
      texts: {
        403: ACTION_DENIED_TEXT,
        404: ACTION_DENIED_TEXT,
        409: "La remise des clés n'est plus possible dans l'état actuel de la réservation ou du véhicule.",
      },
      alert400: "Le kilométrage de départ n'est pas valide.",
      unreadable400: [null, { unexpected: true }],
      success: { ...reservation, status: 'IN_PROGRESS', mileageStart: 1200 },
      reloaded: { status: 'IN_PROGRESS', actions: [CLOSE] },
    },
    {
      label: 'return',
      modalId: 'return-modal',
      isCall: isReturn,
      prepare: startReturn,
      send: submitModal,
      confirmButton: modalSubmitButton,
      texts: {
        403: ACTION_DENIED_TEXT,
        404: ACTION_DENIED_TEXT,
        409: 'Cette réservation ne peut plus être clôturée (annulée, déjà retournée ou clés non remises).',
      },
      alert400: "Les informations de retour n'ont pas pu être validées.",
      unreadable400: ['mileageEnd cannot be less than mileageStart', null],
      success: { ...reservation, status: 'RETURNED', returnedAt: '2026-01-12T10:00:00Z' },
      reloaded: { status: 'RETURNED', actions: [] },
    },
    {
      label: 'cancel',
      modalId: 'cancel-modal',
      isCall: isCancel,
      prepare: startCancel,
      send: confirmCancel,
      confirmButton: cancelConfirmButton,
      texts: { 403: ACTION_DENIED_TEXT, 404: ACTION_DENIED_TEXT, 409: CANCEL_CONFLICT_TEXT },
      success: { ...reservation, status: 'CANCELLED', cancelledAt: '2026-01-09T09:00:00Z' },
      reloaded: { status: 'CANCELLED', actions: [] },
    },
  ];

  const scenariosWith400 = scenarios.filter(
    (s: ActionScenario): s is ActionScenarioWith400 => 'alert400' in s,
  );

  describe.each(scenarios)('the $label modal when the action fails', (s: ActionScenario) => {
    it.each([403, 404, 409])(
      'shows one action toast and closes the modal on a %i',
      async (status: number) => {
        await s.prepare();
        s.send();

        answerCall(s.isCall, 'Detail from the API', status);
        // Le rechargement éventuel est refermé avant les assertions, il est vérifié plus bas
        httpMock.match(isReservation);

        expect(toasts()).toEqual([s.texts[status]]);
        expect(byId(s.modalId)).toBeNull();
        expect(host.textContent).not.toContain('Detail from the API');
      },
    );

    it('does not reload the reservation on a 403', async () => {
      await s.prepare();
      s.send();

      answerCall(s.isCall, null, 403);

      expect(httpMock.match(isReservation)).toHaveLength(0);
    });

    // Le toast d'action part avant le rechargement
    it.each([404, 409])(
      'reloads the reservation after the action toast on a %i',
      async (status: number) => {
        await s.prepare();
        s.send();

        answerCall(s.isCall, null, status);
        const toastsBeforeReload = toasts();
        const reloads = httpMock.match(isReservation);
        reloads.forEach((reload: TestRequest) =>
          reload.flush(
            { ...reservation, status: s.reloaded.status },
            { status: 200, statusText: 'OK' },
          ),
        );
        harness.detectChanges();

        expect(toastsBeforeReload).toEqual([s.texts[status]]);
        expect(reloads).toHaveLength(1);
        expect(visibleActions()).toEqual(s.reloaded.actions);
        expect(toasts()).toEqual([s.texts[status]]);
        expect(byId('not-found')).toBeNull();
      },
    );

    it.each<[number, number]>([
      [404, 403],
      [404, 404],
      [409, 403],
      [409, 404],
    ])(
      'shows the not-found page in place when the reload after a %i answers a %i',
      async (status: number, reloadStatus: number) => {
        await s.prepare();
        s.send();

        answerCall(s.isCall, null, status);
        httpMock
          .expectOne(isReservation)
          .flush(null, { status: reloadStatus, statusText: 'Status' });
        harness.detectChanges();

        expect(byId('not-found')).not.toBeNull();
        expect(router.url).toBe('/reservations/42');
        expect(byId(s.modalId)).toBeNull();
        expectNoContentNorActions();
        // Le rechargement géré par la page ne double pas le toast d'action
        expect(toasts()).toEqual([s.texts[status]]);
      },
    );

    // 0 et 5xx : seul le toast de l'intercepteur, la modale reste ouverte pour réessayer
    it.each<[number, string]>([
      [500, 'Erreur serveur interne'],
      [0, 'Serveur injoignable'],
    ])(
      'keeps the modal open and shows only the interceptor toast on a %i',
      async (status: number, message: string) => {
        await s.prepare();
        s.send();

        answerCall(s.isCall, 'SQL boom', status);
        const reloads = httpMock.match(isReservation);

        expect(toasts()).toEqual([message]);
        expect(byId(s.modalId)).not.toBeNull();
        expect(byId('modal-alert')).toBeNull();
        expect(host.querySelectorAll('[id$="-error"]')).toHaveLength(0);
        expect(host.textContent).not.toContain('SQL boom');
        expect(s.confirmButton()?.disabled).toBe(false);
        expect(reloads).toHaveLength(0);
      },
    );

    it('sends the request only once when the action is confirmed twice', async () => {
      await s.prepare();

      s.send();
      const disabledAfterFirstSend = s.confirmButton()?.disabled;
      s.send();

      // Les requêtes sont refermées avant les assertions pour ne rien laisser d'ouvert
      const requests = httpMock.match(s.isCall);
      requests.forEach((request: TestRequest) =>
        request.flush(s.success, { status: 200, statusText: 'OK' }),
      );
      expect(disabledAfterFirstSend).toBe(true);
      expect(requests).toHaveLength(1);
    });

    it.each([200, 403, 404, 409, 500, 0])(
      'writes nothing to the console when the action ends with %i',
      async (status: number) => {
        await s.prepare();
        s.send();

        answerCall(s.isCall, status === 200 ? s.success : null, status);
        httpMock.match(isReservation);

        expect(consoleError).not.toHaveBeenCalled();
      },
    );
  });

  describe.each(scenariosWith400)(
    'the $label modal when the server rejects the form',
    (s: ActionScenarioWith400) => {
      // Corps illisible ou texte brut : alerte en haut de la modale, texte propre à l'action
      it.each(s.unreadable400.map((body: object | string | null) => [body]))(
        'shows the action alert at the top of the modal on an unreadable 400 body (%j)',
        async (body: object | string | null) => {
          await s.prepare();
          s.send();

          answerCall(s.isCall, body, 400);
          const reloads = httpMock.match(isReservation);

          expect(byId('modal-alert')?.textContent?.trim()).toBe(s.alert400);
          if (typeof body === 'string') {
            expect(host.textContent).not.toContain(body);
          }
          expect(host.querySelectorAll('[id$="-error"]')).toHaveLength(0);
          expect(byId(s.modalId)).not.toBeNull();
          expect(toasts()).toEqual([]);
          expect(s.confirmButton()?.disabled).toBe(false);
          expect(reloads).toHaveLength(0);
        },
      );

      it('writes nothing to the console on a 400', async () => {
        await s.prepare();
        s.send();

        answerCall(s.isCall, s.unreadable400[0] ?? null, 400);
        httpMock.match(isReservation);

        expect(consoleError).not.toHaveBeenCalled();
      });
    },
  );

  describe('console', () => {
    it.each([403, 404, 500, 0])(
      'logs nothing when the loading fails with %i',
      async (status: number) => {
        await open();

        answerReservation(status);

        expect(consoleError).not.toHaveBeenCalled();
      },
    );
  });
});
