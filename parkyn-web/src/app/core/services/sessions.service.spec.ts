import { HttpContext, HttpRequest, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { httpErrorContext } from '../errors/http-error-messages';
import { HANDLED_STATUSES } from '../interceptors/error-handling';
import { Session, SessionsService } from './sessions.service';

describe('SessionsService', () => {
  const API = `${environment.apiUrl}/auth/sessions`;
  const NO_CONTENT = { status: 204, statusText: 'No Content' };
  const sessions: Session[] = [
    {
      id: 'a1b2c3d4-0000-4000-8000-000000000001',
      user_agent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36',
      ip: '203.0.113.10',
      signed_in_at: '2026-12-05T10:30:00Z',
      last_active_at: '2026-12-09T08:00:00Z',
      current: true,
    },
    {
      id: 'a1b2c3d4-0000-4000-8000-000000000002',
      user_agent: null,
      ip: null,
      signed_in_at: '2026-12-01T18:05:00Z',
      last_active_at: '2026-12-02T09:00:00Z',
      current: false,
    },
  ];
  let service: SessionsService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(SessionsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
    sessionStorage.clear();
  });

  // Retire la requête attendue : un échec dit alors quelle requête n'est pas partie
  function takeRequest(method: string, url: string): TestRequest {
    const requests = httpMock.match(
      (r: HttpRequest<unknown>) => r.method === method && r.urlWithParams === url,
    );
    expect(requests, `${method} ${url} non envoyé exactement une fois`).toHaveLength(1);
    return requests[0];
  }

  it('sends a GET to the sessions endpoint and returns the sessions as the API sent them', () => {
    let received: Session[] | undefined;

    service.getSessions().subscribe((list: Session[]) => (received = list));
    const request = takeRequest('GET', API);
    request.flush(sessions);

    expect(request.request.body).toBeNull();
    expect(received).toEqual(sessions);
  });

  it('sends a DELETE to the session of the given id and completes without a value', () => {
    const id = sessions[1].id;
    let value: unknown = 'not emitted';
    let completed = false;

    service.revokeSession(id).subscribe({
      next: (v: void) => (value = v),
      complete: () => (completed = true),
    });
    takeRequest('DELETE', `${API}/${id}`).flush(null, NO_CONTENT);

    expect(value).toBeNull();
    expect(completed).toBe(true);
  });

  // Sans identifiant, l'API révoque toutes les sessions sauf celle de l'appareil courant
  it('sends a DELETE to the collection when revoking the other sessions', () => {
    let completed = false;

    service.revokeOtherSessions().subscribe({ complete: () => (completed = true) });
    takeRequest('DELETE', API).flush(null, NO_CONTENT);

    expect(completed).toBe(true);
  });

  it.each<[string, () => HttpContext, (context: HttpContext) => void, string, string]>([
    [
      'loading',
      () => httpErrorContext('load-sessions'),
      (context: HttpContext) => service.getSessions(context).subscribe(),
      'GET',
      API,
    ],
    [
      'revoking one session',
      () => httpErrorContext('revoke-session'),
      (context: HttpContext) => service.revokeSession('abc', context).subscribe(),
      'DELETE',
      `${API}/abc`,
    ],
    [
      'revoking the other sessions',
      () => httpErrorContext('revoke-other-sessions'),
      (context: HttpContext) => service.revokeOtherSessions(context).subscribe(),
      'DELETE',
      API,
    ],
  ])(
    'passes the HTTP context of the caller when %s',
    (
      _label: string,
      makeContext: () => HttpContext,
      call: (context: HttpContext) => void,
      method: string,
      url: string,
    ) => {
      const context = makeContext();

      call(context);
      const request = takeRequest(method, url);
      request.flush(method === 'GET' ? [] : null, method === 'GET' ? undefined : NO_CONTENT);

      expect(request.request.context).toBe(context);
      expect(request.request.context.get(HANDLED_STATUSES).length).toBeGreaterThan(0);
    },
  );

  it('writes nothing to localStorage nor sessionStorage', () => {
    const id = sessions[1].id;

    service.getSessions().subscribe();
    takeRequest('GET', API).flush(sessions);
    service.revokeSession(id).subscribe();
    takeRequest('DELETE', `${API}/${id}`).flush(null, NO_CONTENT);
    service.revokeOtherSessions().subscribe();
    takeRequest('DELETE', API).flush(null, NO_CONTENT);

    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});
