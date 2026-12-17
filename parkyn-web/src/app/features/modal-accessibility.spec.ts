import { HttpRequest, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { environment } from '../../environments/environment';
import { DetailsReservationComponent } from './reservations/components/details-reservation/details-reservation.component';
import { DetailsUserComponent } from './users/components/details-user/details-user.component';
import { SessionsComponent } from './sessions/sessions.component';
import { DetailsVehicleComponent } from './vehicles/components/details-vehicle/details-vehicle.component';

// Page affichée et outils pour la piloter
interface Page {
  host: HTMLElement;
  detect(): void;
  settle(): Promise<void>;
}

type Focus = { field: string } | { button: string };

interface ModalCase {
  name: string;
  // Charge la page détail et la renvoie prête
  load: () => Promise<Page>;
  // Libellé du bouton de la page qui ouvre la modale
  opener: string;
  title: string;
  // Couples [libellé, sélecteur du champ]
  fields: [string, string][];
  // Premier champ, ou bouton d'annulation pour une confirmation destructive
  focus: Focus;
  // Bouton qui ferme la modale sans rien envoyer
  closer: string;
  // Envoie la requête de la modale ; renvoie la fonction qui la termine
  submit?: (page: Page) => () => void;
}

const OK = { status: 200, statusText: 'OK' };
const notificationsUrl = `${environment.apiUrl}/notifications`;

async function configure(component: Type<unknown>, path: string): Promise<HttpTestingController> {
  // Timers simulés : le header relance ses notifications toutes les 2 minutes
  vi.useFakeTimers();
  await TestBed.configureTestingModule({
    imports: [component],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([{ path, component }]),
    ],
  }).compileComponents();
  return TestBed.inject(HttpTestingController);
}

function teardown(httpMock: HttpTestingController): void {
  httpMock
    .match((r: HttpRequest<unknown>) => r.url === notificationsUrl)
    .forEach((r: TestRequest) => r.flush([]));
  httpMock.verify();
  vi.useRealTimers();
}

async function openPage(url: string, component: Type<unknown>): Promise<Page> {
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, component);
  harness.detectChanges();
  return {
    host: harness.routeNativeElement as HTMLElement,
    detect: () => harness.detectChanges(),
    // whenStable ne rend jamais la main avec les timers simulés
    settle: async () => {
      await vi.advanceTimersByTimeAsync(0);
      harness.detectChanges();
    },
  };
}

function buttonsLabeled(scope: ParentNode, label: string): HTMLButtonElement[] {
  return Array.from(scope.querySelectorAll<HTMLButtonElement>('button')).filter(
    (button: HTMLButtonElement) => button.textContent?.trim() === label,
  );
}

// La modale est affichée après le contenu de la page : son bouton est le dernier du libellé
function modalButton(page: Page, label: string): HTMLButtonElement {
  const button = buttonsLabeled(page.host, label).at(-1);
  expect(button, `bouton « ${label} » introuvable`).toBeDefined();
  return button!;
}

// Le titre est retrouvé par son texte : le test ne dépend pas des attributs ajoutés
function titleElement(page: Page, title: string): Element | null {
  const headings = Array.from(page.host.querySelectorAll('h1, h2, h3, h4'));
  return headings.find((h: Element) => h.textContent?.trim() === title) ?? null;
}

function fillField(page: Page, selector: string, value: string): void {
  const element = page.host.querySelector<HTMLInputElement>(selector);
  expect(element, `champ ${selector} introuvable`).not.toBeNull();
  element!.value = value;
  element!.dispatchEvent(new Event('input'));
  page.detect();
}

function submitForm(page: Page): void {
  page.host.querySelector('form')!.dispatchEvent(new Event('submit'));
  page.detect();
}

function pressEscape(page: Page): void {
  const target = page.host.querySelector('[role="dialog"]') ?? page.host;
  target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  page.detect();
}

// Ouvre la modale comme un utilisateur : le bouton a le focus, puis on clique dessus
async function openModal(c: ModalCase): Promise<{ page: Page; opener: HTMLButtonElement }> {
  const page = await c.load();
  const opener = buttonsLabeled(page.host, c.opener)[0];
  expect(opener, `bouton « ${c.opener} » introuvable`).toBeDefined();
  opener.focus();
  opener.click();
  page.detect();
  await page.settle();
  expect(titleElement(page, c.title), 'modale non ouverte').not.toBeNull();
  return { page, opener };
}

