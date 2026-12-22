import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

import { type InstallPlatform, PwaInstall } from '../../core/pwa/pwa-install';

/**
 * `/installer`: how to put PointQR on the home screen (EF-57). Safari on iPhone has no install
 * prompt, so its three steps are drawn; Android and computers also get the one-click button.
 */
@Component({
  selector: 'pq-install-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="install-page">
      <a class="brand" href="/">Point<span>QR</span></a>
      <h1>Installer PointQR</h1>
      <p class="lead">
        PointQR s'installe depuis le navigateur, sans passer par un store. Une fois installé, il a
        son icône sur l'écran d'accueil et s'ouvre en plein écran.
      </p>

      @if (pwa.installed()) {
        <p class="pq-card done" role="status">PointQR est déjà installé sur cet appareil.</p>
      } @else if (pwa.canPrompt()) {
        <button type="button" class="pq-btn pq-btn-highlight big" (click)="pwa.install()">
          Installer l'application
        </button>
      }

      <div class="tabs" role="tablist" aria-label="Appareil">
        <button
          type="button"
          role="tab"
          [attr.aria-selected]="shown() === 'ios'"
          (click)="shown.set('ios')"
        >
          iPhone
        </button>
        <button
          type="button"
          role="tab"
          [attr.aria-selected]="shown() === 'android'"
          (click)="shown.set('android')"
        >
          Android
        </button>
        <button
          type="button"
          role="tab"
          [attr.aria-selected]="shown() === 'desktop'"
          (click)="shown.set('desktop')"
        >
          Ordinateur
        </button>
      </div>

      @switch (shown()) {
        @case ('ios') {
          <ol class="steps">
            <li class="pq-card">
              <span class="n">1</span>
              <p>
                Ouvrez cette page dans <strong>Safari</strong> (pas dans Chrome ni dans WhatsApp).
              </p>
            </li>
            <li class="pq-card">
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
            <li class="pq-card">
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
            <li class="pq-card">
              <span class="n">1</span>
              <p>Ouvrez cette page dans <strong>Chrome</strong>.</p>
            </li>
            <li class="pq-card">
              <span class="n">2</span>
              <p>
                Touchez <strong>Installer l'application</strong> ci-dessus, ou le menu
                <strong>⋮</strong> puis <strong>Installer l'application</strong>.
              </p>
            </li>
            <li class="pq-card">
              <span class="n">3</span>
              <p>Confirmez : l'icône PointQR apparaît sur l'écran d'accueil.</p>
            </li>
          </ol>
        }
        @case ('desktop') {
          <ol class="steps">
            <li class="pq-card">
              <span class="n">1</span>
              <p>Ouvrez PointQR dans <strong>Chrome</strong> ou <strong>Edge</strong>.</p>
            </li>
            <li class="pq-card">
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
      <a class="pq-btn pq-btn-ghost" href="/agent">Aller au pointage</a>
    </main>
  `,
  styles: `
    .install-page {
      max-width: 34rem;
      margin: 0 auto;
      padding: 2rem 1.25rem 3rem;
      display: grid;
      gap: 1rem;
    }
    .brand {
      font-weight: 700;
      text-decoration: none;
      color: inherit;
    }
    .brand span {
      color: var(--pq-highlight);
    }
    h1 {
      margin: 0;
      font-size: 1.75rem;
      font-weight: 700;
    }
    .lead,
    .note {
      color: var(--pq-text-muted);
      margin: 0;
    }
    .big {
      justify-self: start;
    }
    .tabs {
      display: flex;
      gap: 0.5rem;
    }
    .tabs button {
      flex: 1;
      padding: 0.5rem;
      border-radius: 999px;
      border: 1px solid currentColor;
      background: none;
      color: inherit;
      opacity: 0.6;
      cursor: pointer;
    }
    .tabs button[aria-selected='true'] {
      opacity: 1;
      font-weight: 600;
    }
    .steps {
      list-style: none;
      padding: 0;
      margin: 0;
      display: grid;
      gap: 0.75rem;
    }
    .steps li {
      display: flex;
      gap: 0.75rem;
      align-items: center;
      padding: 0.875rem 1rem;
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
      width: 2rem;
      height: 2rem;
      border-radius: 50%;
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
