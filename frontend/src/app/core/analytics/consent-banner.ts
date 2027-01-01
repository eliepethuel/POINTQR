import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Analytics } from './analytics';

/** Asks before measuring anything; refusing is as easy as accepting. */
@Component({
  selector: 'pq-consent-banner',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (analytics.asking()) {
      <section class="consent" aria-labelledby="consent-title">
        <p id="consent-title"><strong>Pouvons-nous compter votre visite ?</strong></p>
        <p>
          Google Analytics nous aide à savoir quelles pages sont utiles. Aucune publicité, rien dans
          votre espace de travail. <a routerLink="/confidentialite">En savoir plus</a>
        </p>
        <div>
          <button type="button" class="pq-btn" (click)="analytics.answer('no')">Refuser</button>
          <button type="button" class="pq-btn" (click)="analytics.answer('yes')">Accepter</button>
        </div>
      </section>
    }
  `,
  styles: `
    .consent {
      position: fixed;
      left: max(16px, env(safe-area-inset-left));
      bottom: max(16px, env(safe-area-inset-bottom));
      z-index: 940;
      display: grid;
      gap: 10px;
      width: min(400px, calc(100vw - 32px));
      padding: 18px 20px;
      border: 1px solid var(--pq-border-strong);
      border-radius: 16px;
      background: var(--pq-surface);
      box-shadow: var(--pq-shadow);
      font-size: 0.875rem;
      line-height: 1.5;
    }
    p {
      margin: 0;
    }
    a {
      color: var(--pq-accent-text);
      text-underline-offset: 3px;
    }
    div {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
  `,
})
export class ConsentBanner {
  protected readonly analytics = inject(Analytics);
}
