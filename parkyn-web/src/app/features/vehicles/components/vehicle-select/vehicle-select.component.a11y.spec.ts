import { HttpRequest, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { environment } from '../../../../../environments/environment';
import { VehicleResponse } from '../../../../core/services/vehicles.service';
import { VehicleSelectComponent } from './vehicle-select.component';

describe('VehicleSelectComponent accessibility', () => {
  const vehiclesUrl = `${environment.apiUrl}/vehicles`;
  const DEBOUNCE_MS = 300;
  const clio = {
    id: 'vehicle-1',
    brand: 'Renault',
    model: 'Clio',
    plateNumber: 'AB-123-CD',
  } as VehicleResponse;
  const peugeot = {
    id: 'vehicle-2',
    brand: 'Peugeot',
    model: '208',
    plateNumber: 'EF-456-GH',
  } as VehicleResponse;
  let fixture: ComponentFixture<VehicleSelectComponent>;
  let httpMock: HttpTestingController;

  const isSearch = (query: string) => (r: HttpRequest<unknown>) =>
    r.method === 'GET' && r.url === vehiclesUrl && r.params.get('search') === query;

  beforeEach(async () => {
    // Timers simulés : le debounce de la recherche
    vi.useFakeTimers();
    await TestBed.configureTestingModule({
      imports: [VehicleSelectComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(VehicleSelectComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function input(): HTMLInputElement {
    return host().querySelector<HTMLInputElement>('input')!;
  }

  function listbox(): HTMLElement | null {
    return host().querySelector<HTMLElement>('[role="listbox"]');
  }

  function options(): HTMLElement[] {
    return Array.from(host().querySelectorAll<HTMLElement>('[role="option"]'));
  }

  function status(): HTMLElement | null {
    return host().querySelector<HTMLElement>('[role="status"]');
  }

  function errorText(): HTMLElement | null {
    return host().querySelector<HTMLElement>('[data-testid="search-error"]');
  }

  async function search(query: string) {
    input().value = query;
    input().dispatchEvent(new Event('input'));
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    fixture.detectChanges();
  }

  // Referme la requête de recherche avec un succès avant toute assertion
  async function succeed(query: string, content: VehicleResponse[]) {
    const requests = httpMock.match(isSearch(query));
    requests.forEach((r: TestRequest) => r.flush({ content }));
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(requests).toHaveLength(1);
  }

  // Referme la requête de recherche avec une erreur avant toute assertion
  async function fail(query: string) {
    const requests = httpMock.match(isSearch(query));
    requests.forEach((r: TestRequest) =>
      r.flush('boom', { status: 500, statusText: 'Server Error' }),
    );
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(requests).toHaveLength(1);
  }

  function press(key: string) {
    input().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    fixture.detectChanges();
  }

  function selectedStates(): (string | null)[] {
    return options().map((o: HTMLElement) => o.getAttribute('aria-selected'));
  }

  it('declares the search field as a closed list combobox before any search', () => {
    expect(input().getAttribute('role')).toBe('combobox');
    expect(input().getAttribute('aria-autocomplete')).toBe('list');
    expect(input().getAttribute('aria-expanded')).toBe('false');
  });

  it('sets aria-expanded to true and points aria-controls at the listbox when results are shown', async () => {
    await search('cl');
    await succeed('cl', [clio, peugeot]);

    expect(listbox()).not.toBeNull();
    expect(listbox()!.id).toBeTruthy();
    expect(input().getAttribute('aria-expanded')).toBe('true');
    expect(input().getAttribute('aria-controls')).toBe(listbox()!.id);
  });

  it('renders each result as an unselected option inside the listbox', async () => {
    await search('cl');
    await succeed('cl', [clio, peugeot]);

    expect(options()).toHaveLength(2);
    expect(options().every((o: HTMLElement) => listbox()!.contains(o))).toBe(true);
    expect(options()[0].textContent).toContain('Renault Clio (AB-123-CD)');
    expect(options()[1].textContent).toContain('Peugeot 208 (EF-456-GH)');
    expect(selectedStates()).toEqual(['false', 'false']);
    expect(new Set(options().map((o: HTMLElement) => o.id)).size).toBe(2);
    expect(options().every((o: HTMLElement) => o.id !== '')).toBe(true);
    expect(input().hasAttribute('aria-activedescendant')).toBe(false);
  });

  it('activates the first option on the first arrow down', async () => {
    await search('cl');
    await succeed('cl', [clio, peugeot]);

    press('ArrowDown');

    expect(options()).toHaveLength(2);
    expect(input().getAttribute('aria-activedescendant')).toBe(options()[0].id);
    expect(selectedStates()).toEqual(['true', 'false']);
  });

  it('moves the active option down with arrow down then back up with arrow up', async () => {
    await search('cl');
    await succeed('cl', [clio, peugeot]);

    press('ArrowDown');
    press('ArrowDown');
    expect(options()).toHaveLength(2);
    expect(input().getAttribute('aria-activedescendant')).toBe(options()[1].id);
    expect(selectedStates()).toEqual(['false', 'true']);

    press('ArrowUp');
    expect(input().getAttribute('aria-activedescendant')).toBe(options()[0].id);
    expect(selectedStates()).toEqual(['true', 'false']);
  });

  it('selects the active option on Enter and closes the list', async () => {
    const selected = vi.fn();
    const changed = vi.fn();
    fixture.componentInstance.vehicleSelected.subscribe(selected);
    fixture.componentInstance.vehicleChange.subscribe(changed);
    await search('cl');
    await succeed('cl', [clio, peugeot]);

    press('ArrowDown');
    press('ArrowDown');
    press('Enter');

    expect(selected).toHaveBeenCalledTimes(1);
    expect(selected).toHaveBeenCalledWith(peugeot);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledWith('vehicle-2');
    expect(input().value).toBe('Peugeot 208 (EF-456-GH)');
    expect(listbox()).toBeNull();
    expect(input().getAttribute('aria-expanded')).toBe('false');
  });

  it('selects nothing on Enter when no option is active', async () => {
    const selected = vi.fn();
    fixture.componentInstance.vehicleSelected.subscribe(selected);
    await search('cl');
    await succeed('cl', [clio, peugeot]);

    press('Enter');

    expect(selected).not.toHaveBeenCalled();
    expect(options()).toHaveLength(2);
  });

  it('closes the list on Escape without selecting anything', async () => {
    const selected = vi.fn();
    fixture.componentInstance.vehicleSelected.subscribe(selected);
    await search('cl');
    await succeed('cl', [clio, peugeot]);
    press('ArrowDown');

    press('Escape');

    expect(listbox()).toBeNull();
    expect(options()).toHaveLength(0);
    expect(input().getAttribute('aria-expanded')).toBe('false');
    expect(input().hasAttribute('aria-activedescendant')).toBe(false);
    expect(selected).not.toHaveBeenCalled();
  });

  it('announces the search error with role alert', async () => {
    await search('cl');
    await fail('cl');

    expect(errorText()).not.toBeNull();
    expect(errorText()!.getAttribute('role')).toBe('alert');
  });

  it('announces the loading text with role status while the search is running', async () => {
    await search('cl');
    const loading = status();
    const loadingText = loading?.textContent?.trim() ?? '';
    await succeed('cl', [clio]);

    expect(loading).not.toBeNull();
    expect(loadingText).toContain('Recherche');
  });

  it('announces an empty result with a role status message instead of a listbox', async () => {
    await search('zz');
    await succeed('zz', []);

    expect(listbox()).toBeNull();
    expect(status()).not.toBeNull();
    expect(status()!.textContent?.trim()).toBeTruthy();
    expect(status()!.textContent).not.toContain('Recherche...');
    expect(errorText()).toBeNull();
  });

  it('shows no role status message once results are displayed', async () => {
    await search('cl');
    await succeed('cl', [clio]);

    expect(options()).toHaveLength(1);
    expect(status()).toBeNull();
  });

  it('removes the empty result message once the search field is cleared', async () => {
    await search('zz');
    await succeed('zz', []);
    expect(status()!.textContent).toContain('Aucun résultat.');

    // Saisie effacée : aucune nouvelle requête, le message doit disparaître
    await search('');

    expect(status()).toBeNull();
    expect(listbox()).toBeNull();
  });

  it('selects nothing from the previous list when Enter follows a keystroke before new results arrive', async () => {
    const selected = vi.fn();
    const changed = vi.fn();
    fixture.componentInstance.vehicleSelected.subscribe(selected);
    fixture.componentInstance.vehicleChange.subscribe(changed);
    await search('cl');
    await succeed('cl', [clio, peugeot]);

    // Nouvelle frappe dont la réponse n'est pas encore arrivée
    await search('cla');
    press('ArrowDown');
    press('Enter');
    const hasActiveDescendant = input().hasAttribute('aria-activedescendant');
    const activeOptions = options().filter(
      (o: HTMLElement) => o.getAttribute('aria-selected') === 'true',
    );
    await succeed('cla', []);

    expect(selected).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
    expect(hasActiveDescendant).toBe(false);
    expect(activeOptions).toHaveLength(0);
  });
});
