import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../environments/environment';
import { ErrorInterceptor } from '../../../core/interceptors/error.interceptor';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { LoginComponent } from './login.component';

describe('LoginComponent with the real AuthService and ErrorInterceptor', () => {
  const loginUrl = `${environment.apiUrl}/auth/login`;
  let fixture: ComponentFixture<LoginComponent>;
  let httpMock: HttpTestingController;
  let show: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideHttpClient(withInterceptors([ErrorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([{ path: 'login', children: [] }]),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    show = vi.spyOn(TestBed.inject(ToastService), 'show');
    fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    try {
      httpMock.verify();
    } finally {
      vi.useRealTimers();
    }
  });

  // Saisit des identifiants, soumet, et répond au login avec l'erreur donnée
  function failLogin(status: number, headers: Record<string, string> = {}) {
    const host = fixture.nativeElement as HTMLElement;
    const email = host.querySelector<HTMLInputElement>('#email')!;
    const password = host.querySelector<HTMLInputElement>('#password')!;
    email.value = 'jean@parkyn.app';
    email.dispatchEvent(new Event('input'));
    password.value = 'mauvais';
    password.dispatchEvent(new Event('input'));
    host.querySelector('form')!.dispatchEvent(new Event('submit'));

    httpMock.expectOne(loginUrl).flush(null, { status, statusText: 'Error', headers });
    fixture.detectChanges();
  }

  function alertText(): string | undefined {
    return (fixture.nativeElement as HTMLElement)
      .querySelector('[role="alert"]')
      ?.textContent?.trim();
  }

  // Le 401 reste dans l'écran : pas de toast
  it('shows the inline alert and no toast on a 401', () => {
    failLogin(401);

    expect(alertText()).toBe('Email ou mot de passe incorrect');
    expect(show).not.toHaveBeenCalled();
  });

  // Le composant marque la requête gérée par l'écran : le 429 reste en ligne, sans toast
  it('shows the inline countdown and no toast on a 429', () => {
    failLogin(429, { 'Retry-After': '30' });

    expect(alertText()).toBe('Trop de tentatives, réessayez dans 30 secondes');
    expect(show).not.toHaveBeenCalled();
  });

  // Un 500 reste un toast global, sans alerte en ligne
  it('shows the server error toast and no inline alert on a 500', () => {
    failLogin(500);

    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('Erreur serveur interne');
    expect(alertText()).toBeUndefined();
  });

  // --- Verrou anti double envoi ---

  const meUrl = `${environment.apiUrl}/auth/me`;
  const logoutUrl = `${environment.apiUrl}/auth/logout`;

  function fill(email: string, password: string) {
    const host = fixture.nativeElement as HTMLElement;
    const emailInput = host.querySelector<HTMLInputElement>('#email')!;
    const passwordInput = host.querySelector<HTMLInputElement>('#password')!;
    emailInput.value = email;
    emailInput.dispatchEvent(new Event('input'));
    passwordInput.value = password;
    passwordInput.dispatchEvent(new Event('input'));
  }

  function submit() {
    const form = (fixture.nativeElement as HTMLElement).querySelector('form')!;
    form.dispatchEvent(new Event('submit'));
  }

  function submitButton(): HTMLButtonElement {
    return (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      'button[type="submit"]',
    )!;
  }

  // Trois soumissions rapides puis un clic sur le bouton : une seule requête part
  it('sends a single POST /auth/login for rapid repeated submits', () => {
    fill('jean@parkyn.app', 'secret');

    submit();
    submit();
    submit();
    submitButton().click();

    const req = httpMock.expectOne(loginUrl);
    expect(req.request.method).toBe('POST');
    req.flush(null, { status: 401, statusText: 'Unauthorized' });
  });

  // Après un 401, le bouton est libéré et le nouveau mot de passe part dans le corps
  it('allows a new login request after a 401 with the edited password', () => {
    fill('jean@parkyn.app', 'mauvais');
    submit();
    fixture.detectChanges();
    try {
      expect(submitButton().disabled).toBe(true);
      expect(submitButton().getAttribute('aria-busy')).toBe('true');

      httpMock.expectOne(loginUrl).flush(null, { status: 401, statusText: 'Unauthorized' });
      fixture.detectChanges();
      expect(submitButton().disabled).toBe(false);
      expect(submitButton().hasAttribute('aria-busy')).toBe(false);

      fill('jean@parkyn.app', 'nouveau');
      submit();

      const req = httpMock.expectOne(loginUrl);
      expect(req.request.body).toEqual({ email: 'jean@parkyn.app', password: 'nouveau' });
      req.flush(null, { status: 401, statusText: 'Unauthorized' });
    } finally {
      // Évite qu'une requête restée ouverte fasse échouer le test suivant
      httpMock.match(() => true);
    }
  });

  // Après un 500 (toast global), le formulaire est de nouveau utilisable
  it('re-enables the button after a 500 toast', () => {
    fill('jean@parkyn.app', 'secret');
    submit();
    fixture.detectChanges();
    try {
      expect(submitButton().disabled).toBe(true);

      httpMock.expectOne(loginUrl).flush(null, { status: 500, statusText: 'Error' });
      fixture.detectChanges();

      expect(show).toHaveBeenCalledTimes(1);
      expect(show).toHaveBeenCalledWith('Erreur serveur interne');
      expect(alertText()).toBeUndefined();
      expect(submitButton().disabled).toBe(false);
      expect(submitButton().hasAttribute('aria-busy')).toBe(false);
    } finally {
      // Évite qu'une requête restée ouverte fasse échouer le test suivant
      httpMock.match(() => true);
    }
  });

  // Profil en erreur après un login réussi : un logout part, un seul toast, session vidée
  it.each([
    ['500', (req: TestRequest) => req.flush(null, { status: 500, statusText: 'Error' })],
    ['a network error', (req: TestRequest) => req.error(new ProgressEvent('error'))],
    ['204', (req: TestRequest) => req.flush(null, { status: 204, statusText: 'No Content' })],
  ])(
    'logs out once and shows a single toast when the profile fails and the logout answers %s',
    (_label, answerLogout) => {
      const auth = TestBed.inject(AuthService);
      fill('jean@parkyn.app', 'secret');
      submit();

      httpMock.expectOne(loginUrl).flush({ access_token: 'T' });
      httpMock.expectOne(meUrl).flush(null, { status: 500, statusText: 'Error' });

      try {
        const logout = httpMock.expectOne(logoutUrl);
        expect(logout.request.method).toBe('POST');
        answerLogout(logout);
        fixture.detectChanges();

        expect(show).toHaveBeenCalledTimes(1);
        expect(show).toHaveBeenCalledWith('Erreur serveur interne');
        expect(auth.getAccessToken()).toBeNull();
        expect(submitButton().disabled).toBe(false);
      } finally {
        // Évite qu'une requête restée ouverte fasse échouer le test suivant
        httpMock.match(() => true);
      }
    },
  );
});
