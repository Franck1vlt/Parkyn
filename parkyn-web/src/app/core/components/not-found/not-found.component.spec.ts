import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NotFoundComponent } from './not-found.component';

@Component({ template: '' })
class PageStubComponent {}

describe('NotFoundComponent', () => {
  let fixture: ComponentFixture<NotFoundComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NotFoundComponent],
      providers: [provideRouter([{ path: '', component: PageStubComponent }])],
    }).compileComponents();

    fixture = TestBed.createComponent(NotFoundComponent);
    fixture.detectChanges();
  });

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function root(): HTMLElement | null {
    return host().querySelector<HTMLElement>('[data-testid="not-found"]');
  }

  function backLinks(): HTMLAnchorElement[] {
    return Array.from(
      host().querySelectorAll<HTMLAnchorElement>('a[data-testid="not-found-back"]'),
    );
  }

  function backLink(): HTMLAnchorElement | null {
    return host().querySelector<HTMLAnchorElement>('a[data-testid="not-found-back"]');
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

  it('links back to the home page by default', () => {
    const link = backLink();

    expect(link).not.toBeNull();
    expect(link!.getAttribute('href')).toBe('/');
  });

  it('labels the default link "Retour à l\'accueil"', () => {
    expect(backLink()?.textContent?.trim()).toBe("Retour à l'accueil");
  });

  it('uses the given backLink and backLabel', () => {
    fixture.componentRef.setInput('backLink', '/vehicles');
    fixture.componentRef.setInput('backLabel', 'Retour aux véhicules');
    fixture.detectChanges();

    const link = backLink();
    expect(link).not.toBeNull();
    expect(link!.getAttribute('href')).toBe('/vehicles');
    expect(link!.textContent?.trim()).toBe('Retour aux véhicules');
  });

  it('offers a single back link and no button', () => {
    expect(backLinks()).toHaveLength(1);
    expect(host().querySelectorAll('button')).toHaveLength(0);
  });

  // Le lien reste atteignable au clavier : href présent et hors tabindex négatif
  it('keeps the back link in the tab order', () => {
    const link = backLink();

    expect(link).not.toBeNull();
    expect(link!.getAttribute('href')).toBeTruthy();
    expect(link!.getAttribute('tabindex')).not.toBe('-1');
  });

  it('places the back link after the title', () => {
    const title = root()!.querySelector('h1')!;
    const link = backLink();

    expect(link).not.toBeNull();
    expect(title.compareDocumentPosition(link!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // Le décor est masqué aux lecteurs d'écran, le titre et le lien restent lus
  it('hides decorative elements from assistive technology', () => {
    const link = backLink();

    expect(root()!.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(0);
    expect(link).not.toBeNull();
    expect(link!.closest('[aria-hidden="true"]')).toBeNull();
    expect(root()!.querySelector('h1')!.closest('[aria-hidden="true"]')).toBeNull();
  });
});
