import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTestApp } from '../../../../../testing/test-providers';
import { ConditionSelectComponent } from './condition-select.component';

// Parent qui donne l'id et la description au champ, comme le font les modales
@Component({
  selector: 'app-condition-select-host',
  imports: [ConditionSelectComponent],
  template: `<app-condition-select inputId="condition-field" describedBy="condition-hint" />`,
})
class HostComponent {}

describe('ConditionSelectComponent', () => {
  let fixture: ComponentFixture<ConditionSelectComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ConditionSelectComponent],
      providers: [provideTestApp()],
    }).compileComponents();

    fixture = TestBed.createComponent(ConditionSelectComponent);
  });

  // Test de fumée : l'injection de dépendances et le gabarit se résolvent sans erreur
  it('renders without error', () => {
    expect(() => fixture.detectChanges()).not.toThrow();
    expect(fixture.nativeElement.childElementCount).toBeGreaterThan(0);
  });

  describe('when its parent gives it an id and a description', () => {
    let select: HTMLSelectElement;

    beforeEach(() => {
      const hostFixture = TestBed.createComponent(HostComponent);
      hostFixture.detectChanges();
      select = hostFixture.nativeElement.querySelector('select');
    });

    // Permet à un <label for> de la modale de cibler le champ
    it('applies inputId as the id of the select', () => {
      expect(select.id).toBe('condition-field');
    });

    it('applies describedBy as the aria-describedby of the select', () => {
      expect(select.getAttribute('aria-describedby')).toBe('condition-hint');
    });
  });
});
