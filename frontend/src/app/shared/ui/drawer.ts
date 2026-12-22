import { A11yModule } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { LucideX } from '@lucide/angular';

/** Side panel (a sheet from the bottom on phones); traps focus, closes on Escape or backdrop. */
@Component({
  selector: 'pq-drawer',
  imports: [A11yModule, LucideX],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'open() && closed.emit()' },
  template: `
    @if (open()) {
      <div class="backdrop" (click)="closed.emit()" aria-hidden="true"></div>
      <aside
        class="panel"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="title()"
        cdkTrapFocus
        [cdkTrapFocusAutoCapture]="true"
      >
        <header>
          <h2>{{ title() }}</h2>
          <button
            type="button"
            class="pq-btn pq-btn-ghost pq-btn-icon"
            (click)="closed.emit()"
            aria-label="Fermer"
          >
            <svg lucideX [size]="20"></svg>
          </button>
        </header>
        <div class="body"><ng-content /></div>
      </aside>
    }
  `,
  styles: `
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: var(--pq-z-drawer);
      background: var(--pq-scrim);
      animation: fade var(--pq-dur-base) ease both;
    }
    .panel {
      position: fixed;
      top: 0;
      right: 0;
      bottom: 0;
      z-index: calc(var(--pq-z-drawer) + 1);
      width: min(520px, 100vw);
      display: flex;
      flex-direction: column;
      background: var(--pq-surface);
      border-left: 1px solid var(--pq-border);
      box-shadow: var(--pq-shadow);
      transform-origin: 100% 50%;
      animation: slide 420ms var(--pq-ease-out-expo) both;
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 12px 12px 20px;
      border-bottom: 1px solid var(--pq-border);
    }
    h2 {
      margin: 0;
      font: 600 1.15rem var(--pq-font-display);
    }
    .body {
      padding: 20px 20px calc(20px + env(safe-area-inset-bottom));
      overflow: auto;
      overscroll-behavior: contain;
      flex: 1;
    }
    @media (max-width: 720px) {
      .panel {
        top: auto;
        left: 0;
        width: auto;
        max-height: calc(100dvh - 24px - env(safe-area-inset-top));
        border-left: 0;
        border-top: 1px solid var(--pq-border-strong);
        border-radius: 20px 20px 0 0;
        animation-name: rise;
      }
    }
    @keyframes slide {
      from {
        transform: perspective(1400px) translateX(100%) rotateY(-28deg);
      }
    }
    @keyframes rise {
      from {
        transform: translateY(100%);
      }
    }
    @keyframes fade {
      from {
        opacity: 0;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .panel,
      .backdrop {
        animation: none;
      }
    }
  `,
})
export class Drawer {
  readonly open = input(false);
  readonly title = input('');
  readonly closed = output();
}
