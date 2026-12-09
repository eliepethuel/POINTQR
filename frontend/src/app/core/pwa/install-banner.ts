import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { PwaInstall } from './pwa-install';

/** « Installer l'application » card: the browser dialog where there is one, else the guide. */
@Component({
  selector: 'pq-install-banner',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (pwa.offer()) {
      <aside class="install pq-card" aria-label="Installer l'application">
        <img src="icons/icon-192.png" alt="" width="40" height="40" />
        <p>
          <strong>Installez PointQR</strong>
          <span>Une icône sur votre écran d'accueil, pour pointer en un geste.</span>
        </p>
        @if (pwa.canPrompt()) {
          <button type="button" class="pq-btn pq-btn-highlight pq-btn-sm" (click)="pwa.install()">
            Installer
          </button>
        } @else {
          <a class="pq-btn pq-btn-highlight pq-btn-sm" routerLink="/installer">Comment faire</a>
        }
      </aside>
    }
  `,
  styles: `
    .install {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.75rem 1rem;
      margin: 0 0 1rem;
    }
    img {
      border-radius: 10px;
      flex: none;
    }
    p {
      display: grid;
      gap: 0.125rem;
      margin: 0;
      flex: 1;
      font-size: 0.875rem;
    }
    span {
      color: var(--pq-text-muted);
    }
  `,
})
export class InstallBanner {
  protected readonly pwa = inject(PwaInstall);
}
