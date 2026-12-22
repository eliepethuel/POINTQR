import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { Solid, type SolidKind } from '../../shared/solid';

/**
 * Frame of every page around the account (sign-in, sign-up, activation, joining, contact): the
 * form on one side, an object of the page and what protects the user on the other. That side only
 * exists where the screen has room for it: on a phone the object is small, beside the logo.
 */
@Component({
  selector: 'pq-auth-layout',
  imports: [Solid],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main>
      <div class="side">
        <div class="top">
          <a class="brand" href="/">Point<span>QR</span></a>
          <pq-solid [class.pq-shake]="shake()" [kind]="scene()" [built]="built()" />
        </div>
        <section
          [class.wide]="wide()"
          [class.pq-shake]="shake()"
          [attr.aria-labelledby]="labelledby()"
        >
          <ng-content />
        </section>
      </div>
      <aside aria-label="PointQR en bref">
        <pq-solid [class.pq-shake]="shake()" [kind]="scene()" [built]="built()" [follows]="true" />
        <p class="line">Le pointage qui ne ment pas.</p>
        <ul>
          <li>L’heure enregistrée est celle de PointQR, jamais celle du téléphone.</li>
          <li>Aucune empreinte ni photo du visage.</li>
          <li>Vos données ne sont visibles que par votre organisation.</li>
        </ul>
      </aside>
    </main>
  `,
  styles: `
    main {
      min-height: 100svh;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
    }
    .side {
      display: grid;
      grid-template-rows: auto 1fr;
      gap: 24px;
      padding: max(20px, env(safe-area-inset-top)) max(20px, env(safe-area-inset-right))
        max(28px, env(safe-area-inset-bottom)) max(20px, env(safe-area-inset-left));
    }
    .top {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .top pq-solid {
      width: 72px;
      margin-block: -6px;
    }
    .brand {
      display: inline-block;
      font: 700 1.25rem / 44px var(--pq-font-display);
      color: var(--pq-text);
      text-decoration: none;
    }
    .brand span {
      color: var(--pq-accent);
    }
    section {
      width: min(400px, 100%);
      margin-inline: auto;
      align-self: start;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 16px;
      transform-origin: 50% 0;
      animation: enter 620ms var(--pq-ease-out-expo) backwards;
    }
    section.wide {
      width: min(560px, 100%);
    }
    aside {
      display: none;
    }
    @keyframes enter {
      from {
        opacity: 0;
        transform: perspective(900px) translateY(24px) rotateX(-12deg);
      }
    }
    @media (min-width: 600px) {
      section {
        align-self: center;
      }
    }
    @media (min-width: 900px) {
      main {
        grid-template-columns: minmax(0, 1.15fr) minmax(320px, 0.85fr);
      }
      .side {
        padding: 28px 40px 40px;
      }
      aside {
        position: sticky;
        top: 0;
        height: 100svh;
        display: grid;
        align-content: center;
        gap: 28px;
        padding: 40px clamp(32px, 4vw, 72px);
        background: var(--pq-surface);
        border-left: 1px solid var(--pq-border);
      }
      .top pq-solid {
        display: none;
      }
      aside pq-solid {
        width: min(100%, 440px, 46vh);
        margin: -24px 0 -20px -24px;
      }
      .line {
        margin: 0;
        max-width: 11ch;
        font: 700 clamp(1.9rem, 2.8vw, 2.75rem) / 1.08 var(--pq-font-display);
        letter-spacing: -0.02em;
      }
      ul {
        display: grid;
        gap: 12px;
        max-width: 40ch;
        margin: 0;
        padding: 0;
        list-style: none;
        color: var(--pq-text-muted);
        line-height: 1.5;
      }
      li {
        position: relative;
        padding-left: 22px;
      }
      li::before {
        content: '';
        position: absolute;
        left: 0;
        top: 0.5em;
        width: 9px;
        height: 9px;
        border-radius: 3px;
        background: var(--pq-accent);
      }
    }
    @media (min-width: 900px) and (max-height: 620px) {
      aside pq-solid {
        display: none;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      section {
        animation: none;
      }
    }
    :host-context([data-motion='reduced']) section {
      animation: none;
    }
  `,
})
export class AuthLayout {
  /** Id of the page's heading: it names the region for screen readers. */
  readonly labelledby = input.required<string>();
  /** For the longer forms, whose fields sit two by two. */
  readonly wide = input(false);
  readonly shake = input(false);
  /** The object of the page, and how much of it is built (steps of a form). */
  readonly scene = input<SolidKind>('logo');
  readonly built = input(1);
}
