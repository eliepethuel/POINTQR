import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { AppUpdates } from './app-updates';

/** « Nouvelle version disponible » at the bottom of the back-office and public pages: a tap updates. */
@Component({
  selector: 'pq-update-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible()) {
      <aside class="update pq-pop-in" role="status" aria-live="polite">
        <button type="button" class="apply" (click)="updates.applyNow()">
          <span class="dot" aria-hidden="true"></span>
          <span class="text">Nouvelle version disponible</span>
          <span class="pq-btn pq-btn-highlight pq-btn-sm">Mettre à jour</span>
        </button>
        <button type="button" class="later" (click)="later.set(true)" aria-label="Plus tard">
          ×
        </button>
      </aside>
    }
  `,
  styles: `
    /* Centred with margins, not with transform: the entrance animation animates transform and
       used to push the banner half off the screen on phones (buttons out of reach). */
    .update {
      position: fixed;
      left: 0;
      right: 0;
      bottom: calc(max(16px, env(safe-area-inset-bottom)) + var(--pq-toast-offset, 0px));
      z-index: 950;
      display: flex;
      align-items: center;
      gap: 6px;
      width: min(560px, calc(100vw - 24px));
      margin-inline: auto;
      padding: 6px 6px 6px 8px;
      border: 1px solid color-mix(in srgb, var(--pq-accent) 50%, transparent);
      border-radius: 14px;
      background: var(--pq-surface);
      box-shadow: var(--pq-shadow);
      font-size: 0.875rem;
    }
    .apply {
      flex: 1;
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
      padding: 6px 8px;
      border: 0;
      border-radius: 10px;
      background: none;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .text {
      flex: 1;
      min-width: 0;
    }
    .apply .pq-btn {
      flex: none;
    }
    .dot {
      flex: none;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--pq-highlight-solid);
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
