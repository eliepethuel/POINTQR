import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, InjectionToken, inject, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';

/** How the page reloads itself: a token so the tests can watch it instead. */
export const RELOAD_PAGE = new InjectionToken<() => void>('RELOAD_PAGE', {
  providedIn: 'root',
  factory: () => {
    const doc = inject(DOCUMENT);
    return () => doc.location.reload();
  },
});

/** Every 30 minutes: screens that stay open for days (kiosks, back-office tabs) still notice. */
export const CHECK_EVERY_MS = 30 * 60 * 1000;
/** While a screen is busy (a scan in progress), the reload waits and tries again. */
export const RETRY_EVERY_MS = 5_000;

/** Where a new version is applied on its own, and when. */
export type UpdateMode = 'banner' | 'when-idle' | 'when-hidden';

/**
 * New versions of the application (the service worker keeps the screens for offline use, so a
 * deployment only shows at the next opening). Back-office: a banner offers to reload. Kiosk:
 * reloads itself as soon as no scan is in progress (its offline queue is in IndexedDB). Agent
 * app: reloads itself when it goes to the background, so the agent never loses a screen.
 */
@Injectable({ providedIn: 'root' })
export class AppUpdates {
  private readonly sw = inject(SwUpdate);
  private readonly doc = inject(DOCUMENT);
  private readonly reload = inject(RELOAD_PAGE);
  private readonly busyChecks = new Set<() => boolean>();
  private retry: ReturnType<typeof setTimeout> | undefined;

  /** A new version is downloaded and will be used at the next load. */
  readonly ready = signal(false);

  constructor() {
    if (!this.sw.isEnabled) return; // development: no service worker, nothing cached
    const destroyRef = inject(DestroyRef);
    const subscription = this.sw.versionUpdates.subscribe((event) => {
      if (event.type === 'VERSION_READY') {
        this.ready.set(true);
        this.applyIfAllowed();
      }
    });
    // The cached copy is broken (files deleted on the server): a clean reload, not a blank page.
    const broken = this.sw.unrecoverable.subscribe(() => this.reload());
    const timer = setInterval(() => void this.check(), CHECK_EVERY_MS);
    const onVisibility = () => {
      if (this.doc.visibilityState === 'visible') void this.check();
      this.applyIfAllowed();
    };
    this.doc.addEventListener('visibilitychange', onVisibility);
    destroyRef.onDestroy(() => {
      subscription.unsubscribe();
      broken.unsubscribe();
      clearInterval(timer);
      clearTimeout(this.retry);
      this.doc.removeEventListener('visibilitychange', onVisibility);
    });
  }

  /** Banner in the back-office; automatic on the kiosk and in the agent app. */
  mode(): UpdateMode {
    const path = this.doc.location.pathname;
    if (path.startsWith('/kiosk')) return 'when-idle';
    if (path.startsWith('/agent')) return 'when-hidden';
    return 'banner';
  }

  /** Delays the automatic reload while ``isBusy()`` (a scan being sent, a result on screen). */
  holdWhile(isBusy: () => boolean): () => void {
    this.busyChecks.add(isBusy);
    return () => this.busyChecks.delete(isBusy);
  }

  /** « Recharger » in the banner. */
  applyNow(): void {
    this.reload();
  }

  private async check(): Promise<void> {
    try {
      await this.sw.checkForUpdate();
    } catch {
      // Offline or server unreachable: the next check will do.
    }
  }

  private applyIfAllowed(): void {
    clearTimeout(this.retry);
    const mode = this.mode();
    if (!this.ready() || mode === 'banner') return;
    if (mode === 'when-hidden' && this.doc.visibilityState !== 'hidden') return;
    if ([...this.busyChecks].some((isBusy) => isBusy())) {
      this.retry = setTimeout(() => this.applyIfAllowed(), RETRY_EVERY_MS);
      return;
    }
    this.reload();
  }
}
