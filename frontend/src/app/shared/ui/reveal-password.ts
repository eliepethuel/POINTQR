import {
  DestroyRef,
  Directive,
  ElementRef,
  Renderer2,
  afterNextRender,
  inject,
} from '@angular/core';

const EYE =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-2.6 3.5M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7c1.8 0 3.4-.5 4.8-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M2 2l20 20"/></svg>';

/**
 * Every password field gets an eye button that shows or hides what was typed. Applied by the
 * selector: importing the directive in a component is enough. The button sits over the right
 * end of the field, in its parent (a ``.pq-field`` label), without moving the input in the DOM.
 */
// The selector targets the native password fields themselves, so no « pq » prefix.
// eslint-disable-next-line @angular-eslint/directive-selector
@Directive({ selector: 'input[type="password"]' })
export class RevealPassword {
  private readonly input = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  private readonly renderer = inject(Renderer2);
  private shown = false;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const parent = this.input.parentElement;
      if (!parent) return;
      const button: HTMLButtonElement = this.renderer.createElement('button');
      button.type = 'button';
      button.className = 'pq-reveal';
      this.render(button);
      // Keep the focus (and the caret) in the field: the button never takes it with the mouse.
      const off = [
        this.renderer.listen(button, 'mousedown', (event: Event) => event.preventDefault()),
        this.renderer.listen(button, 'click', () => {
          this.shown = !this.shown;
          this.input.type = this.shown ? 'text' : 'password';
          this.render(button);
        }),
      ];
      this.renderer.addClass(parent, 'pq-has-reveal');
      this.renderer.addClass(this.input, 'pq-input-reveal');
      this.renderer.insertBefore(parent, button, this.input.nextSibling);

      // Same height and vertical position as the field, whatever is above it in the label.
      const place = () => {
        button.style.top = `${this.input.offsetTop}px`;
        button.style.height = `${this.input.offsetHeight}px`;
      };
      place();
      const observer = new ResizeObserver(place);
      observer.observe(parent);
      destroyRef.onDestroy(() => {
        observer.disconnect();
        off.forEach((unlisten) => unlisten());
        button.remove();
      });
    });
  }

  private render(button: HTMLButtonElement): void {
    button.innerHTML = this.shown ? EYE_OFF : EYE;
    button.setAttribute(
      'aria-label',
      this.shown ? 'Masquer le mot de passe' : 'Afficher le mot de passe',
    );
    button.setAttribute('aria-pressed', String(this.shown));
    button.title = this.shown ? 'Masquer' : 'Afficher';
  }
}
