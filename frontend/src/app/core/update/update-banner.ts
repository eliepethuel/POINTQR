import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { AppUpdates } from './app-updates';

/** « Une nouvelle version est disponible » at the bottom of the back-office and public pages. */
@Component({
  selector: 'pq-update-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible()) {
      <aside class="update pq-pop-in" role="status" aria-live="polite">
        <span class="dot" aria-hidden="true"></span>
        <p>Une nouvelle version de PointQR est disponible.</p>
        <button
          type="button"
          class="pq-btn pq-btn-highlight pq-btn-sm"
          (click)="updates.applyNow()"
        >
          Recharger
        </button>
        <button type="button" class="later" (click)="later.set(true)" aria-label="Plus tard">
          ×
        </button>
      </aside>
    }
  `,
  styles: `
    .update {
      position: fixed;
      left: 50%;
      bottom: max(16px, env(safe-area-inset-bottom));
      z-index: 950;
      display: flex;
      align-items: center;
      gap: 10px;
      width: min(560px, calc(100vw - 24px));
      padding: 10px 12px 10px 16px;
      transform: translateX(-50%);
      border: 1px solid rgb(124 92 255 / 0.5);
      border-radius: 14px;
      background: var(--pq-surface);
      box-shadow: var(--pq-shadow);
      font-size: 0.875rem;
    }
    p {
      flex: 1;
      margin: 0;
    }
    .dot {
      flex: none;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--pq-highlight);
    }
    .later {
      flex: none;
      width: 32px;
      height: 32px;
      border: 0;
      border-radius: 8px;
      background: none;
      color: var(--pq-text-muted);
      font-size: 1.25rem;
      cursor: pointer;
    }
    .later:hover {
      color: var(--pq-text);
    }
  `,
})
export class UpdateBanner {
  protected readonly updates = inject(AppUpdates);
  /** « Plus tard »: hidden until the next page load, which takes the new version anyway. */
  protected readonly later = signal(false);
  protected readonly visible = computed(
    () => this.updates.ready() && !this.later() && this.updates.mode() === 'banner',
  );
}
