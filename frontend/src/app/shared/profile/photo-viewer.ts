import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  input,
  output,
  viewChild,
} from '@angular/core';

/** The profile photo in large; closes with the button, Escape or a click outside. */
@Component({
  selector: 'pq-photo-viewer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(click)': 'outside($event)', '(document:keydown.escape)': 'closed.emit()' },
  template: `
    <dialog #dialog aria-label="Photo de profil" (close)="closed.emit()">
      <figure>
        <img [src]="url()" [alt]="name() ? 'Photo de ' + name() : 'Photo de profil'" />
        @if (name()) {
          <figcaption>{{ name() }}</figcaption>
        }
      </figure>
      <button type="button" class="pq-btn" (click)="closed.emit()">Fermer</button>
    </dialog>
  `,
  styles: `
    dialog {
      margin: auto;
      padding: 28px;
      max-width: calc(100vw - 24px);
      border: 1px solid var(--pq-border);
      border-radius: var(--pq-radius-lg);
      background: var(--pq-surface);
      color: var(--pq-text);
      text-align: center;
    }
    dialog::backdrop {
      background: rgb(0 0 0 / 0.7);
    }
    figure {
      margin: 0 0 20px;
    }
    img {
      display: block;
      width: min(320px, 70vw);
      aspect-ratio: 1;
      margin: 0 auto;
      object-fit: cover;
      border-radius: 50%;
    }
    figcaption {
      margin-top: 16px;
      font: 600 1.125rem var(--pq-font-display);
    }
  `,
})
export class PhotoViewer implements OnInit, OnDestroy {
  readonly url = input.required<string>();
  readonly name = input('');
  readonly closed = output();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  ngOnInit(): void {
    queueMicrotask(() => this.dialog().nativeElement.showModal());
  }

  ngOnDestroy(): void {
    this.dialog().nativeElement.close();
  }

  /** The backdrop belongs to the dialog: compare the click with its box. */
  protected outside(event: MouseEvent): void {
    const el = this.dialog().nativeElement;
    if (event.target !== el) return;
    const box = el.getBoundingClientRect();
    const inside =
      event.clientX >= box.left &&
      event.clientX <= box.right &&
      event.clientY >= box.top &&
      event.clientY <= box.bottom;
    if (!inside) this.closed.emit();
  }
}
