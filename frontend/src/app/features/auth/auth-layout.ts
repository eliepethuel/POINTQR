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
          class="pq-cascade"
          [class.wide]="wide()"
          [class.pq-shake]="shake()"
          [attr.aria-labelledby]="labelledby()"
        >
          @if (outcome(); as o) {
            <span class="outcome" [attr.data-tone]="o" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4">
                @switch (o) {
                  @case ('success') {
                    <path pathLength="1" d="m5 12.5 4.5 4.5L19 7.5" />
                  }
                  @case ('danger') {
                    <path pathLength="1" d="M12 6v7.5" />
                    <path pathLength="1" d="M12 17.4v.2" />
                  }
                  @default {
                    <path pathLength="1" d="M4 7h16v11H4zl8 6 8-6" />
                  }
                }
              </svg>
            </span>
          }
          <ng-content />
        </section>
      </div>
      <aside aria-label="PointQR en bref">
        <span class="floor" aria-hidden="true"></span>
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
    }
    /* What just happened, before the words that explain it. */
    .outcome {
      display: grid;
      place-items: center;
      width: 64px;
      height: 64px;
      margin-bottom: 4px;
      border-radius: 28%;
      background: color-mix(in srgb, var(--tone) 14%, transparent);
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tone) 24%, transparent);
      color: var(--tone);
    }
    .outcome svg {
      width: 32px;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .outcome path {
      stroke-dasharray: 1;
      animation: draw 600ms 220ms var(--pq-ease-out-expo) backwards;
    }
    section.wide {
      width: min(560px, 100%);
    }
    aside {
      display: none;
    }
    @keyframes draw {
      from {
        stroke-dashoffset: 1;
      }
    }
    @keyframes rise {
      from {
        opacity: 0;
        transform: translateY(18px);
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
        top: 14px;
        height: calc(100svh - 28px);
        margin: 14px 14px 14px 0;
        overflow: hidden;
        isolation: isolate;
        display: grid;
        align-content: center;
        gap: 28px;
        padding: 40px clamp(32px, 4vw, 72px);
        border: 1px solid var(--pq-border);
        border-radius: var(--pq-radius-xl);
        background: var(--pq-hero);
        box-shadow: var(--pq-shadow-card);
      }
      aside > * {
        animation: rise 700ms var(--pq-ease-out-expo) backwards;
      }
      .line {
        animation-delay: 90ms;
      }
      aside ul {
        animation-delay: 170ms;
      }
      /* The ground the object stands on: a sheet of QR modules, seen from above. */
      .floor {
        position: absolute;
        z-index: -1;
        inset: 14% -30% 34%;
        background: repeating-conic-gradient(var(--pq-accent-line) 0 25%, transparent 0 50%) 0 0 /
          56px 56px;
        -webkit-mask: radial-gradient(closest-side, #000, transparent);
        mask: radial-gradient(closest-side, #000, transparent);
        transform: perspective(700px) rotateX(58deg);
        opacity: 0.5;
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
      .outcome path,
      aside > * {
        animation: none;
      }
    }
    :host-context([data-motion='reduced']) :is(.outcome path, aside > *) {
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
  /** Result of what was just asked: a mark drawn above the heading. */
  readonly outcome = input<'success' | 'danger' | 'info' | null>(null);
}