function defineDialogTests(cases: ModalCase[]): void {
  describe.each(cases)('the $name modal as a dialog', (c: ModalCase) => {
    it('has the dialog role around its title', async () => {
      const { page } = await openModal(c);

      const dialogs = page.host.querySelectorAll('[role="dialog"]');

      expect(dialogs).toHaveLength(1);
      expect(dialogs[0].contains(titleElement(page, c.title))).toBe(true);
    });

    it('is declared modal for assistive technologies', async () => {
      const { page } = await openModal(c);

      const dialog = page.host.querySelector('[role="dialog"]');

      expect(dialog?.getAttribute('aria-modal')).toBe('true');
    });

    it('is labelled by its visible title', async () => {
      const { page } = await openModal(c);

      const titleId = page.host.querySelector('[role="dialog"]')?.getAttribute('aria-labelledby');
      const labelled = titleId ? document.getElementById(titleId) : null;

      expect(titleId, 'aria-labelledby absent').toBeTruthy();
      expect(labelled?.textContent?.trim()).toBe(c.title);
      expect(document.querySelectorAll(`[id="${titleId}"]`)).toHaveLength(1);
    });
  });
}

function defineBehaviourTests(cases: ModalCase[]): void {
  describe.each(cases)('the $name modal', (c: ModalCase) => {
    // Une confirmation n'a aucun champ : il n'y a alors rien à relier
    if (c.fields.length > 0) {
      it.each(c.fields)(
        'links the label "%s" to its field',
        async (labelText: string, selector: string) => {
          const { page } = await openModal(c);

          const field = page.host.querySelector<HTMLElement>(selector);
          expect(field, `champ ${selector} introuvable`).not.toBeNull();
          const id = field!.id;
          expect(id, 'le champ n’a pas d’id').not.toBe('');
          const label = page.host.querySelector<HTMLLabelElement>(`label[for="${id}"]`);

          expect(label?.textContent?.trim()).toBe(labelText);
          expect(document.querySelectorAll(`[id="${id}"]`)).toHaveLength(1);
        },
      );
    }

    it('moves the focus inside when it opens', async () => {
      const { page } = await openModal(c);

      const target =
        'field' in c.focus
          ? page.host.querySelector<HTMLElement>(c.focus.field)
          : modalButton(page, c.focus.button);

      expect(target, 'élément à focaliser introuvable').not.toBeNull();
      expect(document.activeElement).toBe(target);
    });

    it('gives the focus back to the button that opened it when it closes', async () => {
      const { page, opener } = await openModal(c);

      // L'utilisateur ferme depuis le bouton d'annulation, qui a alors le focus
      const closer = modalButton(page, c.closer);
      closer.focus();
      closer.click();
      page.detect();
      await page.settle();

      expect(titleElement(page, c.title)).toBeNull();
      expect(document.activeElement).toBe(opener);
    });

    it('closes on Escape when nothing is being sent', async () => {
      const { page } = await openModal(c);

      pressEscape(page);
      await page.settle();

      expect(titleElement(page, c.title)).toBeNull();
    });

    it('ignores Escape while the request is pending and closes on Escape afterwards', async () => {
      const { page } = await openModal(c);

      const finish = c.submit!(page);
      pressEscape(page);
      const openWhilePending = titleElement(page, c.title) !== null;
      // La requête est terminée avant les assertions pour ne rien laisser d'ouvert
      finish();
      page.detect();
      pressEscape(page);
      await page.settle();

      expect(openWhilePending, 'Escape a fermé la modale pendant l’envoi').toBe(true);
      expect(titleElement(page, c.title)).toBeNull();
    });
  });
}

function defineAll(cases: ModalCase[]): void {
  defineDialogTests(cases);
  defineBehaviourTests(cases);
}

