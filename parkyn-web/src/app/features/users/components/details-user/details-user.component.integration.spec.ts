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
import { HANDLED_STATUSES } from '../../../../core/interceptors/error-handling';
import { ErrorInterceptor } from '../../../../core/interceptors/error.interceptor';
import { ToastService } from '../../../../core/services/toast.service';
import { DetailsUserComponent } from './details-user.component';

// Page d'arrivée vide : la liste réelle ferait ses propres appels HTTP
@Component({ selector: 'app-users-stub', template: '' })
class UsersStubComponent {}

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
        provideRouter([
          { path: 'users', component: UsersStubComponent },
          { path: 'users/:id', component: DetailsUserComponent },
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

    // Le lecteur d'écran est dirigé vers le titre de la page affichée en place
    it.each([403, 404])('focuses the not-found title on a %i', async (status: number) => {
      await open();

      answerUser(status);
      // Timers simulés : on laisse passer les tâches en attente sans attendre la stabilité
      await vi.advanceTimersByTimeAsync(0);
      harness.detectChanges();

      const title = byId('not-found')?.querySelector('h1');
      expect(title).toBeTruthy();
      expect(document.activeElement).toBe(title);
    });

    it.each([403, 404])('links back to the users list on a %i', async (status: number) => {
      await open();

      answerUser(status);

      const link = byId('not-found')?.querySelector<HTMLAnchorElement>(
        'a[data-testid="not-found-back"]',
      );
      expect(link).toBeTruthy();
      expect(link!.getAttribute('href')).toBe('/users');
      expect(link!.textContent?.trim()).toBe('Retour aux utilisateurs');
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

  const isDelete = (r: HttpRequest<unknown>) => r.method === 'DELETE' && r.url === userUrl;
  const OK = { status: 200, statusText: 'OK' };
  // Même texte pour 403 et 404 : un refus ne révèle pas sa cause
  const ACTION_DENIED_TEXT = 'Action impossible : élément introuvable ou accès refusé.';
  const ACTION_CONFLICT_TEXT = "Cette action est impossible dans l'état actuel de l'utilisateur.";

  // Ouvre la page et affiche l'utilisateur chargé
  async function openLoaded(): Promise<void> {
    await open();
    httpMock.expectOne(isUser).flush(user, OK);
    closeSideRequests();
  }

  // Laisse le routeur terminer une éventuelle redirection
  async function settle(): Promise<void> {
    // whenStable ne rend jamais la main avec les timers simulés : on laisse la navigation se terminer
    await vi.advanceTimersByTimeAsync(0);
    harness.detectChanges();
  }

  // Referme les rechargements éventuels de l'utilisateur et renvoie leur nombre
  function closeReloads(): number {
    const reloads = httpMock.match(isUser);
    reloads.forEach((reload: TestRequest) => reload.flush(user, OK));
    closeSideRequests();
    return reloads.length;
  }

  async function answerDelete(body: object | string | null, status: number): Promise<void> {
    const request = httpMock.expectOne(isDelete);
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

  // La modale de suppression est retrouvée par son titre
  function deleteModal(): HTMLElement | null {
    const title = Array.from(host.querySelectorAll('h3')).find(
      (h: Element) => h.textContent?.trim() === "Supprimer l'utilisateur",
    );
    return title?.parentElement ?? null;
  }

  async function startDelete(): Promise<void> {
    await openLoaded();
    clickButton('Supprimer');
    expect(deleteModal(), 'modale de suppression introuvable').not.toBeNull();
  }

  function confirmDelete(): void {
    clickButton('Supprimer', deleteModal()!);
  }

  describe('the actions while the user is loading', () => {
    // Les actions n'ont de sens que sur un utilisateur chargé
    it('offers no action until the user is loaded', async () => {
      await open();

      const actionsWhileLoading = visibleActions();
      answerUser(200);

      expect(actionsWhileLoading).toEqual([]);
    });
  });

  describe('deleting the user', () => {
    it('sends a DELETE, goes back to the users list and shows no toast on a 204', async () => {
      await startDelete();
      confirmDelete();

      await answerDelete(null, 204);
      const reloads = closeReloads();

      expect(router.url).toBe('/users');
      expect(toasts()).toEqual([]);
      expect(reloads).toBe(0);
    });

    // 403 et 409 : la page reste affichée, un seul toast d'action, la modale se ferme
    it.each<[number, string]>([
      [403, ACTION_DENIED_TEXT],
      [409, ACTION_CONFLICT_TEXT],
    ])(
      'shows one action toast, keeps the page and closes the modal on a %i',
      async (status: number, text: string) => {
        await startDelete();
        confirmDelete();

        await answerDelete('Detail from the API', status);
        const reloads = closeReloads();

        expect(toasts()).toEqual([text]);
        expect(router.url).toBe('/users/42');
        expect(host.textContent).toContain('Jeanne Martin');
        expect(host.textContent).not.toContain('Detail from the API');
        expect(deleteModal()).toBeNull();
        expect(reloads).toBe(0);
      },
    );

    // L'utilisateur n'existe plus ou n'est pas accessible : toast puis retour à la liste
    it('shows one action toast then goes back to the users list on a 404', async () => {
      await startDelete();
      confirmDelete();

      await answerDelete('Detail from the API', 404);
      const reloads = closeReloads();

      expect(toasts()).toEqual([ACTION_DENIED_TEXT]);
      expect(router.url).toBe('/users');
      expect(reloads).toBe(0);
    });

    // 0 et 5xx : seul le toast de l'intercepteur, la page reste en place
    it.each<[number, string]>([
      [500, 'Erreur serveur interne'],
      [0, 'Serveur injoignable'],
    ])(
      'shows only the interceptor toast and keeps the page on a %i',
      async (status: number, message: string) => {
        await startDelete();
        confirmDelete();

        await answerDelete('SQL boom', status);
        const reloads = closeReloads();

        expect(toasts()).toEqual([message]);
        expect(router.url).toBe('/users/42');
        expect(host.textContent).toContain('Jeanne Martin');
        expect(host.textContent).not.toContain('SQL boom');
        expect(reloads).toBe(0);
      },
    );

    it('disables the confirm button while the request is pending', async () => {
      await startDelete();

      confirmDelete();
      const confirm = deleteModal() ? findButton('Supprimer', deleteModal()!) : undefined;
      const disabledWhilePending = confirm?.disabled;
      // La requête est refermée avant l'assertion pour ne rien laisser d'ouvert
      httpMock
        .match(isDelete)
        .forEach((r: TestRequest) => r.flush(null, { status: 204, statusText: 'No Content' }));
      closeReloads();

      expect(disabledWhilePending).toBe(true);
    });

    it('sends the request only once when the confirm button is clicked twice', async () => {
      await startDelete();

      const confirm = findButton('Supprimer', deleteModal()!);
      expect(confirm, 'bouton de confirmation introuvable').toBeDefined();
      confirm!.click();
      confirm!.click();
      harness.detectChanges();

      // Les requêtes sont refermées avant l'assertion pour ne rien laisser d'ouvert
      const requests = httpMock.match(isDelete);
      requests.forEach((r: TestRequest) =>
        r.flush(null, { status: 204, statusText: 'No Content' }),
      );
      closeReloads();
      expect(requests).toHaveLength(1);
    });

    it.each([204, 403, 404, 409, 500, 0])(
      'writes nothing to the console when the deletion ends with %i',
      async (status: number) => {
        await startDelete();
        confirmDelete();

        await answerDelete(null, status);
        closeReloads();

        expect(consoleError).not.toHaveBeenCalled();
      },
    );
  });

  const isUpdate = (r: HttpRequest<unknown>) => r.method === 'PATCH' && r.url === userUrl;
  const UPDATE_ALERT_TEXT = "Les informations de l'utilisateur n'ont pas pu être validées.";
  const UPDATE_CONFLICT_TEXT =
    "Cette modification est impossible dans l'état actuel de l'utilisateur.";
  const EMAIL_INVALID_TEXT = "Le format de l'adresse email est invalide.";

  describe('the update modal', () => {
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

    function blur(name: string): void {
      control(name)!.dispatchEvent(new Event('blur'));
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

    function modalAlert(): HTMLElement | null {
      return host.querySelector<HTMLElement>('[data-testid="modal-alert"]');
    }

    function submitUpdate(): void {
      host.querySelector('form')!.dispatchEvent(new Event('submit'));
      harness.detectChanges();
    }

    async function answerUpdate(body: object | string | null, status: number): Promise<void> {
      const request = httpMock.expectOne(isUpdate);
      if (status === 0) {
        request.error(new ProgressEvent('error'));
      } else {
        request.flush(body, { status, statusText: 'Status' });
      }
      harness.detectChanges();
      await settle();
    }

    async function openUpdateModal(): Promise<void> {
      await openLoaded();
      clickButton('Modifier');
      expect(updateModalOpen(), 'modale de modification introuvable').toBe(true);
    }

    // Referme toute requête de modification partie, pour ne rien laisser d'ouvert
    function closeUpdates(): number {
      const updates = httpMock.match(isUpdate);
      updates.forEach((update: TestRequest) => update.flush(user, OK));
      closeReloads();
      return updates.length;
    }

    it('opens without error and prefills the first name, last name, email and role', async () => {
      await openLoaded();

      expect(() => clickButton('Modifier')).not.toThrow();

      expect(updateModalOpen()).toBe(true);
      expect(control('firstname')!.value).toBe('Jeanne');
      expect(control('lastname')!.value).toBe('Martin');
      expect(control('email')!.value).toBe('jeanne.martin@example.com');
      expect(control('role')!.value).toBe('DRIVER');
      expect(closeUpdates()).toBe(0);
    });

    it('offers no password field and no eye button', async () => {
      await openUpdateModal();

      const form = host.querySelector('form')!;
      const buttons = Array.from(form.querySelectorAll('button')).map((button: HTMLButtonElement) =>
        button.textContent?.trim(),
      );

      expect(control('password')).toBeNull();
      expect(control('confirmPassword')).toBeNull();
      expect(form.querySelector('input[type="password"]')).toBeNull();
      expect(form.textContent).not.toMatch(/mot de passe/i);
      expect(buttons).toEqual(['Annuler', 'Enregistrer']);
    });

    it('labels the role field "Rôle" and links the label to the field', async () => {
      await openUpdateModal();

      const field = control('role')!;
      const label = host.querySelector<HTMLLabelElement>(`label[for="${field.id}"]`);

      expect(field.id).not.toBe('');
      expect(label?.textContent?.trim()).toBe('Rôle');
      expect(document.querySelectorAll(`[id="${field.id}"]`)).toHaveLength(1);
    });

    it('sends only the modified field in the PATCH body', async () => {
      await openUpdateModal();
      fill('lastname', 'Durand');

      submitUpdate();
      const request = httpMock.expectOne(isUpdate);
      const sent = { method: request.request.method, body: request.request.body };
      request.flush({ ...user, lastname: 'Durand' }, OK);
      closeReloads();

      expect(sent).toEqual({ method: 'PATCH', body: { lastname: 'Durand' } });
    });

    // Rien à enregistrer : la modale se ferme sans requête ni toast
    it('sends nothing and closes the modal when no field was modified', async () => {
      await openUpdateModal();

      submitUpdate();
      const sent = closeUpdates();

      expect(sent).toBe(0);
      expect(updateModalOpen()).toBe(false);
      expect(toasts()).toEqual([]);
    });

    it('closes the modal and shows the values returned by the server without toast nor reload', async () => {
      await openUpdateModal();
      fill('lastname', 'durand');

      submitUpdate();
      await answerUpdate({ ...user, lastname: 'Durand' }, 200);
      const reloads = closeReloads();

      expect(updateModalOpen()).toBe(false);
      expect(host.textContent).toContain('Jeanne Durand');
      expect(host.textContent).not.toContain('Martin');
      expect(toasts()).toEqual([]);
      expect(reloads).toBe(0);
    });

    it('disables the submit button while the request is pending', async () => {
      await openUpdateModal();
      fill('lastname', 'Durand');

      submitUpdate();
      const disabledWhilePending = modalSubmitButton().disabled;
      closeUpdates();

      expect(disabledWhilePending).toBe(true);
    });

    it('sends the request only once when the form is submitted twice', async () => {
      await openUpdateModal();
      fill('lastname', 'Durand');

      const form = host.querySelector('form')!;
      form.dispatchEvent(new Event('submit'));
      form.dispatchEvent(new Event('submit'));
      harness.detectChanges();

      expect(closeUpdates()).toBe(1);
    });

    it('shows the server message under the email, keeps the modal open and shows no toast on a 400 with field errors', async () => {
      await openUpdateModal();
      fill('email', 'nouveau@example.com');
      submitUpdate();

      await answerUpdate({ errors: { email: [EMAIL_INVALID_TEXT] } }, 400);
      const reloads = closeReloads();

      expect(errorsOf('email')).toEqual([EMAIL_INVALID_TEXT]);
      expect(control('email')!.getAttribute('aria-invalid')).toBe('true');
      expect(control('lastname')!.getAttribute('aria-invalid')).not.toBe('true');
      expect(modalAlert()).toBeNull();
      expect(updateModalOpen()).toBe(true);
      expect(toasts()).toEqual([]);
      expect(modalSubmitButton().disabled).toBe(false);
      expect(reloads).toBe(0);
    });

    // Corps illisible ou texte brut : alerte en haut de la modale, jamais le corps de l'API
    it.each<[string, object | string | null]>([
      ['empty body', null],
      ['unexpected object', { unexpected: true }],
      ['plain text', 'Cannot deserialize value of type User'],
    ])(
      'shows the action alert at the top of the modal on a 400 with an unreadable body (%s)',
      async (_label: string, body: object | string | null) => {
        await openUpdateModal();
        fill('email', 'nouveau@example.com');
        submitUpdate();

        await answerUpdate(body, 400);
        closeReloads();

        expect(modalAlert()?.textContent?.trim()).toBe(UPDATE_ALERT_TEXT);
        if (typeof body === 'string') {
          expect(host.textContent).not.toContain(body);
        }
        expect(host.querySelectorAll('[id$="-error"]')).toHaveLength(0);
        expect(updateModalOpen()).toBe(true);
        expect(toasts()).toEqual([]);
        expect(modalSubmitButton().disabled).toBe(false);
      },
    );

    it('clears the message of a field as soon as it is modified and keeps the others', async () => {
      await openUpdateModal();
      fill('email', 'nouveau@example.com');
      fill('lastname', 'Durand');
      submitUpdate();
      await answerUpdate(
        { errors: { email: [EMAIL_INVALID_TEXT], lastname: ['Le nom est invalide.'] } },
        400,
      );
      closeReloads();
      expect(errorsOf('email')).toEqual([EMAIL_INVALID_TEXT]);

      fill('email', 'autre@example.com');

      expect(errorsOf('email')).toEqual([]);
      expect(control('email')!.getAttribute('aria-invalid')).not.toBe('true');
      expect(control('email')!.getAttribute('aria-describedby')).toBeNull();
      expect(errorsOf('lastname')).toEqual(['Le nom est invalide.']);
    });

    // Prénom et nom sont obligatoires : message en ligne, aucune requête
    it.each<[string, string]>([
      ['firstname', 'Le prénom est obligatoire.'],
      ['lastname', 'Le nom est obligatoire.'],
    ])(
      'shows a required message and sends nothing when the %s is emptied',
      async (name: string, message: string) => {
        await openUpdateModal();
        fill(name, '');
        blur(name);

        submitUpdate();
        const sent = closeUpdates();

        expect(errorsOf(name)).toEqual([message]);
        expect(sent).toBe(0);
      },
    );

    // 403 : un seul toast, la modale se ferme, la page reste affichée
    it('shows one action toast, closes the modal and keeps the page on a 403', async () => {
      await openUpdateModal();
      fill('lastname', 'Durand');
      submitUpdate();

      await answerUpdate('Detail from the API', 403);
      const reloads = closeReloads();

      expect(toasts()).toEqual([ACTION_DENIED_TEXT]);
      expect(updateModalOpen()).toBe(false);
      expect(router.url).toBe('/users/42');
      expect(host.textContent).toContain('Jeanne Martin');
      expect(host.textContent).not.toContain('Detail from the API');
      expect(reloads).toBe(0);
    });

    it('shows one action toast then goes back to the users list on a 404', async () => {
      await openUpdateModal();
      fill('lastname', 'Durand');
      submitUpdate();

      await answerUpdate('Detail from the API', 404);
      const reloads = closeReloads();

      expect(toasts()).toEqual([ACTION_DENIED_TEXT]);
      expect(router.url).toBe('/users');
      expect(reloads).toBe(0);
    });

    // 409 : toast neutre qui ne dit pas la cause, la modale reste ouverte avec les saisies
    it('shows the neutral conflict toast and keeps the modal open with the typed values on a 409', async () => {
      await openUpdateModal();
      fill('lastname', 'Durand');
      fill('email', 'nouveau@example.com');
      submitUpdate();

      await answerUpdate('Last admin cannot be changed', 409);
      closeReloads();

      expect(toasts()).toEqual([UPDATE_CONFLICT_TEXT]);
      expect(updateModalOpen()).toBe(true);
      expect(control('lastname')!.value).toBe('Durand');
      expect(control('email')!.value).toBe('nouveau@example.com');
      expect(host.textContent).not.toContain('Last admin');
      expect(modalSubmitButton().disabled).toBe(false);
    });

    // 0 et 5xx : seul le toast de l'intercepteur, la modale reste ouverte pour réessayer
    it.each<[number, string]>([
      [500, 'Erreur serveur interne'],
      [0, 'Serveur injoignable'],
    ])(
      'keeps the modal open with the typed values and shows only the interceptor toast on a %i',
      async (status: number, message: string) => {
        await openUpdateModal();
        fill('lastname', 'Durand');
        submitUpdate();

        await answerUpdate('SQL boom', status);
        closeReloads();

        expect(toasts()).toEqual([message]);
        expect(updateModalOpen()).toBe(true);
        expect(control('lastname')!.value).toBe('Durand');
        expect(modalAlert()).toBeNull();
        expect(host.querySelectorAll('[id$="-error"]')).toHaveLength(0);
        expect(host.textContent).not.toContain('SQL boom');
        expect(modalSubmitButton().disabled).toBe(false);
      },
    );

    it('reopens without the errors of the previous attempt', async () => {
      await openUpdateModal();
      fill('email', 'nouveau@example.com');
      submitUpdate();
      await answerUpdate(
        { errors: { email: [EMAIL_INVALID_TEXT], _global: ['Autre souci.'] } },
        400,
      );
      closeReloads();
      expect(errorsOf('email')).toEqual([EMAIL_INVALID_TEXT]);
      expect(modalAlert()).not.toBeNull();

      clickButton('Annuler');
      expect(updateModalOpen()).toBe(false);
      clickButton('Modifier');

      expect(updateModalOpen()).toBe(true);
      expect(errorsOf('email')).toEqual([]);
      expect(control('email')!.getAttribute('aria-invalid')).not.toBe('true');
      expect(control('email')!.value).toBe('jeanne.martin@example.com');
      expect(modalAlert()).toBeNull();
    });

    it('declares 400, 403, 404 and 409 as handled on the PATCH request', async () => {
      await openUpdateModal();
      fill('lastname', 'Durand');

      submitUpdate();
      const request = httpMock.expectOne(isUpdate);
      const handled = request.request.context.get(HANDLED_STATUSES);
      request.flush({ ...user, lastname: 'Durand' }, OK);
      closeReloads();

      for (const status of [400, 403, 404, 409]) {
        expect(handled).toContain(status);
      }
    });
  });
});
