import { HttpRequest, provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { ErrorInterceptor } from '../../../../core/interceptors/error.interceptor';
import { ToastService } from '../../../../core/services/toast.service';
import { UserResponse } from '../../../../core/services/users.service';
import { VehicleResponse } from '../../../../core/services/vehicles.service';
import { VehicleSelectComponent } from '../../../vehicles/components/vehicle-select/vehicle-select.component';
import { DriverSelectComponent } from '../driver-select/driver-select.component';
import { NewReservationComponent } from './new-reservation.component';

interface FormOptions {
  startDate?: string;
  endDate?: string;
  notesBefore?: string;
}

describe('NewReservationComponent with the real ErrorInterceptor', () => {
  const reservationsUrl = `${environment.apiUrl}/reservations`;
  const notificationsUrl = `${environment.apiUrl}/notifications`;
  const GENERIC_400 = "Les informations saisies n'ont pas pu être validées. Veuillez réessayer.";
  const OLD_FIXED_MESSAGE = 'Une erreur est survenue. Veuillez réessayer.';
  const driver = {
    id: 'driver-1',
    firstname: 'Marie',
    lastname: 'Martin',
    email: 'marie.martin@parkyn.app',
  } as UserResponse;
  const vehicle = {
    id: 'vehicle-1',
    brand: 'Renault',
    model: 'Clio',
    plateNumber: 'AB-123-CD',
  } as VehicleResponse;
  let fixture: ComponentFixture<NewReservationComponent>;
  let httpMock: HttpTestingController;
  let show: ReturnType<typeof vi.spyOn>;
  let navigate: ReturnType<typeof vi.spyOn>;
  let consoleError: ReturnType<typeof vi.spyOn>;
  let consoleLog: ReturnType<typeof vi.spyOn>;

  const isCreate = (r: HttpRequest<unknown>) => r.method === 'POST' && r.url === reservationsUrl;

  beforeEach(async () => {
    // Timers simulés : le header relance ses notifications toutes les 2 minutes
    vi.useFakeTimers();
    // Horloge fixée avant la création du composant : les dates de 2030 sont dans le futur
    vi.setSystemTime(new Date(2026, 10, 26, 12, 0));
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {});
    await TestBed.configureTestingModule({
      imports: [NewReservationComponent],
      providers: [
        provideHttpClient(withInterceptors([ErrorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    show = vi.spyOn(TestBed.inject(ToastService), 'show');
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(NewReservationComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock
      .match((r: HttpRequest<unknown>) => r.url === notificationsUrl)
      .forEach((r: TestRequest) => r.flush([]));
    try {
      httpMock.verify();
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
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

  function fillForm(options: FormOptions = {}) {
    fixture.debugElement
      .query(By.directive(DriverSelectComponent))
      .componentInstance.onSelect(driver);
    fill('startDate', options.startDate ?? '2030-01-10T09:30');
    fill('endDate', options.endDate ?? '2030-01-12T17:00');
    // Le véhicule est choisi après les dates : changer la période le remet à zéro
    fixture.debugElement
      .query(By.directive(VehicleSelectComponent))
      .componentInstance.onSelect(vehicle);
    if (options.notesBefore) fill('notesBefore', options.notesBefore);
    fixture.detectChanges();
  }

  function vehicleInput(): HTMLInputElement {
    return host().querySelector<HTMLInputElement>('app-vehicle-select input')!;
  }

  function submit() {
    host().querySelector('form')!.dispatchEvent(new Event('submit'));
  }

  function fillAndSubmit(options: FormOptions = {}) {
    fillForm(options);
    submit();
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

  it('shows the server messages under the dates and no toast on a 400', () => {
    fillAndSubmit();

    answer(
      {
        errors: {
          startDate: ['La date de début est dans le passé.', 'La date de début est invalide.'],
          endDate: ['La date de fin est invalide.'],
        },
      },
      400,
    );

    expect(errorsOf('startDate')).toEqual([
      'La date de début est dans le passé.',
      'La date de début est invalide.',
    ]);
    expect(errorsOf('endDate')).toEqual(['La date de fin est invalide.']);
    expect(control('startDate').getAttribute('aria-invalid')).toBe('true');
    expect(control('endDate').getAttribute('aria-invalid')).toBe('true');
    expect(control('notesBefore').getAttribute('aria-invalid')).not.toBe('true');
    expect(formAlert()).toBeNull();
    expect(host().textContent).not.toContain(OLD_FIXED_MESSAGE);
    expect(show).not.toHaveBeenCalled();
    expect(submitButton().disabled).toBe(false);
  });

  // Les règles de dates du serveur répondent un texte brut, sans clé de champ
  it('shows the generic form alert and no toast on a 400 with a plain text body', () => {
    fillAndSubmit();

    answer('La date de fin doit être postérieure à la date de début', 400);

    expect(formAlert()).not.toBeNull();
    expect(formAlert()!.textContent?.trim()).toBe(GENERIC_400);
    expect(host().textContent).not.toContain('postérieure à la date de début');
    expect(errorsOf('startDate')).toEqual([]);
    expect(errorsOf('endDate')).toEqual([]);
    expect(show).not.toHaveBeenCalled();
    expect(submitButton().disabled).toBe(false);
  });

  it.each<[number, string, string]>([
    [403, 'Forbidden by API', 'Action impossible : élément introuvable ou accès refusé.'],
    [404, 'Vehicle not found', 'Action impossible : élément introuvable ou accès refusé.'],
    [409, 'Véhicule non disponible', "Ce véhicule n'est pas disponible sur cette période."],
  ])(
    'shows exactly one toast with the action text on a %i',
    (status: number, apiBody: string, text: string) => {
      fillAndSubmit();

      answer(apiBody, status);

      expect(show).toHaveBeenCalledTimes(1);
      expect(show.mock.calls[0][0]).toBe(text);
      expect(formAlert()).toBeNull();
      expect(errorsOf('startDate')).toEqual([]);
      expect(host().textContent).not.toContain(apiBody);
      expect(submitButton().disabled).toBe(false);
    },
  );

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

  it('clears the error of a field as soon as that field is modified, and only that one', () => {
    fillAndSubmit();
    answer({ errors: { endDate: ['fin refusée'], startDate: ['début refusé'] } }, 400);
    expect(errorsOf('endDate')).toEqual(['fin refusée']);

    fill('endDate', '2030-01-15T10:00');
    fixture.detectChanges();

    expect(errorsOf('endDate')).toEqual([]);
    expect(control('endDate').getAttribute('aria-invalid')).not.toBe('true');
    expect(control('endDate').getAttribute('aria-describedby')).toBeNull();
    expect(errorsOf('startDate')).toEqual(['début refusé']);
  });

  it('sends the local date and time as ISO instants and navigates to the reservations list without toast on a 201', () => {
    fillAndSubmit({ startDate: '2030-01-10T09:30', endDate: '2030-01-12T17:00' });

    const request = httpMock.expectOne(isCreate);
    expect(request.request.body).toEqual({
      vehicleId: 'vehicle-1',
      driverId: 'driver-1',
      driverFirstName: 'Marie',
      driverLastName: 'Martin',
      driverEmail: 'marie.martin@parkyn.app',
      startDate: new Date(2030, 0, 10, 9, 30).toISOString(),
      endDate: new Date(2030, 0, 12, 17, 0).toISOString(),
      notesBefore: '',
    });
    request.flush({ id: 'reservation-1' }, { status: 201, statusText: 'Created' });
    fixture.detectChanges();

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/reservations']);
    expect(show).not.toHaveBeenCalled();
    expect(formAlert()).toBeNull();
  });

  // Le serveur remplit l'état, le kilométrage de départ et l'agent : le client n'envoie que le reste
  it('sends neither the condition, the departure mileage nor the agent', () => {
    fillAndSubmit();

    const request = httpMock.expectOne(isCreate);
    expect(Object.keys(request.request.body).sort()).toEqual([
      'driverEmail',
      'driverFirstName',
      'driverId',
      'driverLastName',
      'endDate',
      'notesBefore',
      'startDate',
      'vehicleId',
    ]);
    request.flush({ id: 'reservation-1' }, { status: 201, statusText: 'Created' });
  });

  it('accepts the form with only the vehicle, the driver and the dates, notes included', () => {
    fillForm({ notesBefore: 'Clés à l’accueil' });

    expect(fixture.componentInstance.reservationForm.valid).toBe(true);
    expect(submitButton().disabled).toBe(false);

    submit();

    const request = httpMock.expectOne(isCreate);
    expect(request.request.body.notesBefore).toBe('Clés à l’accueil');
    request.flush({ id: 'reservation-1' }, { status: 201, statusText: 'Created' });
  });

  it('no longer shows the condition and departure mileage fields', () => {
    expect(control('conditionBefore')).toBeNull();
    expect(control('mileageStart')).toBeNull();
    expect(host().querySelector('app-condition-select')).toBeNull();
    expect(host().textContent).not.toContain('État du véhicule');
    expect(host().textContent).not.toContain('Kilométrage au départ');
  });

  // Un administrateur voyait le sélecteur d'agent : il ne doit plus l'avoir
  it('no longer shows the agent selector to an administrator', () => {
    fixture = TestBed.createComponent(NewReservationComponent);
    fixture.detectChanges();

    expect(host().querySelector('app-agent-select')).toBeNull();
    expect(host().textContent).not.toContain('Rechercher un agent');
  });

  it('uses a datetime-local input for start and end', () => {
    expect(control('startDate').getAttribute('type')).toBe('datetime-local');
    expect(control('endDate').getAttribute('type')).toBe('datetime-local');
    expect(control('startDate').value).toBe('');
    expect(control('endDate').value).toBe('');
  });

  it('keeps the chosen time when start is today', () => {
    vi.setSystemTime(new Date(2026, 10, 26, 12, 0));

    fillAndSubmit({ startDate: '2026-11-26T14:00', endDate: '2026-11-26T18:00' });

    const body = httpMock.expectOne(isCreate).request.body;
    expect(body.startDate).toBe(new Date(2026, 10, 26, 14, 0).toISOString());
    expect(body.endDate).toBe(new Date(2026, 10, 26, 18, 0).toISOString());
  });

  it('sets min on the start field to the next full minute', () => {
    vi.setSystemTime(new Date(2026, 10, 26, 12, 0, 30));
    // Un rendu est déclenché par une interaction : sans zone, detectChanges seul ne rafraîchit pas une vue propre
    fill('endDate', '2030-01-12T17:00');
    fixture.detectChanges();

    expect(control('startDate').getAttribute('min')).toBe('2026-11-26T12:01');
  });

  it('refreshes min on each render instead of freezing it at creation', () => {
    expect(control('startDate').getAttribute('min')).toBe('2026-11-26T12:00');

    vi.setSystemTime(new Date(2026, 10, 26, 12, 5));
    // Un rendu est déclenché par une interaction : sans zone, detectChanges seul ne rafraîchit pas une vue propre
    fill('endDate', '2030-01-12T17:00');
    fixture.detectChanges();

    expect(control('startDate').getAttribute('min')).toBe('2026-11-26T12:05');
  });

  it('keeps min on the current minute when the clock is at an exact minute', () => {
    vi.setSystemTime(new Date(2026, 10, 26, 12, 0, 0, 0));
    // Un rendu est déclenché par une interaction : sans zone, detectChanges seul ne rafraîchit pas une vue propre
    fill('endDate', '2030-01-12T17:00');
    fixture.detectChanges();

    expect(control('startDate').getAttribute('min')).toBe('2026-11-26T12:00');
  });

  it('blocks a start in the current minute once its seconds have passed', () => {
    vi.setSystemTime(new Date(2026, 10, 26, 12, 0, 30));

    try {
      fillAndSubmit({ startDate: '2026-11-26T12:00', endDate: '2026-11-26T15:00' });
      fixture.detectChanges();

      expect(httpMock.match(isCreate)).toHaveLength(0);
      expect(errorsOf('startDate')).toEqual(['Le début ne peut pas être dans le passé.']);
      expect(control('startDate').getAttribute('aria-invalid')).toBe('true');
      expect(errorsOf('endDate')).toEqual([]);
      expect(show).not.toHaveBeenCalled();
    } finally {
      httpMock.match(() => true);
    }
  });

  it('accepts a start in the next full minute', () => {
    vi.setSystemTime(new Date(2026, 10, 26, 12, 0, 30));

    try {
      fillAndSubmit({ startDate: '2026-11-26T12:01', endDate: '2026-11-26T15:00' });
      fixture.detectChanges();

      expect(errorsOf('startDate')).toEqual([]);
      const request = httpMock.expectOne(isCreate);
      expect(request.request.body.startDate).toBe(new Date(2026, 10, 26, 12, 1).toISOString());
      request.flush({ id: 'reservation-1' }, { status: 201, statusText: 'Created' });
    } finally {
      httpMock.match(() => true);
    }
  });

  it('accepts a start equal to the exact current instant', () => {
    vi.setSystemTime(new Date(2026, 10, 26, 12, 0, 0, 0));

    try {
      fillAndSubmit({ startDate: '2026-11-26T12:00', endDate: '2026-11-26T15:00' });
      fixture.detectChanges();

      expect(errorsOf('startDate')).toEqual([]);
      const request = httpMock.expectOne(isCreate);
      expect(request.request.body.startDate).toBe(new Date(2026, 10, 26, 12, 0).toISOString());
      request.flush({ id: 'reservation-1' }, { status: 201, statusText: 'Created' });
    } finally {
      httpMock.match(() => true);
    }
  });

  it('blocks submit when the start became past while the form stayed open', () => {
    try {
      fillForm({ startDate: '2026-11-26T12:03', endDate: '2026-11-26T15:00' });
      expect(errorsOf('startDate')).toEqual([]);

      // L'horloge avance sans toucher aux champs
      vi.setSystemTime(new Date(2026, 10, 26, 12, 5));
      submit();
      fixture.detectChanges();

      expect(httpMock.match(isCreate)).toHaveLength(0);
      expect(errorsOf('startDate')).toEqual(['Le début ne peut pas être dans le passé.']);
      expect(control('startDate').getAttribute('aria-invalid')).toBe('true');
      expect(errorsOf('endDate')).toEqual([]);
      expect(show).not.toHaveBeenCalled();
    } finally {
      httpMock.match(() => true);
    }
  });

  it('forgets the vehicle when the start becomes past at submit', () => {
    try {
      fillForm({ startDate: '2026-11-26T12:03', endDate: '2026-11-26T15:00' });
      expect(fixture.componentInstance.reservationForm.value.vehicleId).toBe('vehicle-1');

      vi.setSystemTime(new Date(2026, 10, 26, 12, 5));
      submit();
      fixture.detectChanges();

      expect(httpMock.match(isCreate)).toHaveLength(0);
      expect(fixture.componentInstance.reservationForm.value.vehicleId).toBe('');
      expect(fixture.componentInstance.range()).toBeNull();
      expect(vehicleInput().value).toBe('');
    } finally {
      httpMock.match(() => true);
    }
  });

  it('clears the past message once the start is fixed after a blocked submit', () => {
    try {
      fillForm({ startDate: '2026-11-26T12:03', endDate: '2026-11-26T15:00' });
      vi.setSystemTime(new Date(2026, 10, 26, 12, 5));
      submit();
      fixture.detectChanges();
      expect(errorsOf('startDate')).toEqual(['Le début ne peut pas être dans le passé.']);

      fill('startDate', '2026-11-26T12:10');
      fixture.detectChanges();

      expect(errorsOf('startDate')).toEqual([]);
      expect(control('startDate').getAttribute('aria-invalid')).not.toBe('true');
      expect(control('startDate').getAttribute('aria-describedby')).toBeNull();
    } finally {
      httpMock.match(() => true);
    }
  });

  it('still sends the request when the start is still in the future at submit', () => {
    try {
      fillForm({ startDate: '2026-11-26T12:03', endDate: '2026-11-26T15:00' });

      vi.setSystemTime(new Date(2026, 10, 26, 12, 1));
      submit();

      const request = httpMock.expectOne(isCreate);
      expect(request.request.body.startDate).toBe(new Date(2026, 10, 26, 12, 3).toISOString());
      expect(request.request.body.vehicleId).toBe('vehicle-1');
      request.flush({ id: 'reservation-1' }, { status: 201, statusText: 'Created' });
      expect(errorsOf('startDate')).toEqual([]);
    } finally {
      httpMock.match(() => true);
    }
  });

  it('links each date label to its field', () => {
    const expected: [string, RegExp][] = [
      ['startDate', /début/i],
      ['endDate', /fin/i],
    ];
    const ids: string[] = [];

    for (const [name, text] of expected) {
      const id = control(name).id;
      expect(id, `id du champ ${name}`).not.toBe('');
      const label = host().querySelector<HTMLLabelElement>(`label[for="${id}"]`);
      expect(label, `label du champ ${name}`).not.toBeNull();
      expect(label!.textContent).toMatch(text);
      ids.push(id);
    }
    expect(new Set(ids).size).toBe(2);
  });

  // Fin égale au début, puis fin avant le début : jamais postérieure
  it.each<[string, string]>([
    ['equal to', '2030-01-10T09:30'],
    ['before', '2030-01-10T08:00'],
  ])(
    'blocks submit and explains when end is not after start (end %s start)',
    (_label: string, endDate: string) => {
      fillAndSubmit({ startDate: '2030-01-10T09:30', endDate });
      fixture.detectChanges();

      expect(httpMock.match(isCreate)).toHaveLength(0);
      expect(errorsOf('endDate')).toEqual(['La fin doit être après le début.']);
      expect(control('endDate').getAttribute('aria-invalid')).toBe('true');
      expect(errorsOf('startDate')).toEqual([]);
      expect(control('startDate').getAttribute('aria-invalid')).not.toBe('true');
      expect(show).not.toHaveBeenCalled();
    },
  );

  it('blocks submit and explains when start is in the past', () => {
    fillAndSubmit({ startDate: '2026-11-26T11:00', endDate: '2026-11-26T15:00' });
    fixture.detectChanges();

    expect(httpMock.match(isCreate)).toHaveLength(0);
    expect(errorsOf('startDate')).toEqual(['Le début ne peut pas être dans le passé.']);
    expect(control('startDate').getAttribute('aria-invalid')).toBe('true');
    expect(errorsOf('endDate')).toEqual([]);
    expect(control('endDate').getAttribute('aria-invalid')).not.toBe('true');
    expect(show).not.toHaveBeenCalled();
  });

  // Chaque message disparaît dès que son champ reçoit une valeur valide
  it.each<[string, string, string, string, string]>([
    ['start', 'startDate', '2026-11-26T11:00', '2026-11-26T15:00', '2026-11-26T13:00'],
    ['end', 'endDate', '2030-01-10T09:30', '2030-01-10T09:30', '2030-01-10T17:00'],
  ])(
    'clears the date message once the %s field is fixed',
    (_label: string, field: string, startDate: string, endDate: string, fixedValue: string) => {
      fillAndSubmit({ startDate, endDate });
      fixture.detectChanges();
      expect(errorsOf(field)).toHaveLength(1);

      fill(field, fixedValue);
      fixture.detectChanges();

      expect(errorsOf(field)).toEqual([]);
      expect(control(field).getAttribute('aria-invalid')).not.toBe('true');
      expect(control(field).getAttribute('aria-describedby')).toBeNull();
    },
  );

  // Saisie dans le champ du sélecteur, puis attente du debounce de 300 ms
  async function searchVehicle(query: string): Promise<TestRequest> {
    const input = vehicleInput();
    input.value = query;
    input.dispatchEvent(new Event('input'));
    await vi.advanceTimersByTimeAsync(300);
    fixture.detectChanges();
    return httpMock.expectOne(
      (r: HttpRequest<unknown>) =>
        r.method === 'GET' &&
        r.url === `${environment.apiUrl}/vehicles` &&
        r.params.get('search') === query,
    );
  }

  it('passes the range to the vehicle selector when both dates are valid', async () => {
    fill('startDate', '2030-01-10T09:30');
    fill('endDate', '2030-01-12T17:00');
    fixture.detectChanges();

    const request = await searchVehicle('cl');

    expect(request.request.params.get('from')).toBe(new Date(2030, 0, 10, 9, 30).toISOString());
    expect(request.request.params.get('to')).toBe(new Date(2030, 0, 12, 17, 0).toISOString());
    request.flush({ content: [] });
  });

  it('sends no range to the vehicle selector while a date is missing', async () => {
    fill('startDate', '2030-01-10T09:30');
    fixture.detectChanges();

    const request = await searchVehicle('cl');

    expect(request.request.params.has('from')).toBe(false);
    expect(request.request.params.has('to')).toBe(false);
    request.flush({ content: [] });
  });

  it('resets the selected vehicle when the range changes', () => {
    fillForm();
    expect(fixture.componentInstance.reservationForm.value.vehicleId).toBe('vehicle-1');
    expect(vehicleInput().value).toBe('Renault Clio (AB-123-CD)');

    fill('endDate', '2030-01-12T18:00');
    fixture.detectChanges();

    expect(fixture.componentInstance.reservationForm.value.vehicleId).toBe('');
    expect(vehicleInput().value).toBe('');
  });

  it.each<[string, number, object | string | null]>([
    ['a 400 with field errors', 400, { errors: { startDate: ['début refusé'] } }],
    ['a 400 with a plain text body', 400, 'La date de fin est invalide'],
    ['a 403', 403, 'Forbidden by API'],
    ['a 500', 500, 'SQL boom'],
    ['a 201', 201, { id: 'reservation-1' }],
  ])('writes nothing to the console on %s', (_label: string, status: number, body) => {
    fillAndSubmit();

    answer(body, status);

    expect(consoleError).not.toHaveBeenCalled();
    expect(consoleLog).not.toHaveBeenCalled();
  });
});
