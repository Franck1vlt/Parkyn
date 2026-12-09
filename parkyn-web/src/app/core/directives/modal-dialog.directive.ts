import {
  afterNextRender,
  Directive,
  ElementRef,
  inject,
  input,
  OnDestroy,
  output,
} from '@angular/core';

// Modale accessible : focus initial, retour du focus à la fermeture, Escape (sauf pendant l'envoi)
@Directive({
  selector: '[appModalDialog]',
  standalone: true,
  host: {
    role: 'dialog',
    'aria-modal': 'true',
    '(document:keydown.escape)': 'onEscape()',
  },
})
export class ModalDialogDirective implements OnDestroy {
  // Vrai pendant un envoi : Escape ne ferme alors pas la modale
  readonly modalBusy = input(false);
  readonly modalClose = output<void>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  // Élément qui avait le focus à l'ouverture, généralement le bouton ouvrant
  private readonly opener = document.activeElement as HTMLElement | null;

  constructor() {
    // Le contenu est affiché après la création de la directive : on attend le rendu
    afterNextRender(() => this.focusInitialElement());
  }

  onEscape(): void {
    if (!this.modalBusy()) this.modalClose.emit();
  }

  // Le repère peut être sur un composant (ex. app-condition-select) : on focalise le champ qu'il contient
  private focusInitialElement(): void {
    const marked = this.element.querySelector<HTMLElement>('[data-autofocus]');
    const target = marked?.matches('input, select, textarea, button')
      ? marked
      : marked?.querySelector<HTMLElement>('input, select, textarea, button');
    target?.focus();
  }

  ngOnDestroy(): void {
    this.opener?.focus();
  }
}
