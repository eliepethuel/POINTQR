import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type Tone = 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'pending' | 'muted';

export interface GaugePart {
  readonly value: number;
  readonly tone: Tone;
}

/** Space left between two parts, in hundredths of the ring. */
const GAP = 1.4;

/** Start and length of each part on a ring of 100; empty parts are left out. Pure, for the tests. */
export function gaugeArcs(
  parts: readonly GaugePart[],
  total: number,
): { tone: Tone; start: number; length: number }[] {
  const shown = parts.filter((p) => p.value > 0);
  const whole = Math.max(
    total,
    shown.reduce((sum, p) => sum + p.value, 0),
  );
  if (!whole) return [];
  let start = 0;
  return shown.map((p) => {
    const share = (p.value / whole) * 100;
    const arc = { tone: p.tone, start, length: Math.max(0.6, share - (share < 99 ? GAP : 0)) };
    start += share;
    return arc;
  });
}

/**
 * A ring that draws itself: the shares of a whole, with whatever the page puts in its centre.
 * Decorative: the same figures are always written next to it or inside it.
 */
@Component({
  selector: 'pq-gauge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <circle class="track" cx="60" cy="60" r="52" />
      <g class="arcs">
        @for (arc of arcs(); track arc.tone) {
          <circle
            cx="60"
            cy="60"
            r="52"
            pathLength="100"
            [attr.data-tone]="arc.tone"
            [style.stroke-dasharray]="arc.length + ' 100'"
            [style.stroke-dashoffset]="-arc.start"
          />
        }
      </g>
    </svg>
    <div class="centre"><ng-content /></div>
  `,
  styles: `
    :host {
      position: relative;
      display: grid;
      place-items: center;
      width: var(--gauge-size, 168px);
      aspect-ratio: 1;
    }
    svg {
      grid-area: 1 / 1;
      width: 100%;
      height: 100%;
      transform: rotate(-90deg);
      animation: turn var(--pq-dur-chart) var(--pq-ease-out-expo) backwards;
    }
    circle {
      fill: none;
      stroke-width: 11;
      stroke: var(--tone, var(--pq-accent));
      transition:
        stroke-dasharray var(--pq-dur-chart) var(--pq-ease-out-expo),
        stroke-dashoffset var(--pq-dur-chart) var(--pq-ease-out-expo);
      animation: draw var(--pq-dur-chart) var(--pq-ease-out-expo) backwards;
    }
    .track {
      stroke: var(--pq-border);
      animation: none;
    }
    .centre {
      grid-area: 1 / 1;
      display: grid;
      justify-items: center;
      text-align: center;
    }
    @keyframes draw {
      from {
        stroke-dasharray: 0 100;
      }
    }
    @keyframes turn {
      from {
        transform: rotate(-140deg);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      svg,
      circle {
        animation: none;
      }
    }
    :host-context([data-motion='reduced']) :is(svg, circle) {
      animation: none;
    }
  `,
})
export class Gauge {
  readonly parts = input.required<readonly GaugePart[]>();
  /** The whole ring; by default the sum of the parts. */
  readonly total = input(0);
  protected readonly arcs = computed(() => gaugeArcs(this.parts(), this.total()));
}
