import { HttpRequest, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { environment } from '../../../../../environments/environment';
import { UserResponse } from '../../../../core/services/users.service';
import { AgentSelectComponent } from './agent-select.component';

describe('AgentSelectComponent accessibility', () => {
  const usersUrl = `${environment.apiUrl}/users`;
  const DEBOUNCE_MS = 200;
  const alice = { id: 'agent-1', firstname: 'Alice', lastname: 'Lemaire' } as UserResponse;
  const bruno = { id: 'agent-2', firstname: 'Bruno', lastname: 'Petit' } as UserResponse;
  let fixture: ComponentFixture<AgentSelectComponent>;
  let httpMock: HttpTestingController;

  const isSearch = (query: string) => (r: HttpRequest<unknown>) =>
    r.method === 'GET' &&
    r.url === usersUrl &&
    r.params.get('role') === 'AGENT' &&
    r.params.get('search') === query;

  beforeEach(async () => {
    // Timers simulés : le debounce de la recherche
    vi.useFakeTimers();
    await TestBed.configureTestingModule({
      imports: [AgentSelectComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AgentSelectComponent);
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
  async function succeed(query: string, content: UserResponse[]) {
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
    await search('al');
    await succeed('al', [alice, bruno]);

    expect(listbox()).not.toBeNull();
    expect(listbox()!.id).toBeTruthy();
    expect(input().getAttribute('aria-expanded')).toBe('true');
    expect(input().getAttribute('aria-controls')).toBe(listbox()!.id);
  });

  it('renders each result as an unselected option inside the listbox', async () => {
    await search('al');
    await succeed('al', [alice, bruno]);

    expect(options()).toHaveLength(2);
    expect(options().every((o: HTMLElement) => listbox()!.contains(o))).toBe(true);
    expect(options()[0].textContent).toContain('Alice Lemaire');
    expect(options()[1].textContent).toContain('Bruno Petit');
    expect(selectedStates()).toEqual(['false', 'false']);
    expect(new Set(options().map((o: HTMLElement) => o.id)).size).toBe(2);
    expect(options().every((o: HTMLElement) => o.id !== '')).toBe(true);
    expect(input().hasAttribute('aria-activedescendant')).toBe(false);
  });

  it('activates the first option on the first arrow down', async () => {
    await search('al');
    await succeed('al', [alice, bruno]);

    press('ArrowDown');

    expect(options()).toHaveLength(2);
    expect(input().getAttribute('aria-activedescendant')).toBe(options()[0].id);
    expect(selectedStates()).toEqual(['true', 'false']);
  });

  it('moves the active option down with arrow down then back up with arrow up', async () => {
    await search('al');
    await succeed('al', [alice, bruno]);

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
    fixture.componentInstance.agentSelected.subscribe(selected);
    fixture.componentInstance.agentChange.subscribe(changed);
    await search('al');
    await succeed('al', [alice, bruno]);

    press('ArrowDown');
    press('ArrowDown');
    press('Enter');

    expect(selected).toHaveBeenCalledTimes(1);
    expect(selected).toHaveBeenCalledWith(bruno);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledWith('agent-2');
    expect(input().value).toBe('Bruno Petit');
    expect(listbox()).toBeNull();
    expect(input().getAttribute('aria-expanded')).toBe('false');
  });

  it('selects nothing on Enter when no option is active', async () => {
    const selected = vi.fn();
    fixture.componentInstance.agentSelected.subscribe(selected);
    await search('al');
    await succeed('al', [alice, bruno]);

    press('Enter');

    expect(selected).not.toHaveBeenCalled();
    expect(options()).toHaveLength(2);
  });

  it('closes the list on Escape without selecting anything', async () => {
    const selected = vi.fn();
    fixture.componentInstance.agentSelected.subscribe(selected);
    await search('al');
    await succeed('al', [alice, bruno]);
    press('ArrowDown');

    press('Escape');

    expect(listbox()).toBeNull();
    expect(options()).toHaveLength(0);
    expect(input().getAttribute('aria-expanded')).toBe('false');
    expect(input().hasAttribute('aria-activedescendant')).toBe(false);
    expect(selected).not.toHaveBeenCalled();
  });

  it('announces the search error with role alert', async () => {
    await search('al');
    await fail('al');

    expect(errorText()).not.toBeNull();
    expect(errorText()!.getAttribute('role')).toBe('alert');
  });

  it('announces the loading text with role status while the search is running', async () => {
    await search('al');
    const loading = status();
    const loadingText = loading?.textContent?.trim() ?? '';
    await succeed('al', [alice]);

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
    await search('al');
    await succeed('al', [alice]);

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
    fixture.componentInstance.agentSelected.subscribe(selected);
    fixture.componentInstance.agentChange.subscribe(changed);
    await search('al');
    await succeed('al', [alice, bruno]);

    // Nouvelle frappe dont la réponse n'est pas encore arrivée
    await search('ali');
    press('ArrowDown');
    press('Enter');
    const hasActiveDescendant = input().hasAttribute('aria-activedescendant');
    const activeOptions = options().filter(
      (o: HTMLElement) => o.getAttribute('aria-selected') === 'true',
    );
    await succeed('ali', []);

    expect(selected).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
    expect(hasActiveDescendant).toBe(false);
    expect(activeOptions).toHaveLength(0);
  });
});
