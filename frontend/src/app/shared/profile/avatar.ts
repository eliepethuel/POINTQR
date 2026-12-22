import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

/** A person's round picture: their photo when they set one, otherwise their initials. */
@Component({
  selector: 'pq-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.--size.px]': 'size()' },
  template: `
    @if (url() && !broken()) {
      <img [src]="url()" alt="" (error)="broken.set(true)" />
    } @else {
      <span aria-hidden="true">{{ initials() }}</span>
    }
  `,
  styles: `
    :host {
      flex: none;
      display: inline-grid;
      place-items: center;
      width: var(--size);
      height: var(--size);
      border-radius: 50%;
      overflow: hidden;
      background: var(--pq-accent-fill);
      color: var(--pq-accent-contrast);
      font: 700 calc(var(--size) * 0.38) var(--pq-font-display);
      line-height: 1;
    }
    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  `,
})
export class Avatar {
  readonly url = input<string | null | undefined>(null);
  readonly name = input('');
  readonly size = input(36);
  protected readonly broken = signal(false);
  protected readonly initials = computed(
    () =>
      this.name()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase())
        .join('') || '?',
  );
}
