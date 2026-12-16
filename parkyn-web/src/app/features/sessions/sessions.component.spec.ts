import { HttpRequest, provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { environment } from '../../../environments/environment';
import { environment as productionEnvironment } from '../../../environments/environment.prod';
import { APP_ENVIRONMENT } from '../../core/config/app-environment';
import { WRITE_DENIED_MESSAGE } from '../../core/errors/http-error-messages';
import { ErrorInterceptor } from '../../core/interceptors/error.interceptor';
import { Session } from '../../core/services/sessions.service';
import { ToastService } from '../../core/services/toast.service';
import { SessionsComponent } from './sessions.component';

const WINDOWS_CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
const ANDROID_SAMSUNG =
  'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36';

const currentSession: Session = {
  id: 's-current',
  user_agent: WINDOWS_CHROME,
  ip: '203.0.113.10',
  signed_in_at: '2026-12-05T10:30:00Z',
  last_active_at: '2026-12-09T08:00:00Z',
  current: true,
};
const phoneSession: Session = {
  id: 's-phone',
  user_agent: IPHONE_SAFARI,
  ip: '198.51.100.23',
  signed_in_at: '2026-12-01T18:05:00Z',
  last_active_at: '2026-12-08T21:10:00Z',
  current: false,
};
const androidSession: Session = {
  id: 's-android',
  user_agent: ANDROID_SAMSUNG,
  ip: '192.0.2.77',
  signed_in_at: '2026-11-28T07:45:00Z',
  last_active_at: '2026-12-03T12:00:00Z',
  current: false,
};
const ALL_SESSIONS = [currentSession, phoneSession, androidSession];

const CURRENT_LABEL = 'Windows · Chrome';
const PHONE_LABEL = 'iOS · iPhone · Safari';
const ANDROID_LABEL = 'Android · Samsung Internet';
const LOAD_ERROR = 'Impossible de charger vos sessions.';
const REVOKE_OTHERS_LABEL = 'Déconnecter les autres appareils';
const OTHERS_NOTICE =
  "Ces appareils perdront leur accès à l'expiration de leur session en cours (15 minutes au plus).";

// Date affichée « dd/MM/yyyy à HH:mm » dans le fuseau de l'utilisateur
function formatSignedIn(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number): string => String(n).padStart(2, '0');
  const day = `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
  return `${day} à ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// Une action de confirmation : comment l'ouvrir, quelle requête elle envoie, ce que la liste devient
interface Scenario {
  start: () => Promise<HTMLButtonElement>;
  isDelete: (r: HttpRequest<unknown>) => boolean;
  listAfter: Session[];
  // Appareils qui ne doivent plus apparaître dans la liste rechargée
  removedLabels: string[];
}

describe('SessionsComponent', () => {
  const sessionsUrl = `${environment.apiUrl}/auth/sessions`;
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const OK = { status: 200, statusText: 'OK' };
  const NO_CONTENT = { status: 204, statusText: 'No Content' };
  let httpMock: HttpTestingController;
  let show: ReturnType<typeof vi.spyOn>;
  let harness: RouterTestingHarness;
  let host: HTMLElement;
  // Lu à la création du composant : vrai simule la version de production
  let isProduction: boolean;

  const isList = (r: HttpRequest<unknown>) => r.method === 'GET' && r.url === sessionsUrl;
  const isAnyDelete = (r: HttpRequest<unknown>) => r.method === 'DELETE';
  const isRevokeOne = (id: string) => (r: HttpRequest<unknown>) =>
    r.method === 'DELETE' && r.url === `${sessionsUrl}/${id}`;
  const isRevokeOthers = (r: HttpRequest<unknown>) =>
    r.method === 'DELETE' && r.url === sessionsUrl;

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    isProduction = false;
    localStorage.clear();
    sessionStorage.clear();
    await TestBed.configureTestingModule({
      imports: [SessionsComponent],
      providers: [
        provideHttpClient(withInterceptors([ErrorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([{ path: 'profile/sessions', component: SessionsComponent }]),
        {
          provide: APP_ENVIRONMENT,
          useFactory: () => ({ ...environment, production: isProduction }),
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    show = vi.spyOn(TestBed.inject(ToastService), 'show');
  });

  afterEach(() => {
    httpMock
      .match((r: HttpRequest<unknown>) => r.url === notificationsUrl)
      .forEach((r: TestRequest) => r.flush([]));
    httpMock.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  // whenStable ne rend jamais la main avec les timers simulés : on laisse passer les tâches
  async function settle(): Promise<void> {
    await vi.advanceTimersByTimeAsync(0);
    harness.detectChanges();
  }

  // Referme le chargement de la liste : un tableau le réussit, un nombre le fait échouer
  function answerList(outcome: Session[] | number): void {
    const requests = httpMock.match(isList);
    expect(requests, 'GET /auth/sessions non envoyé exactement une fois').toHaveLength(1);
    if (Array.isArray(outcome)) requests[0].flush(outcome, OK);
    else requests[0].flush('SQL boom', { status: outcome, statusText: 'Status' });
  }

  async function open(outcome: Session[] | number = ALL_SESSIONS): Promise<void> {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/profile/sessions', SessionsComponent);
    harness.detectChanges();
    host = harness.routeNativeElement as HTMLElement;
    answerList(outcome);
    await settle();
  }

  function textOf(element: Element): string {
    return element.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  }

  function cards(): HTMLElement[] {
    return Array.from(host.querySelectorAll<HTMLElement>('[data-testid="session-card"]'));
  }

  function cardWith(label: string): HTMLElement | undefined {
    return cards().find((card: HTMLElement) => textOf(card).includes(label));
  }

  // Libellés des appareils dans l'ordre d'affichage (le premier paragraphe de chaque carte)
  function deviceLabels(): string[] {
    return cards().map((card: HTMLElement) => textOf(card.querySelector('p') ?? card));
  }

  function findButton(label: string, scope: ParentNode = host): HTMLButtonElement | undefined {
    return Array.from(scope.querySelectorAll<HTMLButtonElement>('button')).find(
      (button: HTMLButtonElement) => button.textContent?.trim() === label,
    );
  }

  function dialog(): HTMLElement | null {
    return host.querySelector<HTMLElement>('[role="dialog"]');
  }

  function toasts(): unknown[] {
    return show.mock.calls.map((call: unknown[]) => call[0]);
  }

  function pressEscape(): void {
    const target = dialog() ?? host;
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    harness.detectChanges();
  }

  // Clique comme un utilisateur : le bouton a le focus, puis la modale s'ouvre
  async function clickOpener(opener: HTMLButtonElement | undefined): Promise<HTMLButtonElement> {
    expect(opener, "bouton d'ouverture introuvable").toBeDefined();
    opener!.focus();
    opener!.click();
    harness.detectChanges();
    await settle();
    expect(dialog(), 'modale non ouverte').not.toBeNull();
    return opener!;
  }

  async function startRevokeOne(): Promise<HTMLButtonElement> {
    await open();
    expect(cards(), 'les cartes ne sont pas affichées').toHaveLength(3);
    return clickOpener(findButton('Déconnecter', cardWith(PHONE_LABEL) ?? host));
  }

  async function startRevokeOthers(): Promise<HTMLButtonElement> {
    await open();
    expect(cards(), 'les cartes ne sont pas affichées').toHaveLength(3);
    return clickOpener(findButton(REVOKE_OTHERS_LABEL));
  }

  const revokeOne: Scenario = {
    start: startRevokeOne,
    isDelete: isRevokeOne(phoneSession.id),
    listAfter: [currentSession, androidSession],
    removedLabels: [PHONE_LABEL],
  };
  const revokeOthers: Scenario = {
    start: startRevokeOthers,
    isDelete: isRevokeOthers,
    listAfter: [currentSession],
    removedLabels: [PHONE_LABEL, ANDROID_LABEL],
  };
  const scenarios: [string, Scenario][] = [
    ['one session', revokeOne],
    ['the other sessions', revokeOthers],
  ];

  function confirm(): void {
    const button = findButton('Confirmer', dialog() ?? host);
    expect(button, 'bouton « Confirmer » introuvable').toBeDefined();
    button!.click();
    harness.detectChanges();
  }

  // Referme la révocation : 204 la réussit, un autre statut la fait échouer
  function answerDelete(match: (r: HttpRequest<unknown>) => boolean, status: number): void {
    const requests = httpMock.match(match);
    expect(requests, 'DELETE non envoyé exactement une fois').toHaveLength(1);
    if (status === 204) requests[0].flush(null, NO_CONTENT);
    else requests[0].flush('SQL boom', { status, statusText: 'Status' });
    harness.detectChanges();
  }

  describe('the session cards', () => {
    it('shows one card per session with a readable device and the sign-in date', async () => {
      await open();

      expect(cards()).toHaveLength(3);
      for (const [label, session] of [
        [CURRENT_LABEL, currentSession],
        [PHONE_LABEL, phoneSession],
        [ANDROID_LABEL, androidSession],
      ] as [string, Session][]) {
        const card = cardWith(label);
        expect(card, `carte « ${label} » introuvable`).toBeDefined();
        expect(textOf(card!)).toContain(`Connecté le ${formatSignedIn(session.signed_in_at)}`);
      }
    });

    it('shows the This device badge on the current session only', async () => {
      await open();

      const badged = cards().filter((card: HTMLElement) => textOf(card).includes('Cet appareil'));

      expect(cards()).toHaveLength(3);
      expect(badged).toHaveLength(1);
      expect(textOf(badged[0])).toContain(CURRENT_LABEL);
      expect(textOf(host).match(/Cet appareil/g)).toHaveLength(1);
    });

    it('shows no button on the current device and one Déconnecter button on each other', async () => {
      await open();

      const current = cardWith(CURRENT_LABEL);
      expect(cards()).toHaveLength(3);
      expect(current, 'carte courante introuvable').toBeDefined();
      expect(current!.querySelectorAll('button')).toHaveLength(0);
      for (const label of [PHONE_LABEL, ANDROID_LABEL]) {
        const card = cardWith(label)!;
        const buttons = Array.from(card.querySelectorAll('button')).map(textOf);
        expect(buttons).toEqual(['Déconnecter']);
      }
    });

    it('shows the IP of each session outside production', async () => {
      await open();

      expect(cards()).toHaveLength(3);
      expect(textOf(cardWith(CURRENT_LABEL)!)).toContain(currentSession.ip);
      expect(textOf(cardWith(PHONE_LABEL)!)).toContain(phoneSession.ip);
      expect(textOf(cardWith(ANDROID_LABEL)!)).toContain(androidSession.ip);
    });

    // La carte est vérifiée d'abord : sans elle, l'absence d'IP ne prouverait rien
    it('shows no IP anywhere in the page in production', async () => {
      isProduction = true;

      await open();

      expect(cards()).toHaveLength(3);
      for (const session of ALL_SESSIONS) {
        // Texte, title, aria-label et tout autre attribut : le HTML entier est inspecté
        expect(host.innerHTML).not.toContain(session.ip);
        expect(textOf(host)).not.toContain(session.ip);
      }
    });

    it('declares the production environment as production', () => {
      expect(productionEnvironment.production).toBe(true);
    });

    // L'user agent vient du client : jamais interprété comme du HTML
    it('renders a hostile user agent as plain text and never as markup', async () => {
      await open([{ ...currentSession, user_agent: '<img src=x onerror=alert(1)>' }]);

      expect(cards()).toHaveLength(1);
      expect(textOf(cards()[0])).toContain('Appareil inconnu');
      expect(cards()[0].querySelector('img, script, [onerror]')).toBeNull();
      expect(host.querySelector('img[src="x"], [onerror]')).toBeNull();
    });
  });

  describe('the order of the cards', () => {
    // Objets neufs à chaque appel ; la dernière connexion et la dernière activité divergent
    function freshSessions(): { current: Session; phone: Session; android: Session } {
      return {
        current: { ...currentSession, last_active_at: '2026-12-06T08:00:00Z' },
        phone: { ...phoneSession, last_active_at: '2026-12-02T09:00:00Z' },
        android: { ...androidSession, last_active_at: '2026-12-09T12:00:00Z' },
      };
    }

    it('puts the current device first even when the API returns it last', async () => {
      const { current, phone, android } = freshSessions();

      await open([phone, android, current]);

      expect(deviceLabels()).toEqual([CURRENT_LABEL, PHONE_LABEL, ANDROID_LABEL]);
    });

    it('sorts the other devices from the most recent sign-in to the oldest', async () => {
      const { current, phone, android } = freshSessions();

      await open([current, android, phone]);

      expect(deviceLabels()).toEqual([CURRENT_LABEL, PHONE_LABEL, ANDROID_LABEL]);
    });

    // Le téléphone s'est connecté après l'Android mais a été actif avant lui
    it('sorts by sign-in date and not by last activity', async () => {
      const { phone, android } = freshSessions();
      expect(new Date(phone.signed_in_at).getTime()).toBeGreaterThan(
        new Date(android.signed_in_at).getTime(),
      );
      expect(new Date(phone.last_active_at).getTime()).toBeLessThan(
        new Date(android.last_active_at).getTime(),
      );

      await open([android, phone]);

      expect(deviceLabels()).toEqual([PHONE_LABEL, ANDROID_LABEL]);
    });

    // 10:00+02:00 vaut 08:00Z : l'heure locale la plus grande n'est pas la plus récente
    it('compares real instants when the offsets differ', async () => {
      const { phone, android } = freshSessions();
      const earlier: Session = {
        ...phone,
        signed_in_at: '2026-12-05T10:00:00+02:00',
        last_active_at: '2026-12-09T00:00:00Z',
      };
      const later: Session = {
        ...android,
        signed_in_at: '2026-12-05T09:00:00Z',
        last_active_at: '2026-12-03T00:00:00Z',
      };

      await open([earlier, later]);

      expect(deviceLabels()).toEqual([ANDROID_LABEL, PHONE_LABEL]);
    });

    it('sorts by date when no device is current', async () => {
      const { phone, android } = freshSessions();
      const olderFirst: Session[] = [
        { ...android, last_active_at: '2026-11-29T00:00:00Z' },
        { ...phone, last_active_at: '2026-12-02T00:00:00Z' },
      ];

      await open(olderFirst);

      expect(cards()).toHaveLength(2);
      expect(deviceLabels()).toEqual([PHONE_LABEL, ANDROID_LABEL]);
      expect(textOf(host)).not.toContain('Cet appareil');
    });

    it('shows the current device exactly once', async () => {
      const { current, phone, android } = freshSessions();

      await open([phone, android, current]);

      const badged = cards().filter((card: HTMLElement) => textOf(card).includes('Cet appareil'));
      expect(cards()).toHaveLength(3);
      expect(deviceLabels().filter((label: string) => label === CURRENT_LABEL)).toHaveLength(1);
      expect(badged).toHaveLength(1);
      expect(textOf(host).match(/Cet appareil/g)).toHaveLength(1);
    });

    // Une session n'est jamais masquée, même si l'API en signale plusieurs comme courantes
    it('keeps every current-flagged session at the top without hiding any', async () => {
      const { current, phone, android } = freshSessions();
      const olderCurrent: Session = { ...android, current: true };

      await open([phone, olderCurrent, current]);

      expect(deviceLabels()).toEqual([CURRENT_LABEL, ANDROID_LABEL, PHONE_LABEL]);
      expect(textOf(host).match(/Cet appareil/g)).toHaveLength(2);
    });

    it('keeps the API order between sessions with the same sign-in date', async () => {
      const { current, phone, android } = freshSessions();
      const sameDate = '2026-12-01T18:05:00Z';
      const apiOrder: Session[] = [
        { ...android, signed_in_at: sameDate },
        { ...phone, signed_in_at: sameDate },
        { ...current, current: false, signed_in_at: sameDate },
      ];

      await open(apiOrder);

      expect(deviceLabels()).toEqual([ANDROID_LABEL, PHONE_LABEL, CURRENT_LABEL]);
    });

    it('does not mutate the array received from the API', async () => {
      const { current, phone, android } = freshSessions();
      const received: Session[] = [phone, android, current];
      const idsBefore = received.map((session: Session) => session.id);

      await open(received);

      expect(cards()).toHaveLength(3);
      expect(received.map((session: Session) => session.id)).toEqual(idsBefore);
    });

    it('shows no card and no error for an empty list', async () => {
      await open([]);

      expect(cards()).toHaveLength(0);
      expect(host.querySelector('app-inline-error [role="alert"]')).toBeNull();
      expect(findButton(REVOKE_OTHERS_LABEL)).toBeUndefined();
      expect(toasts()).toEqual([]);
    });

    it('sorts again after revoking one session', async () => {
      const { current, phone, android } = freshSessions();
      await open([current, phone, android]);
      expect(deviceLabels()).toEqual([CURRENT_LABEL, PHONE_LABEL, ANDROID_LABEL]);
      await clickOpener(findButton('Déconnecter', cardWith(PHONE_LABEL) ?? host));

      confirm();
      answerDelete(isRevokeOne(phone.id), 204);
      await settle();
      answerList([{ ...android }, { ...current }]);
      await settle();

      expect(deviceLabels()).toEqual([CURRENT_LABEL, ANDROID_LABEL]);
    });
  });

  describe('when the sessions fail to load', () => {
    it('shows the inline error, no card and no toast on a 500', async () => {
      await open(500);

      const alert = host.querySelector('app-inline-error [role="alert"]');
      expect(alert, 'message en ligne introuvable').not.toBeNull();
      expect(textOf(alert!)).toBe(LOAD_ERROR);
      expect(cards()).toHaveLength(0);
      expect(findButton(REVOKE_OTHERS_LABEL)).toBeUndefined();
      expect(toasts()).toEqual([]);
      expect(host.textContent).not.toContain('SQL boom');
    });

    // 502/504 : réponse de nginx sans API, gérée par l'écran comme le 500
    it.each([502, 504])('shows the inline error, no card and no toast on a %i', async (status) => {
      await open(status);

      const alert = host.querySelector('app-inline-error [role="alert"]');
      expect(alert, 'message en ligne introuvable').not.toBeNull();
      expect(textOf(alert!)).toBe(LOAD_ERROR);
      expect(cards()).toHaveLength(0);
      expect(findButton(REVOKE_OTHERS_LABEL)).toBeUndefined();
      expect(toasts()).toEqual([]);
      expect(host.textContent).not.toContain('SQL boom');
    });
  });

  describe('the button to sign out the other devices', () => {
    it('is shown when another device exists next to the current one', async () => {
      await open();

      expect(cards()).toHaveLength(3);
      expect(findButton(REVOKE_OTHERS_LABEL)).toBeDefined();
    });

    it('is absent when the current device is the only one', async () => {
      await open([currentSession]);

      expect(cards()).toHaveLength(1);
      expect(findButton(REVOKE_OTHERS_LABEL)).toBeUndefined();
    });

    // Sans carte courante, « les autres » désignerait tous les appareils
    it('is absent when no card is the current device', async () => {
      await open([phoneSession, androidSession]);

      expect(cards()).toHaveLength(2);
      expect(findButton(REVOKE_OTHERS_LABEL)).toBeUndefined();
    });

    // Les access tokens durent 15 minutes : la déconnexion n'est pas immédiate
    it('warns that the other devices lose access when their current session expires', async () => {
      await startRevokeOthers();

      const text = textOf(dialog()!);

      expect(text).toContain(OTHERS_NOTICE);
      expect(text).not.toMatch(/imm[ée]diat|tout de suite|aussitôt|(sont|seront) déconnectés/i);
    });
  });

  describe('the confirmation dialog of one session', () => {
    it('puts the initial focus on Annuler', async () => {
      await revokeOne.start();

      expect(document.activeElement).toBe(findButton('Annuler', dialog()!));
    });

    it('is labelled by a visible title inside the dialog', async () => {
      await revokeOne.start();

      const titleId = dialog()!.getAttribute('aria-labelledby');
      const title = titleId ? document.getElementById(titleId) : null;

      expect(dialog()!.getAttribute('aria-modal')).toBe('true');
      expect(titleId, 'aria-labelledby absent').toBeTruthy();
      expect(title?.textContent?.trim()).toBeTruthy();
      expect(dialog()!.contains(title)).toBe(true);
    });

    it('closes on Escape without sending any request', async () => {
      await revokeOne.start();

      pressEscape();
      await settle();

      expect(dialog()).toBeNull();
      expect(httpMock.match(isAnyDelete)).toHaveLength(0);
    });

    it('ignores Escape while the request is pending', async () => {
      await revokeOne.start();

      confirm();
      pressEscape();
      const openWhilePending = dialog() !== null;
      // La requête est terminée avant les assertions pour ne rien laisser d'ouvert
      answerDelete(revokeOne.isDelete, 204);
      await settle();
      answerList(revokeOne.listAfter);

      expect(openWhilePending, 'Escape a fermé la modale pendant l’envoi').toBe(true);
    });
  });

  describe.each(scenarios)('the confirmation of %s', (_name: string, scenario: Scenario) => {
    it('opens a dialog without sending any request', async () => {
      await scenario.start();

      expect(httpMock.match(isAnyDelete)).toHaveLength(0);
      expect(httpMock.match(isList)).toHaveLength(0);
    });

    it('sends nothing and gives the focus back to the opener when Annuler is clicked', async () => {
      const opener = await scenario.start();

      const cancel = findButton('Annuler', dialog()!)!;
      cancel.focus();
      cancel.click();
      harness.detectChanges();
      await settle();

      expect(dialog()).toBeNull();
      expect(httpMock.match(isAnyDelete)).toHaveLength(0);
      expect(document.activeElement).toBe(opener);
      expect(cards()).toHaveLength(3);
    });

    it('sends the DELETE, closes the dialog, then reloads the list', async () => {
      await scenario.start();

      confirm();
      answerDelete(scenario.isDelete, 204);
      await settle();
      const dialogClosedBeforeReload = dialog() === null;
      answerList(scenario.listAfter);
      await settle();

      expect(dialogClosedBeforeReload).toBe(true);
      expect(cards()).toHaveLength(scenario.listAfter.length);
      expect(toasts()).toEqual([]);
      for (const label of scenario.removedLabels) {
        expect(cardWith(label), `la carte « ${label} » est toujours affichée`).toBeUndefined();
      }
    });

    it('sends a single DELETE when Confirmer is clicked twice', async () => {
      await scenario.start();

      const button = findButton('Confirmer', dialog()!)!;
      button.click();
      button.click();
      harness.detectChanges();
      const requests = httpMock.match(scenario.isDelete);
      // La requête est terminée avant l'assertion pour ne rien laisser d'ouvert
      requests.forEach((r: TestRequest) => r.flush(null, NO_CONTENT));
      harness.detectChanges();
      await settle();
      answerList(scenario.listAfter);

      expect(requests).toHaveLength(1);
    });

    it('shows only the interceptor toast and keeps the dialog open on a 500', async () => {
      await scenario.start();

      confirm();
      answerDelete(scenario.isDelete, 500);
      await settle();

      expect(toasts()).toEqual(['Erreur serveur interne']);
      expect(dialog()).not.toBeNull();
      expect(httpMock.match(isList)).toHaveLength(0);
      expect(host.textContent).not.toContain('SQL boom');
    });
  });

  describe.each<[string, Scenario, number]>([
    ['one session', revokeOne, 403],
    ['one session', revokeOne, 404],
    ['the other sessions', revokeOthers, 403],
  ])(
    'when the confirmation of %s is refused',
    (_name: string, scenario: Scenario, status: number) => {
      it(`shows one denied toast, closes the dialog and reloads on a ${status}`, async () => {
        await scenario.start();

        confirm();
        answerDelete(scenario.isDelete, status);
        await settle();
        const dialogClosed = dialog() === null;
        answerList(scenario.listAfter);
        await settle();

        expect(toasts()).toEqual([WRITE_DENIED_MESSAGE]);
        expect(dialogClosed).toBe(true);
        expect(cards()).toHaveLength(scenario.listAfter.length);
        expect(host.textContent).not.toContain('SQL boom');
      });
    },
  );

  describe('web storage', () => {
    it('writes nothing to localStorage nor sessionStorage during a full revocation', async () => {
      await revokeOne.start();
      confirm();
      answerDelete(revokeOne.isDelete, 204);
      await settle();
      answerList(revokeOne.listAfter);
      await settle();

      expect(cards()).toHaveLength(2);
      expect(localStorage.length).toBe(0);
      expect(sessionStorage.length).toBe(0);
    });
  });
});
