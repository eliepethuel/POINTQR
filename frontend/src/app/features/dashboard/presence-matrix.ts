import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type PresenceState = 'ontime' | 'late' | 'absent' | 'excused';

/** Beyond this number, one module stands for several people: the picture stays readable. */
const MAX_MODULES = 240;

/** One module per expected person, the arrived ones first; pure, for the tests. */
export function presenceModules(
  counts: { expected: number; present: number; late: number; absent: number },
  max = MAX_MODULES,
): { modules: PresenceState[]; each: number } {
  const late = Math.min(counts.late, counts.present);
  const ontime = counts.present - late;
  // Expected, neither here nor missing: an approved leave or absence.
  const excused = Math.max(0, counts.expected - counts.present - counts.absent);
  const total = ontime + late + counts.absent + excused;
  const each = Math.max(1, Math.ceil(total / max));
  const fill = (state: PresenceState, n: number): PresenceState[] =>
    // A state that exists is always visible, even for one person out of a thousand.
    Array.from({ length: n ? Math.max(1, Math.round(n / each)) : 0 }, () => state);
  return {
    modules: [
      ...fill('ontime', ontime),
      ...fill('late', late),
      ...fill('absent', counts.absent),
      ...fill('excused', excused),
    ],
    each,
  };
}

/**
 * The company's day drawn like the brand's QR code: a module per expected person, solid when on
 * time, lime when late, hollow when missing. Decorative for screen readers: the same figures
 * are written next to it.
 */
@Component({
  selector: 'pq-presence-matrix',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="matrix" [attr.data-size]="size()" aria-hidden="true">
      @for (state of data().modules; track $index) {
        <span [attr.data-state]="state" [style.animation-delay.ms]="delay($index)"></span>
      }
    </div>
    @if (data().each > 1) {
      <p>Un carré représente {{ data().each }} agents.</p>
    }
  `,
  styles: `
    .matrix {
      --module: 22px;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(var(--module), 1fr));
      gap: calc(var(--module) * 0.24);
    }
    [data-size='m'] {
      --module: 17px;
    }
    [data-size='s'] {
      --module: 12px;
    }
    span {
      aspect-ratio: 1;
      max-width: calc(var(--module) * 1.35);
      border-radius: 26%;
      animation: module-in 260ms var(--pq-ease-out-expo) backwards;
      transition: background-color var(--pq-dur-slow) ease;
    }
    [data-state='ontime'] {
      background: var(--pq-success);
    }
    [data-state='late'] {
      background: var(--pq-highlight);
    }
    [data-state='absent'] {
      box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--pq-danger) 70%, transparent);
    }
    [data-state='excused'] {
      background: var(--pq-surface-2);
    }
    p {
      margin: 10px 0 0;
      color: var(--pq-text-muted);
      font-size: 0.75rem;
    }
    @keyframes module-in {
      from {
        opacity: 0;
        transform: scale(0.5);
      }
    }
    :host-context([data-motion='reduced']) span,
    :host-context([data-motion-lite]) span {
      animation: none;
    }
  `,
})
export class PresenceMatrix {
  readonly expected = input.required<number>();
  readonly present = input.required<number>();
  readonly late = input.required<number>();
  readonly absent = input.required<number>();

  protected readonly data = computed(() =>
    presenceModules({
      expected: this.expected(),
      present: this.present(),
      late: this.late(),
      absent: this.absent(),
    }),
  );
  protected readonly size = computed(() => {
    const n = this.data().modules.length;
    return n <= 40 ? 'l' : n <= 130 ? 'm' : 's';
  });

  /** The whole matrix settles in under half a second, whatever the head count. */
  protected delay(index: number): number {
    return Math.round((index / Math.max(1, this.data().modules.length)) * 240);
  }
}
