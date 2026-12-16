import { HttpRequest, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { QUIET_ERRORS } from '../interceptors/error-handling';
import { NotificationResponse, NotificationService } from './notifications.service';

describe('NotificationService shared state and timer', () => {
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const REFRESH_MS = 120000;
  const unread1: NotificationResponse = {
    id: 'n1',
    type: 'NEW_RESERVATION',
    isRead: false,
    reservationId: 'r1',
    createdAt: '2026-01-10T09:30:00Z',
  };
  const unread2: NotificationResponse = {
    id: 'n2',
    type: 'VEHICLE_MAINTENANCE',
    isRead: false,
    reservationId: null,
    createdAt: '2026-01-10T10:30:00Z',
  };
  const read3: NotificationResponse = {
    id: 'n3',
    type: 'RESERVATION_ENDING_SOON',
    isRead: true,
    reservationId: 'r3',
    createdAt: '2026-01-09T08:00:00Z',
  };
  let service: NotificationService;
  let httpMock: HttpTestingController;

  const isList = (r: HttpRequest<unknown>) => r.method === 'GET' && r.url === notificationsUrl;
  const isMarkOne = (id: string) => (r: HttpRequest<unknown>) =>
    r.method === 'PATCH' && r.url === `${notificationsUrl}/${id}/read`;
  const isMarkAll = (r: HttpRequest<unknown>) =>
    r.method === 'PATCH' && r.url === `${notificationsUrl}/read-all`;

  beforeEach(() => {
    // Timers simulés : le service relance la liste toutes les 2 minutes
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(NotificationService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    // Arrête le minuteur puis referme les requêtes restantes avant la vérification
    service.reset();
    httpMock.match(isList).forEach((r: TestRequest) => r.flush([]));
    httpMock.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // Referme la requête de la liste : un tableau la réussit, un nombre la fait échouer
  function answerList(outcome: NotificationResponse[] | number): TestRequest[] {
    const requests = httpMock.match(isList);
    requests.forEach((r: TestRequest) => {
      if (Array.isArray(outcome)) r.flush(outcome);
      else if (outcome === 0) r.error(new ProgressEvent('error'));
      else r.flush('SQL boom', { status: outcome, statusText: 'Status' });
    });
    expect(requests).toHaveLength(1);
    return requests;
  }

  // Referme toutes les requêtes de liste en attente et renvoie leur nombre
  function drainList(): number {
    const requests = httpMock.match(isList);
    requests.forEach((r: TestRequest) => r.flush([]));
    return requests.length;
  }

  it('sends one load and exposes the list and the unread count after start', () => {
    service.start();

    answerList([unread1, read3, unread2]);

    expect(service.notifications()).toEqual([unread1, read3, unread2]);
    expect(service.unreadCount()).toBe(2);
    expect(service.loadFailed()).toBe(false);
  });

  it('does not load again nor add a timer when started twice', async () => {
    service.start();
    service.start();
    answerList([]);

    await vi.advanceTimersByTimeAsync(REFRESH_MS);

    expect(drainList()).toBe(1);
  });

  it('reloads every 2 minutes and not before', async () => {
    service.start();
    answerList([]);

    await vi.advanceTimersByTimeAsync(REFRESH_MS - 1);
    expect(drainList()).toBe(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(drainList()).toBe(1);

    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    expect(drainList()).toBe(1);
  });

  it('stops the timer and empties the list and the load error on reset', async () => {
    service.start();
    answerList([unread1]);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    answerList(500);
    expect(service.loadFailed()).toBe(true);

    service.reset();

    expect(service.notifications()).toEqual([]);
    expect(service.unreadCount()).toBe(0);
    expect(service.loadFailed()).toBe(false);
    await vi.advanceTimersByTimeAsync(3 * REFRESH_MS);
    expect(drainList()).toBe(0);
  });

  it('restarts with a single timer when started again after a reset', async () => {
    service.start();
    answerList([unread1]);
    service.reset();

    service.start();
    answerList([unread2]);
    expect(service.notifications()).toEqual([unread2]);

    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    expect(drainList()).toBe(1);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    expect(drainList()).toBe(1);
  });

  it('stops the periodic loads after a 403 but still loads on demand', async () => {
    service.start();
    answerList(403);
    expect(service.loadFailed()).toBe(true);

    await vi.advanceTimersByTimeAsync(3 * REFRESH_MS);
    expect(drainList()).toBe(0);

    service.load();
    answerList([unread1]);

    expect(service.notifications()).toEqual([unread1]);
    expect(service.loadFailed()).toBe(false);
  });

  it('keeps the previous list and sets the load error when a reload fails', async () => {
    service.start();
    answerList([unread1, read3]);
    expect(service.loadFailed()).toBe(false);

    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    answerList(500);

    expect(service.notifications()).toEqual([unread1, read3]);
    expect(service.unreadCount()).toBe(1);
    expect(service.loadFailed()).toBe(true);
  });

  // 502/504 : réponse de nginx sans API, déjà une panne comme le 500
  it.each([502, 504])('marks the next load as quiet after a %i', (status: number) => {
    service.start();
    const first = answerList(status);
    expect(first[0].request.context.get(QUIET_ERRORS)).toBe(false);

    service.load();
    const next = httpMock.expectOne(isList);

    expect(next.request.context.get(QUIET_ERRORS)).toBe(true);
    next.flush([]);
  });

  it('updates the list locally when a notification or all are marked read', () => {
    service.start();
    answerList([unread1, unread2, read3]);
    expect(service.unreadCount()).toBe(2);

    service.markAsRead('n1').subscribe();
    httpMock.expectOne(isMarkOne('n1')).flush(null);

    expect(service.notifications()).toEqual([{ ...unread1, isRead: true }, unread2, read3]);
    expect(service.unreadCount()).toBe(1);

    service.markAllAsRead().subscribe();
    httpMock.expectOne(isMarkAll).flush(null);

    expect(service.notifications().every((n: NotificationResponse) => n.isRead)).toBe(true);
    expect(service.notifications()).toHaveLength(3);
    expect(service.unreadCount()).toBe(0);
  });

  it('ignores a response still in flight when the service is reset', () => {
    service.start();
    const pending = httpMock.match(isList);
    expect(pending).toHaveLength(1);

    service.reset();
    // Réponse de l'ancien utilisateur qui arrive après la fin de session
    pending[0].flush([unread1, unread2]);

    expect(service.notifications()).toEqual([]);
    expect(service.unreadCount()).toBe(0);
    expect(service.loadFailed()).toBe(false);
  });

  it('ignores an error still in flight when the service is reset', () => {
    service.start();
    const pending = httpMock.match(isList);
    expect(pending).toHaveLength(1);

    service.reset();
    // Une panne de l'ancienne session ne doit rien laisser dans le service vidé
    pending[0].flush('SQL boom', { status: 500, statusText: 'Status' });

    expect(service.loadFailed()).toBe(false);
    service.load();
    const next = httpMock.expectOne(isList);
    expect(next.request.context.get(QUIET_ERRORS)).toBe(false);
    next.flush([]);
  });

  it('keeps the latest response when an older one arrives after it', () => {
    service.start();
    service.load();
    const pending = httpMock.match(isList);
    expect(pending).toHaveLength(2);

    // La réponse du second chargement arrive avant celle du premier
    pending[1].flush([unread2]);
    pending[0].flush([unread1, read3]);

    expect(service.notifications()).toEqual([unread2]);
    expect(service.unreadCount()).toBe(1);
  });
});