describe('Modal accessibility on the vehicle page', () => {
  const vehicleUrl = `${environment.apiUrl}/vehicles/42`;
  const reservationsUrl = `${environment.apiUrl}/reservations`;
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
  let httpMock: HttpTestingController;

  const isUpdate = (r: HttpRequest<unknown>) => r.method === 'PATCH' && r.url === vehicleUrl;
  const isDelete = (r: HttpRequest<unknown>) => r.method === 'DELETE' && r.url === vehicleUrl;
  const failRequest = (match: (r: HttpRequest<unknown>) => boolean) => () =>
    httpMock.expectOne(match).error(new ProgressEvent('error'));

  beforeEach(async () => {
    httpMock = await configure(DetailsVehicleComponent, 'vehicles/:id');
  });

  afterEach(() => teardown(httpMock));

  async function load(): Promise<Page> {
    const page = await openPage('/vehicles/42', DetailsVehicleComponent);
    httpMock
      .expectOne((r: HttpRequest<unknown>) => r.method === 'GET' && r.url === vehicleUrl)
      .flush(vehicle, OK);
    httpMock
      .match((r: HttpRequest<unknown>) => r.method === 'GET' && r.url === reservationsUrl)
      .forEach((r: TestRequest) => r.flush(emptyPage));
    page.detect();
    return page;
  }

  const cases: ModalCase[] = [
    {
      name: 'vehicle update',
      load,
      opener: 'Modifier',
      title: 'Modifier le véhicule',
      fields: [
        ['Marque', '[formControlName="brand"]'],
        ['Modèle', '[formControlName="model"]'],
        ['Immatriculation', '[formControlName="plateNumber"]'],
        ['Année', '[formControlName="year"]'],
        ['Kilométrage', '[formControlName="mileageKM"]'],
        ['Etat du véhicule', 'app-condition-select select'],
        ['Mise en service', '[formControlName="commissionedAt"]'],
      ],
      focus: { field: '[formControlName="brand"]' },
      closer: 'Annuler',
      submit: (page: Page) => {
        submitForm(page);
        return failRequest(isUpdate);
      },
    },
    {
      name: 'vehicle deletion',
      load,
      opener: 'Supprimer',
      title: 'Supprimer le véhicule',
      fields: [],
      focus: { button: 'Annuler' },
      closer: 'Annuler',
      submit: (page: Page) => {
        modalButton(page, 'Supprimer').click();
        page.detect();
        return failRequest(isDelete);
      },
    },
  ];

  defineAll(cases);
});

describe('Modal accessibility on the user page', () => {
  const userUrl = `${environment.apiUrl}/users/42`;
  const user = {
    id: '42',
    firstname: 'Jeanne',
    lastname: 'Martin',
    email: 'jeanne.martin@example.com',
    role: 'DRIVER',
    active: true,
    createdAt: '2022-01-01T00:00:00Z',
  };
  let httpMock: HttpTestingController;

  const isDelete = (r: HttpRequest<unknown>) => r.method === 'DELETE' && r.url === userUrl;
  const isUpdate = (r: HttpRequest<unknown>) => r.method === 'PATCH' && r.url === userUrl;

  beforeEach(async () => {
    httpMock = await configure(DetailsUserComponent, 'users/:id');
  });

  afterEach(() => teardown(httpMock));

  async function load(): Promise<Page> {
    const page = await openPage('/users/42', DetailsUserComponent);
    httpMock
      .expectOne((r: HttpRequest<unknown>) => r.method === 'GET' && r.url === userUrl)
      .flush(user, OK);
    page.detect();
    return page;
  }

  const cases: ModalCase[] = [
    {
      name: 'user update',
      load,
      opener: 'Modifier',
      title: "Modifier l'utilisateur",
      fields: [
        ['Prénom', '[formControlName="firstname"]'],
        ['Nom', '[formControlName="lastname"]'],
        ['Email', '[formControlName="email"]'],
        ['Rôle', '[formControlName="role"]'],
      ],
      focus: { field: '[formControlName="firstname"]' },
      closer: 'Annuler',
      submit: (page: Page) => {
        // Sans champ modifié, rien n'est envoyé : on change le prénom avant de soumettre
        fillField(page, '[formControlName="firstname"]', 'Jeanne-Marie');
        submitForm(page);
        return () => httpMock.expectOne(isUpdate).error(new ProgressEvent('error'));
      },
    },
    {
      name: 'user deletion',
      load,
      opener: 'Supprimer',
      title: "Supprimer l'utilisateur",
      fields: [],
      focus: { button: 'Annuler' },
      closer: 'Annuler',
      submit: (page: Page) => {
        modalButton(page, 'Supprimer').click();
        page.detect();
        return () => httpMock.expectOne(isDelete).error(new ProgressEvent('error'));
      },
    },
  ];

  defineAll(cases);
});

