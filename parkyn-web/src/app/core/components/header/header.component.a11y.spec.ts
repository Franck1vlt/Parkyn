import { HttpRequest, provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../environments/environment';
import { ErrorInterceptor } from '../../interceptors/error.interceptor';
import { HeaderComponent } from './header.component';

describe('HeaderComponent accessibility', () => {
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  let fixture: ComponentFixture<HeaderComponent>;
  let httpMock: HttpTestingController;

  const isList = (r: HttpRequest<unknown>) => r.method === 'GET' && r.url === notificationsUrl;

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [
        provideHttpClient(withInterceptors([ErrorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(HeaderComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    httpMock.match(isList).forEach((r: TestRequest) => r.flush([]));
    httpMock.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // Referme la requête de la liste avec une panne serveur
  async function failList() {
    const requests = httpMock.match(isList);
    requests.forEach((r: TestRequest) =>
      r.flush('boom', { status: 500, statusText: 'Server Error' }),
    );
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(requests).toHaveLength(1);
  }

  it('announces the notifications load error with role alert', async () => {
    await failList();
    const bell = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      '[data-testid="notifications-bell"]',
    )!;
    bell.click();
    fixture.detectChanges();
    await failList();

    const error = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      '[data-testid="notifications-error"]',
    );
    expect(error).not.toBeNull();
    expect(error!.getAttribute('role')).toBe('alert');
  });
});
