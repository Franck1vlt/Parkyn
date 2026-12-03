import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { NotFoundComponent } from './not-found.component';

@Component({ template: '' })
class PageStubComponent {}

describe('NotFoundComponent', () => {
  let fixture: ComponentFixture<NotFoundComponent>;
  let router: Router;
  let back: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NotFoundComponent],
      providers: [
        provideRouter([
          { path: '', component: PageStubComponent },
          { path: 'a', component: PageStubComponent },
          { path: 'b', component: PageStubComponent },
        ]),
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    // Retour arrière simulé : on vérifie l'appel, pas le navigateur
    back = vi.spyOn(TestBed.inject(Location), 'back').mockImplementation(() => {});
    fixture = TestBed.createComponent(NotFoundComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function root(): HTMLElement | null {
    return host().querySelector<HTMLElement>('[data-testid="not-found"]');
  }

  function buttonLabelled(label: string): HTMLButtonElement | undefined {
    return Array.from(host().querySelectorAll<HTMLButtonElement>('button')).find(
      (button: HTMLButtonElement) => button.textContent?.trim() === label,
    );
  }

  it('shows the title inside the not-found block', () => {
    expect(root()).not.toBeNull();
    expect(root()!.querySelector('h1, h2')?.textContent?.trim()).toBe('Page introuvable');
  });

  // Le titre reçoit le focus à l'affichage pour annoncer la page aux lecteurs d'écran
  it('moves the focus to the title when it is displayed', async () => {
    await fixture.whenStable();

    const title = root()!.querySelector('h1');
    expect(title).not.toBeNull();
    expect(document.activeElement).toBe(title);
  });

  // Focalisable par programme seulement : hors de l'ordre de tabulation
  it('makes the title focusable by code only', () => {
    expect(root()!.querySelector('h1')?.getAttribute('tabindex')).toBe('-1');
  });

  it('shows the explanation text', () => {
    expect(root()).not.toBeNull();
    expect(root()!.textContent).toContain("Cette page est introuvable ou vous n'y avez pas accès.");
  });

  it('offers exactly the Retour and Accueil buttons', () => {
    const labels = Array.from(host().querySelectorAll<HTMLButtonElement>('button')).map(
      (button: HTMLButtonElement) => button.textContent?.trim(),
    );

    expect(labels).toEqual(['Retour', 'Accueil']);
  });

  it('goes back in history on Retour when the app has a previous page', async () => {
    await router.navigateByUrl('/a');
    await router.navigateByUrl('/b');
    // Préalable : le routeur connaît bien une page précédente
    expect(router.lastSuccessfulNavigation()?.previousNavigation).not.toBeNull();

    const button = buttonLabelled('Retour');
    expect(button).toBeDefined();
    button!.click();
    await fixture.whenStable();

    expect(back).toHaveBeenCalledTimes(1);
    expect(router.url).toBe('/b');
  });

  it('goes to the home page on Retour when the page was opened directly', async () => {
    await router.navigateByUrl('/b');
    // Préalable : première page de l'application, aucune page précédente
    expect(router.lastSuccessfulNavigation()?.previousNavigation).toBeNull();

    const button = buttonLabelled('Retour');
    expect(button).toBeDefined();
    button!.click();

    await vi.waitFor(() => expect(router.url).toBe('/'));
    expect(back).not.toHaveBeenCalled();
  });

  it('goes to the home page on Accueil even when a previous page exists', async () => {
    await router.navigateByUrl('/a');
    await router.navigateByUrl('/b');

    const button = buttonLabelled('Accueil');
    expect(button).toBeDefined();
    button!.click();

    await vi.waitFor(() => expect(router.url).toBe('/'));
    expect(back).not.toHaveBeenCalled();
  });
});
