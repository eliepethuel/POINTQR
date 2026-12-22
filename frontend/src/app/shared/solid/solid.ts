import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
} from '@angular/core';

import { MotionService } from '../motion';

import { type SolidKind, blocksOf } from './models';

/**
 * An object in three dimensions, drawn with CSS only: its blocks fall into place one after the
 * other while it turns, then it holds still. Decorative (hidden from screen readers). The width
 * of the host sets its size. Only the three faces in view exist: it never turns further.
 */
@Component({
  selector: 'pq-solid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    <div class="view">
      <div class="lean">
        <div class="object">
          @for (block of blocks(); track block.id) {
            <div
              class="block"
              [attr.data-tone]="block.tone"
              [style]="block.style"
              [style.animation-delay.ms]="block.delay"
            >
              <i class="front"></i><i class="right"></i><i class="top"></i>
            </div>
          }
        </div>
      </div>
    </div>
  `,
  styleUrl: './solid.css',
})
export class Solid {
  readonly kind = input.required<SolidKind>();
  /** Share of the object already built, from 0 to 1 (steps of a form). */
  readonly built = input(1);
  /** The object leans towards the mouse. For the large ones, on computers only. */
  readonly follows = input(false);

  private readonly motion = inject(MotionService);

  protected readonly blocks = computed(() => {
    const kind = this.kind();
    const all = blocksOf(kind);
    return all
      .slice(0, Math.max(1, Math.ceil(all.length * this.built())))
      .map(([x, y, z, w, h, d, tone], i) => ({
        id: `${kind}${i}`,
        tone,
        delay: 80 + i * 55,
        // CSS counts downwards: the top of the block is at -(y + h).
        style: `--x:${x}em;--y:${-(y + h)}em;--z:${z}em;--w:${w}em;--h:${h}em;--d:${d}em`,
      }));
  });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (!this.follows() || this.motion.coarse() || this.motion.lite()) return;
      let frame = 0;
      const onMove = (event: PointerEvent) => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          const still = this.motion.reduced();
          const x = still ? 0 : event.clientX / innerWidth - 0.5;
          const y = still ? 0 : event.clientY / innerHeight - 0.5;
          host.style.setProperty('--lean-y', `${(x * 26).toFixed(1)}deg`);
          host.style.setProperty('--lean-x', `${(-y * 14).toFixed(1)}deg`);
        });
      };
      window.addEventListener('pointermove', onMove, { passive: true });
      destroyRef.onDestroy(() => {
        cancelAnimationFrame(frame);
        window.removeEventListener('pointermove', onMove);
      });
    });
  }
}
