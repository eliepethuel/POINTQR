import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** The shape of a list while it loads; screen readers hear « Chargement… » once. */
@Component({
  selector: 'pq-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'status' },
  template: `
    <span class="pq-sr-only">Chargement…</span>
    @for (width of lines(); track $index) {
      <div class="line pq-shimmer" aria-hidden="true" [style.max-width.%]="width"></div>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 12px;
      padding: 6px 0;
    }
    .line {
      height: 20px;
      border-radius: var(--pq-radius-xs);
    }
  `,
})
export class Skeleton {
  readonly rows = input(5);
  protected readonly lines = computed(() =>
    Array.from({ length: this.rows() }, (_, i) => [100, 86, 94, 72][i % 4]),
  );
}
