import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

import { type InstallPlatform, PwaInstall } from '../../core/pwa/pwa-install';
import { Solid } from '../../shared/solid';

/**
 * `/installer`: how to put PointQR on the home screen (EF-57). Safari on iPhone has no install
 * prompt, so its three steps are drawn; Android and computers also get the one-click button.
 */
@Component({
  selector: 'pq-install-page',
  imports: [Solid],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="install-page">
      <a class="brand" href="/">Point<span>QR</span></a>
      <pq-solid kind="phone" />
      <h1>Installer PointQR</h1>
      <p class="lead">
        PointQR s'installe depuis le navigateur, sans passer par un store. Une fois installé, il a
        son icône sur l'écran d'accueil et s'ouvre en plein écran.
      </p>

      @if (pwa.installed()) {
        <p class="pq-card done" role="status">PointQR est déjà installé sur cet appareil.</p>
      } @else if (pwa.canPrompt()) {
        <button type="button" class="pq-btn pq-btn-primary big" (click)="pwa.install()">
          Installer l'application
        </button>
      }

      <div class="pq-segmented" role="tablist" aria-label="Appareil">
        <button
          type="button"
          role="tab"
          [class.on]="shown() === 'ios'"
          [attr.aria-selected]="shown() === 'ios'"
          (click)="shown.set('ios')"
        >
          iPhone
        </button>
        <button
          type="button"
          role="tab"
          [class.on]="shown() === 'android'"
          [attr.aria-selected]="shown() === 'android'"
          (click)="shown.set('android')"
        >
          Android
        </button>
        <button
          type="button"
          role="tab"
          [class.on]="shown() === 'desktop'"
          [attr.aria-selected]="shown() === 'desktop'"
          (click)="shown.set('desktop')"
        >
          Ordinateur
        </button>
      </div>

      @switch (shown()) {
        @case ('ios') {
          <ol class="steps">
            <li>
              <span class="n">1</span>
              <p>
                Ouvrez cette page dans <strong>Safari</strong> (pas dans Chrome ni dans WhatsApp).
              </p>
            </li>
            <li>
              <span class="n">2</span>
              <p>
                Touchez le bouton <strong>Partager</strong>
                <svg
                  viewBox="0 0 24 24"
                  width="22"
                  height="22"
                  aria-label="icône Partager"
                  role="img"
                >
                  <path
                    d="M12 3v12M7.5 7.5 12 3l4.5 4.5M6 11H5v10h14V11h-1"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
                en bas de l'écran.
              </p>
            </li>
            <li>
              <span class="n">3</span>
              <p>
                Choisissez <strong>Sur l'écran d'accueil</strong>
                <svg
                  viewBox="0 0 24 24"
                  width="22"
                  height="22"
                  aria-label="icône Ajouter"
                  role="img"
                >
                  <rect
                    x="4"
                    y="4"
                    width="16"
                    height="16"
                    rx="4"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                  />
                  <path
                    d="M12 8.5v7M8.5 12h7"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                  /></svg
                >, puis <strong>Ajouter</strong>.
              </p>
            </li>
          </ol>
          <p class="note">
            Les notifications sur iPhone demandent iOS 16.4 ou plus récent et l'application
            installée.
          </p>
        }
        @case ('android') {
          <ol class="steps">
            <li>
              <span class="n">1</span>
              <p>Ouvrez cette page dans <strong>Chrome</strong>.</p>
            </li>
            <li>
              <span class="n">2</span>
              <p>
                Touchez <strong>Installer l'application</strong> ci-dessus, ou le menu
                <strong>⋮</strong> puis <strong>Installer l'application</strong>.
              </p>
            </li>
            <li>
              <span class="n">3</span>
              <p>Confirmez : l'icône PointQR apparaît sur l'écran d'accueil.</p>
            </li>
          </ol>
        }
        @case ('desktop') {
          <ol class="steps">
            <li>
              <span class="n">1</span>
              <p>Ouvrez PointQR dans <strong>Chrome</strong> ou <strong>Edge</strong>.</p>
            </li>
            <li>
              <span class="n">2</span>
              <p>
                Cliquez sur l'icône d'installation à droite de la barre d'adresse, ou sur
                <strong>Installer l'application</strong> ci-dessus.
              </p>
            </li>
          </ol>
        }
      }

      <p class="note">
        Si vous effacez les données du navigateur, votre téléphone devra être activé à nouveau : un
        administrateur validera la demande.
      </p>
      <a class="pq-btn" href="/agent">Aller au pointage</a>
    </main>
  `,
  styles: `
    pq-solid {
      width: 132px;
      margin: 4px 0 -4px -10px;
    }
    .install-page {
      max-width: 36rem;
      margin: 0 auto;
      padding: max(20px, env(safe-area-inset-top)) 20px calc(40px + env(safe-area-inset-bottom));
      display: grid;
      gap: 18px;
    }
    .brand {
      display: inline-block;
      font: 700 1.25rem / 44px var(--pq-font-display);
      text-decoration: none;
      color: inherit;
    }
    .brand span {
      color: var(--pq-accent);
    }
    h1 {
      margin: 8px 0 0;
      font: 700 clamp(1.75rem, 7vw, 2.25rem) / 1.1 var(--pq-font-display);
      letter-spacing: -0.02em;
    }
    .lead,
    .note {
      color: var(--pq-text-muted);
      margin: 0;
    }
    .big {
      justify-self: start;
    }
    .pq-segmented {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      justify-self: stretch;
    }
    .steps {
      list-style: none;
      padding: 0;
      margin: 0;
      display: grid;
      gap: 0;
    }
    .steps li {
      display: flex;
      gap: 0.75rem;
      align-items: center;
      padding: 16px 0;
      border-bottom: 1px solid var(--pq-border);
    }
    .steps p {
      margin: 0;
    }
    .steps svg {
      display: inline-block;
      vertical-align: middle;
    }
    .n {
      flex: none;
      display: grid;
      place-items: center;
      width: 36px;
      height: 36px;
      border-radius: 10px;
      font-weight: 700;
      background: var(--pq-accent-fill);
      color: #fff;
    }
  `,
})
export class InstallPage {
  protected readonly pwa = inject(PwaInstall);
  protected readonly shown = signal<InstallPlatform>(this.pwa.platform);
}
