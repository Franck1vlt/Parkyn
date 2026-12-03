import { Component } from '@angular/core';
import { HeaderComponent } from '../header/header.component';
import { NotFoundComponent } from '../not-found/not-found.component';

// Page 404 affichée pour toute URL inconnue, dans la mise en page habituelle
@Component({
  selector: 'app-not-found-page',
  standalone: true,
  imports: [HeaderComponent, NotFoundComponent],
  template: `
    <app-header />
    <main class="min-h-screen py-8 px-4 bg-gray-100">
      <app-not-found />
    </main>
  `,
})
export class NotFoundPageComponent {}
