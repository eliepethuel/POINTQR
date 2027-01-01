import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import type { Shot } from './page-content';

/** A screen of PointQR: AVIF or WebP, at the size of the device, its place kept from the start. */
@Component({
  selector: 'pq-screen-shot',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.phone]': 'phone()' },
  template: `
    <figure>
      <picture>
        <source type="image/avif" [attr.srcset]="sources('avif')" [attr.sizes]="sizes()" />
        <img
          [attr.srcset]="sources('webp')"
          [attr.sizes]="sizes()"
          [attr.src]="'/site/' + shot().name + '-' + shot().width + '.webp'"
          [attr.alt]="shot().alt"
          [attr.width]="shot().width"
          [attr.height]="shot().height"
          [attr.loading]="priority() ? 'eager' : 'lazy'"
          [attr.fetchpriority]="priority() ? 'high' : null"
          decoding="async"
        />
      </picture>
      @if (shot().caption; as caption) {
        <figcaption>{{ caption }}</figcaption>
      }
    </figure>
  `,
  styles: `
    :host {
      display: block;
    }
    figure {
      margin: 0;
    }
    img {
      display: block;
      width: 100%;
      height: auto;
      border: 1px solid var(--pq-border-strong);
      border-radius: 14px;
      background: var(--pq-surface);
    }
    :host(.phone) figure {
      width: min(280px, 100%);
      margin-inline: auto;
    }
    :host(.phone) img {
      border-radius: 28px;
    }
    figcaption {
      margin-top: 10px;
      font-size: 0.8125rem;
      line-height: 1.5;
      color: var(--pq-text-muted);
    }
  `,
})
export class ScreenShot {
  readonly shot = input.required<Shot>();
  /** In view when the page opens: loaded first. */
  readonly priority = input(false);

  protected readonly phone = computed(() => this.shot().height > this.shot().width);
  protected readonly sizes = computed(() =>
    this.phone() ? '280px' : '(max-width: 900px) 92vw, 620px',
  );
  protected sources(format: 'avif' | 'webp'): string {
    const { name, width } = this.shot();
    const widths = this.phone() ? [width, width * 2] : [width / 2, width];
    return widths.map((w) => `/site/${name}-${w}.${format} ${w}w`).join(', ');
  }
}
