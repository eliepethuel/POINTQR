import { DOCUMENT } from '@angular/common';
import type { HttpInterceptorFn } from '@angular/common/http';
import { Injectable, effect, inject, signal } from '@angular/core';
import { finalize } from 'rxjs';

/** Requests on their way: what the buttons and the top line of the screen show as « at work ». */
@Injectable({ providedIn: 'root' })
export class Activity {
  readonly pending = signal(0);
}

export const activityInterceptor: HttpInterceptorFn = (request, next) => {
  const activity = inject(Activity);
  activity.pending.update((n) => n + 1);
  return next(request).pipe(finalize(() => activity.pending.update((n) => n - 1)));
};

/**
 * A button that disables itself while its request runs gets a wheel (`aria-busy`), on every page
 * and without a word in the pages: the button clicked is watched until it answers again.
 */
@Injectable({ providedIn: 'root' })
export class ButtonFeedback {
  private readonly activity = inject(Activity);
  private button: HTMLButtonElement | null = null;
  private readonly observer: MutationObserver | null;

  constructor() {
    const document = inject(DOCUMENT);
    this.observer =
      typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => this.update());
    // Capture: the button must be watched before its own handler disables it.
    document.addEventListener(
      'click',
      (e) => this.watch((e.target as Element | null)?.closest?.('button')),
      true,
    );
    document.addEventListener('submit', (e) => this.watch(e.submitter), true);
    effect(() => {
      if (!this.activity.pending()) this.release();
    });
  }

  private watch(target: Element | null | undefined): void {
    if (!(target instanceof HTMLButtonElement) || !target.classList.contains('pq-btn')) return;
    if (target === this.button) return;
    this.release();
    this.button = target;
    this.observer?.observe(target, { attributes: true, attributeFilter: ['disabled'] });
  }

  private update(): void {
    const working = Boolean(this.button?.disabled) && this.activity.pending() > 0;
    if (working) this.button?.setAttribute('aria-busy', 'true');
    else this.button?.removeAttribute('aria-busy');
  }

  /** Everything has answered: also for a button left disabled by an emptied form. */
  private release(): void {
    this.observer?.disconnect();
    this.button?.removeAttribute('aria-busy');
    this.button = null;
  }
}
