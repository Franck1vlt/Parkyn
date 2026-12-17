import { afterNextRender, Component, ElementRef, input, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div data-testid="not-found" class="flex justify-center px-4 py-12 sm:py-16">
      <div
        class="w-full max-w-md bg-white rounded-2xl shadow-sm border border-gray-200 p-8 text-center"
      >
        <!-- Décor : masqué aux lecteurs d'écran -->
        <svg
          aria-hidden="true"
          class="mx-auto h-12 w-12 text-orange-500"
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          stroke-width="1.5"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            d="m21 21-5.2-5.2m0 0A7.5 7.5 0 1 0 5.2 5.2a7.5 7.5 0 0 0 10.6 10.6Z"
          />
        </svg>
        <p aria-hidden="true" class="mt-4 text-6xl font-bold text-gray-300">404</p>
        <h1 #title tabindex="-1" class="mt-4 text-2xl font-bold text-gray-800 outline-none">
          Page introuvable
        </h1>
        <p class="mt-2 text-gray-500">Cette page est introuvable ou vous n'y avez pas accès.</p>
        <a
          [routerLink]="backLink()"
          data-testid="not-found-back"
          class="mt-6 inline-block px-4 py-2 rounded-xl text-sm font-medium text-white bg-orange-500 hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
        >
          {{ backLabel() }}
        </a>
      </div>
    </div>
  `,
})
export class NotFoundComponent {
  readonly backLink = input('/');
  readonly backLabel = input("Retour à l'accueil");
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');

  constructor() {
    // Le titre prend le focus dès son affichage pour annoncer la page aux lecteurs d'écran
    afterNextRender(() => this.title().nativeElement.focus());
  }
}
