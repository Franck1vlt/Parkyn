import { Location } from '@angular/common';
import { afterNextRender, Component, ElementRef, inject, viewChild } from '@angular/core';
import { Router } from '@angular/router';

@Component({
  selector: 'app-not-found',
  standalone: true,
  template: `
    <div
      data-testid="not-found"
      class="flex flex-col items-center justify-center text-center py-16"
    >
      <h1 #title tabindex="-1" class="text-2xl font-bold text-gray-800 mb-2 outline-none">
        Page introuvable
      </h1>
      <p class="text-gray-500 mb-6">Cette page est introuvable ou vous n'y avez pas accès.</p>
      <div class="flex items-center gap-3">
        <button
          type="button"
          (click)="goBack()"
          class="px-4 py-2 rounded-xl text-sm font-medium text-gray-700 border hover:bg-gray-50"
        >
          Retour
        </button>
        <button
          type="button"
          (click)="goHome()"
          class="px-4 py-2 rounded-xl text-sm font-medium text-white bg-orange-500 hover:bg-orange-600"
        >
          Accueil
        </button>
      </div>
    </div>
  `,
})
export class NotFoundComponent {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');

  constructor() {
    // Le titre prend le focus dès son affichage pour annoncer la page aux lecteurs d'écran
    afterNextRender(() => this.title().nativeElement.focus());
  }

  goBack(): void {
    // Page précédente dans l'application : retour arrière, sinon accueil
    if (this.router.lastSuccessfulNavigation()?.previousNavigation) {
      this.location.back();
    } else {
      this.goHome();
    }
  }

  goHome(): void {
    this.router.navigateByUrl('/');
  }
}
