import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTestApp } from '../../../../../testing/test-providers';
import { VehicleCardComponent } from './vehicle-card.component';
import {
  VehicleDisplayedStatus,
  VehicleResponse,
} from '../../../../core/services/vehicles.service';

describe('VehicleCardComponent', () => {
  let fixture: ComponentFixture<VehicleCardComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [VehicleCardComponent],
      providers: [provideTestApp()],
    }).compileComponents();

    fixture = TestBed.createComponent(VehicleCardComponent);
    fixture.componentRef.setInput('vehicle', {
      id: 'v1',
      plateNumber: 'AB-123-CD',
      brand: 'Renault',
      model: 'Clio',
      year: 2022,
      mileageKM: 12345,
      condition: 'GOOD',
      status: 'AVAILABLE',
      commissionedAt: '2022-01-01',
      createdAt: '2022-01-01',
    } as VehicleResponse);
  });

  // Test de fumée : l'injection de dépendances et le gabarit se résolvent sans erreur
  it('renders without error', () => {
    expect(() => fixture.detectChanges()).not.toThrow();
    expect(fixture.nativeElement.childElementCount).toBeGreaterThan(0);
  });
});

describe('VehicleCardComponent status badge', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [VehicleCardComponent],
      providers: [provideTestApp()],
    }).compileComponents();
  });

  function render(status: VehicleDisplayedStatus): HTMLElement {
    const fixture = TestBed.createComponent(VehicleCardComponent);
    fixture.componentRef.setInput('vehicle', {
      id: 'v1',
      plateNumber: 'AB-123-CD',
      brand: 'Renault',
      model: 'Clio',
      year: 2022,
      mileageKM: 12345,
      condition: 'GOOD',
      status,
      commissionedAt: '2022-01-01',
      createdAt: '2022-01-01',
    } as VehicleResponse);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  // Le badge est le span qui porte exactement le libellé attendu
  function badgeWith(host: HTMLElement, text: string): HTMLElement | undefined {
    return Array.from(host.querySelectorAll<HTMLElement>('span')).find(
      (span: HTMLElement) => span.textContent?.trim() === text,
    );
  }

  it.each<[VehicleDisplayedStatus, string, string[]]>([
    ['AVAILABLE', 'Disponible', ['bg-green-100', 'text-green-700']],
    [
      'RESERVED',
      "En cours d'utilisation",
      [
        'text-xs',
        'font-semibold',
        'px-2.5',
        'py-1',
        'rounded-full',
        'bg-blue-100',
        'text-blue-700',
      ],
    ],
    ['MAINTENANCE', 'Maintenance', ['bg-orange-100', 'text-orange-700']],
    ['RETIRED', 'Retiré', ['bg-gray-100', 'text-gray-500']],
  ])('shows the label and the color of the %s status', (status, label, classes) => {
    const host = render(status);

    const badge = badgeWith(host, label);

    expect(badge, `badge « ${label} » introuvable`).toBeDefined();
    for (const expected of classes) {
      expect(badge!.classList.contains(expected)).toBe(true);
    }
    expect(host.textContent).not.toContain('Statut inconnu');
  });

  // Une valeur réellement inconnue reste affichable, sans afficher la valeur brute
  it('shows the default text with a neutral color for an unknown status', () => {
    let host!: HTMLElement;

    expect(() => {
      host = render('SOMETHING_NEW' as unknown as VehicleDisplayedStatus);
    }).not.toThrow();

    expect(host.textContent).not.toContain("En cours d'utilisation");
    expect(host.textContent).not.toContain('SOMETHING_NEW');
    const badge = badgeWith(host, 'Statut inconnu');
    expect(badge, 'badge « Statut inconnu » introuvable').toBeDefined();
    for (const colored of ['bg-blue-100', 'bg-green-100', 'bg-orange-100']) {
      expect(badge!.classList.contains(colored)).toBe(false);
    }
  });
});
