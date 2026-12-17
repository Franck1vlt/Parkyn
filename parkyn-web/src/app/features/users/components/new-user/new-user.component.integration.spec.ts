import { HttpRequest, provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { ErrorInterceptor } from '../../../../core/interceptors/error.interceptor';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { NewUserComponent } from './new-user.component';

describe('NewUserComponent with the real ErrorInterceptor', () => {
  const usersUrl = `${environment.apiUrl}/users`;
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const FORBIDDEN_TEXT = 'Création impossible : accès refusé.';
  const DENIED_TEXT = 'Action impossible : élément introuvable ou accès refusé.';
  const CONFLICT_TEXT = 'Cette adresse email est déjà utilisée.';
  const OLD_FIXED_MESSAGE = 'Une erreur est survenue. Veuillez réessayer.';
  let fixture: ComponentFixture<NewUserComponent>;
  let httpMock: HttpTestingController;
  let show: ReturnType<typeof vi.spyOn>;
  let navigate: ReturnType<typeof vi.spyOn>;
  let consoleError: ReturnType<typeof vi.spyOn>;
  let consoleLog: ReturnType<typeof vi.spyOn>;
  // Permissions du profil simulé ; on les change avant de recréer le composant
  let granted: string[];

  const isCreate = (r: HttpRequest<unknown>) => r.method === 'POST' && r.url === usersUrl;

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {});
    granted = ['user:roles:assign'];
    vi.spyOn(AuthService.prototype, 'hasPermission').mockImplementation((...asked: string[]) =>
      asked.some((permission: string) => granted.includes(permission)),
    );
    await TestBed.configureTestingModule({
      imports: [NewUserComponent],
      providers: [
        provideHttpClient(withInterceptors([ErrorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    show = vi.spyOn(TestBed.inject(ToastService), 'show');
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(NewUserComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock
      .match((r: HttpRequest<unknown>) => r.url === notificationsUrl)
      .forEach((r: TestRequest) => r.flush([]));
    httpMock.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function control(name: string): HTMLInputElement {
    return host().querySelector<HTMLInputElement>(`[formControlName="${name}"]`)!;
  }

  function fill(name: string, value: string) {
    const el = control(name);
    el.value = value;
    el.dispatchEvent(new Event('input'));
  }

  function fillAndSubmit() {
    fill('firstname', 'Jean');
    fill('lastname', 'Dupont');
    fill('email', 'jean@parkyn.app');
    fill('password', 'un-mot-de-passe-12');
    fill('confirmPassword', 'un-mot-de-passe-12');
    const role = control('role');
    role.value = 'AGENT';
    role.dispatchEvent(new Event('change'));
    host().querySelector('form')!.dispatchEvent(new Event('submit'));
  }

  function answer(body: object | string | null, status: number) {
    httpMock.expectOne(isCreate).flush(body, { status, statusText: 'Status' });
    fixture.detectChanges();
  }

  // Messages affichés sous un champ, retrouvés par l'aria-describedby de son champ
  function errorsOf(name: string): string[] {
    const id = control(name).getAttribute('aria-describedby');
    if (!id) return [];
    return Array.from(host().querySelectorAll(`div[id="${id}"] p[role="alert"]`)).map(
      (p: Element) => p.textContent?.trim() ?? '',
    );
  }

  function formAlert(): HTMLElement | null {
    return host().querySelector<HTMLElement>('[data-testid="form-alert"]');
  }

  function submitButton(): HTMLButtonElement {
    return host().querySelector<HTMLButtonElement>('button[type="submit"]')!;
  }

  it('shows the server messages under email and password and no toast on a 400', () => {
    fillAndSubmit();

    answer(
      {
        errors: {
          email: ["Le format de l'adresse email est invalide."],
          password: ['Le mot de passe est trop court.', 'Le mot de passe est trop simple.'],
        },
      },
      400,
    );

    expect(errorsOf('email')).toEqual(["Le format de l'adresse email est invalide."]);
    expect(errorsOf('password')).toEqual([
      'Le mot de passe est trop court.',
      'Le mot de passe est trop simple.',
    ]);
    expect(control('email').getAttribute('aria-invalid')).toBe('true');
    expect(control('password').getAttribute('aria-invalid')).toBe('true');
    expect(control('firstname').getAttribute('aria-invalid')).not.toBe('true');
    expect(formAlert()).toBeNull();
    expect(host().textContent).not.toContain(OLD_FIXED_MESSAGE);
    expect(show).not.toHaveBeenCalled();
    expect(submitButton().disabled).toBe(false);
  });

  it('shows the already used email inline under email and no toast on a 409', () => {
    fillAndSubmit();

    answer('Email already exists', 409);

    expect(errorsOf('email')).toEqual([CONFLICT_TEXT]);
    expect(control('email').getAttribute('aria-invalid')).toBe('true');
    expect(formAlert()).toBeNull();
    expect(host().textContent).not.toContain('Email already exists');
    expect(show).not.toHaveBeenCalled();
    expect(submitButton().disabled).toBe(false);
  });

  it('shows exactly one toast with the action text on a 403, not the generic one', () => {
    fillAndSubmit();

    answer('Forbidden by API', 403);

    expect(show).toHaveBeenCalledTimes(1);
    expect(show.mock.calls[0][0]).toBe(FORBIDDEN_TEXT);
    expect(show.mock.calls[0][0]).not.toBe(DENIED_TEXT);
    expect(formAlert()).toBeNull();
    expect(errorsOf('email')).toEqual([]);
    expect(host().textContent).not.toContain('Forbidden by API');
    expect(submitButton().disabled).toBe(false);
  });

  it('shows only the interceptor toast and no form message on a 500', () => {
    fillAndSubmit();

    answer('SQL boom', 500);

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('Erreur serveur interne');
    expect(formAlert()).toBeNull();
    expect(host().querySelectorAll('[role="alert"]')).toHaveLength(0);
    expect(host().textContent).not.toContain(OLD_FIXED_MESSAGE);
    expect(host().textContent).not.toContain('SQL boom');
    expect(submitButton().disabled).toBe(false);
  });

  it('clears the email error as soon as the email is modified', () => {
    fillAndSubmit();
    answer('Email already exists', 409);
    expect(errorsOf('email')).toEqual([CONFLICT_TEXT]);

    fill('email', 'autre@parkyn.app');
    fixture.detectChanges();

    expect(errorsOf('email')).toEqual([]);
    expect(control('email').getAttribute('aria-invalid')).not.toBe('true');
    expect(control('email').getAttribute('aria-describedby')).toBeNull();
  });

  it('sends the form values and navigates to the users list without toast on a 201', () => {
    fillAndSubmit();

    const request = httpMock.expectOne(isCreate);
    expect(request.request.body).toEqual({
      firstname: 'Jean',
      lastname: 'Dupont',
      email: 'jean@parkyn.app',
      password: 'un-mot-de-passe-12',
      role: 'AGENT',
      active: true,
    });
    request.flush({ id: 'user-1' }, { status: 201, statusText: 'Created' });
    fixture.detectChanges();

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/users']);
    expect(show).not.toHaveBeenCalled();
    expect(formAlert()).toBeNull();
  });

  it('writes nothing to the console when the creation fails', () => {
    fillAndSubmit();

    answer('Forbidden by API', 403);

    expect(consoleError).not.toHaveBeenCalled();
    expect(consoleLog).not.toHaveBeenCalled();
  });

  describe('the password rules', () => {
    const SPACES_ONLY = /^Le mot de passe ne peut pas être composé uniquement d'espaces\.?$/;

    function blur(name: string) {
      control(name).dispatchEvent(new Event('blur'));
      fixture.detectChanges();
    }

    // Tout est valide sauf le mot de passe, saisi ensuite par setPassword
    function fillAllExceptPassword() {
      fill('firstname', 'Jean');
      fill('lastname', 'Dupont');
      fill('email', 'jean@parkyn.app');
      const role = control('role');
      role.value = 'AGENT';
      role.dispatchEvent(new Event('change'));
    }

    // Mot de passe et confirmation identiques : seule la règle du mot de passe est testée
    function setPassword(value: string) {
      fill('password', value);
      fill('confirmPassword', value);
      fixture.detectChanges();
    }

    // Soumet le formulaire et referme toute requête partie pour ne rien laisser d'ouvert
    function submitAndCollect(): HttpRequest<unknown>[] {
      host().querySelector('form')!.dispatchEvent(new Event('submit'));
      const sent = httpMock.match(isCreate);
      sent.forEach((r: TestRequest) =>
        r.flush({ id: 'user-1' }, { status: 201, statusText: 'Created' }),
      );
      return sent.map((r: TestRequest) => r.request);
    }

    it('shows the required message after the password field is left empty', () => {
      fillAllExceptPassword();

      blur('password');

      expect(errorsOf('password')).toEqual(['Le mot de passe est obligatoire.']);
    });

    it('shows the minimum length message after the blur for a password of 11 characters', () => {
      fillAllExceptPassword();
      setPassword('a'.repeat(11));
      expect(errorsOf('password')).toEqual([]);

      blur('password');

      expect(errorsOf('password')).toEqual(['12 caractères minimum.']);
    });

    it('shows the maximum length message after the blur for a password of 129 characters', () => {
      fillAllExceptPassword();
      setPassword('a'.repeat(129));

      blur('password');

      expect(errorsOf('password')).toEqual(['128 caractères maximum.']);
    });

    // Un seul message, celui des espaces, même quand la longueur est aussi trop courte
    it.each([12, 5])('shows only the spaces message for a password of %i spaces', (length) => {
      fillAllExceptPassword();
      setPassword(' '.repeat(length));

      blur('password');

      const messages = errorsOf('password');
      expect(messages).toHaveLength(1);
      expect(messages[0]).toMatch(SPACES_ONLY);
    });

    it('disables the submit button and sends nothing for a password of 11 characters', () => {
      fillAllExceptPassword();
      setPassword('a'.repeat(11));

      const disabled = submitButton().disabled;
      const sent = submitAndCollect();

      expect(disabled).toBe(true);
      expect(sent).toHaveLength(0);
    });

    it('disables the submit button and sends nothing for a password of 12 spaces', () => {
      fillAllExceptPassword();
      setPassword(' '.repeat(12));

      const disabled = submitButton().disabled;
      const sent = submitAndCollect();

      expect(disabled).toBe(true);
      expect(sent).toHaveLength(0);
    });

    it('replaces the server message by the local one once the password is modified', () => {
      fillAndSubmit();
      answer({ errors: { password: ['Le mot de passe est trop simple.'] } }, 400);
      expect(errorsOf('password')).toEqual(['Le mot de passe est trop simple.']);

      setPassword('a'.repeat(11));
      blur('password');

      expect(errorsOf('password')).toEqual(['12 caractères minimum.']);
    });

    // Bornes acceptées : aucun message et le mot de passe part tel quel
    it.each([12, 128])('accepts and sends as is a password of %i characters', (length) => {
      const password = 'Ab1!'.repeat(length / 4);
      fillAllExceptPassword();
      setPassword(password);

      blur('password');
      const sent = submitAndCollect();

      expect(errorsOf('password')).toEqual([]);
      expect(sent).toHaveLength(1);
      expect((sent[0].body as { password: string }).password).toBe(password);
    });
  });

  describe('the role field by permission', () => {
    function remount() {
      fixture = TestBed.createComponent(NewUserComponent);
      fixture.detectChanges();
    }

    function selectedRoleText(): string {
      const select = control('role') as unknown as HTMLSelectElement;
      return select.selectedOptions[0]?.textContent?.trim() ?? '';
    }

    // Sans droit d'attribution, le rôle est fixé à Conducteur
    it('preselects the driver role for a profile without the roles assignment permission', () => {
      granted = [];

      remount();

      expect(control('role').value).toBe('DRIVER');
      expect(selectedRoleText()).toBe('Conducteur');
    });

    it('leaves the role empty for a profile with the roles assignment permission', () => {
      granted = ['user:roles:assign'];

      remount();

      expect(control('role').value).toBe('');
      expect(selectedRoleText()).toBe('Sélectionner un rôle');
    });
  });
});