describe('Modal accessibility on the reservation page', () => {
  const reservationUrl = `${environment.apiUrl}/reservations/42`;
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
  let httpMock: HttpTestingController;

  const isPost = (action: string) => (r: HttpRequest<unknown>) =>
    r.method === 'POST' && r.url === `${reservationUrl}/${action}`;
  const failRequest = (match: (r: HttpRequest<unknown>) => boolean) => () =>
    httpMock.expectOne(match).error(new ProgressEvent('error'));

  beforeEach(async () => {
    httpMock = await configure(DetailsReservationComponent, 'reservations/:id');
  });

  afterEach(() => teardown(httpMock));

  async function load(status: string, overrides: object = {}): Promise<Page> {
    const page = await openPage('/reservations/42', DetailsReservationComponent);
    httpMock
      .expectOne((r: HttpRequest<unknown>) => r.method === 'GET' && r.url === reservationUrl)
      .flush({ ...reservation, status, ...overrides }, OK);
    page.detect();
    return page;
  }

  const beforeHandover = { mileageStart: null, handedOverAt: null };

  const cases: ModalCase[] = [
    {
      name: 'key handover',
      load: () => load('AWAITING_HANDOVER', beforeHandover),
      opener: 'Remettre les clés',
      title: 'Remettre les clés',
      fields: [['Kilométrage au départ', '[formControlName="mileageStart"]']],
      focus: { field: '[formControlName="mileageStart"]' },
      closer: 'Annuler',
      submit: (page: Page) => {
        fillField(page, '[formControlName="mileageStart"]', '1200');
        submitForm(page);
        return failRequest(isPost('handover'));
      },
    },
    {
      name: 'return',
      load: () => load('IN_PROGRESS'),
      opener: 'Clôturer la réservation',
      title: 'Clôturer la réservation',
      fields: [
        ['État du véhicule', 'app-condition-select select'],
        ['Kilométrage retour', '[formControlName="mileageEnd"]'],
        ['Dommage signalé', '[formControlName="damageReported"]'],
        ['Détails dommages', '[formControlName="damageDetails"]'],
        ['Remarques après', '[formControlName="notesAfter"]'],
      ],
      focus: { field: 'app-condition-select select' },
      closer: 'Annuler',
      submit: (page: Page) => {
        const select = page.host.querySelector<HTMLSelectElement>('app-condition-select select')!;
        select.value = 'GOOD';
        select.dispatchEvent(new Event('change'));
        fillField(page, '[formControlName="mileageEnd"]', '1500');
        submitForm(page);
        return failRequest(isPost('return'));
      },
    },
    {
      // Le bouton d'annulation de cette confirmation s'appelle « Retour »
      name: 'cancellation',
      load: () => load('UPCOMING', beforeHandover),
      opener: 'Annuler la réservation',
      title: 'Annuler la réservation',
      fields: [],
      focus: { button: 'Retour' },
      closer: 'Retour',
      submit: (page: Page) => {
        modalButton(page, "Confirmer l'annulation").click();
        page.detect();
        return failRequest(isPost('cancel'));
      },
    },
  ];

  defineAll(cases);
});

describe('Modal accessibility on the sessions page', () => {
  const sessionsUrl = `${environment.apiUrl}/auth/sessions`;
  const sessions = [
    {
      id: 's-current',
      user_agent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36',
      ip: '203.0.113.10',
      signed_in_at: '2026-12-05T10:30:00Z',
      last_active_at: '2026-12-09T08:00:00Z',
      current: true,
    },
    {
      id: 's-phone',
      user_agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Safari/604.1',
      ip: '198.51.100.23',
      signed_in_at: '2026-12-01T18:05:00Z',
      last_active_at: '2026-12-08T21:10:00Z',
      current: false,
    },
  ];
  let httpMock: HttpTestingController;

  const isRevokeOthers = (r: HttpRequest<unknown>) =>
    r.method === 'DELETE' && r.url === sessionsUrl;

  beforeEach(async () => {
    httpMock = await configure(SessionsComponent, 'profile/sessions');
  });

  afterEach(() => teardown(httpMock));

  async function load(): Promise<Page> {
    const page = await openPage('/profile/sessions', SessionsComponent);
    httpMock
      .expectOne((r: HttpRequest<unknown>) => r.method === 'GET' && r.url === sessionsUrl)
      .flush(sessions, OK);
    page.detect();
    return page;
  }

  const cases: ModalCase[] = [
    {
      name: 'sessions',
      load,
      opener: 'Déconnecter les autres appareils',
      title: 'Déconnecter les autres appareils',
      fields: [],
      focus: { button: 'Annuler' },
      closer: 'Annuler',
      submit: (page: Page) => {
        modalButton(page, 'Confirmer').click();
        page.detect();
        return () => httpMock.expectOne(isRevokeOthers).error(new ProgressEvent('error'));
      },
    },
  ];

  defineAll(cases);
});
