import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, type NavigationError, Router } from '@angular/router';

/**
 * A page whose files could not be loaded (network cut, version replaced on the server). Without
 * this the first page stays empty and, later on, a tap on a link does nothing.
 */
@Injectable({ providedIn: 'root' })
export class LoadFailure {
  private readonly document = inject(DOCUMENT);
  /** Address of the page that did not load; null when all is well. */
  readonly url = signal<string | null>(null);

  constructor() {
    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (!(event instanceof NavigationEnd)) return;
        this.url.set(null);
        this.removeSplash();
      });
  }

  report(error: NavigationError): void {
    this.url.set(error.url);
    this.removeSplash();
  }

  /** A whole page load: browsers remember a failed import() and would not try it again. */
  retry(): void {
    this.document.location.assign(this.url() ?? '/');
  }

  /** The logo of index.html stays until there is something to show in its place. */
  private removeSplash(): void {
    this.document.getElementById('boot')?.remove();
  }
}

@Component({
  selector: 'pq-load-failure',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (failure.url() !== null) {
      <section class="failure" role="alert">
        <h1>La page n’a pas pu se charger</h1>
        <p>Vérifiez votre connexion Internet, puis réessayez.</p>
        <button type="button" class="pq-btn pq-btn-highlight" (click)="failure.retry()">
          Réessayer
        </button>
      </section>
    }
  `,
  styles: `
    .failure {
      position: fixed;
      inset: 0;
      z-index: 960;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 16px;
      padding: 24px;
      background: var(--pq-bg);
      color: var(--pq-text);
      text-align: center;
    }
    h1 {
      font-size: 1.5rem;
    }
    p {
      color: var(--pq-text-muted);
    }
  `,
})
export class LoadFailurePanel {
  protected readonly failure = inject(LoadFailure);
}
