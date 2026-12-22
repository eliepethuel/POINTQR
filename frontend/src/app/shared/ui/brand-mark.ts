import { ChangeDetectionStrategy, Component } from '@angular/core';

/** The logo mark, its modules coming together once. Decorative: the name is written next to it. */
@Component({
  selector: 'pq-brand-mark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="84 80 338 338" aria-hidden="true">
      <rect x="100" y="96" width="60" height="60" rx="14" />
      <rect x="100" y="176" width="60" height="60" rx="14" />
      <rect x="100" y="256" width="60" height="60" rx="14" />
      <rect x="100" y="336" width="60" height="60" rx="14" />
      <rect class="ring" x="204" y="114" width="184" height="184" rx="39" />
      <rect class="core" x="258" y="168" width="76" height="76" rx="16" />
      <circle class="core" cx="376" cy="366" r="30" />
    </svg>
  `,
  styles: `
    :host {
      display: block;
    }
    svg {
      display: block;
      width: 100%;
      height: auto;
    }
    svg > * {
      fill: var(--pq-accent);
      transform-box: fill-box;
      transform-origin: center;
      animation: assemble var(--pq-dur-slow) var(--pq-ease-out-expo) backwards;
    }
    svg > .ring {
      fill: none;
      stroke: var(--pq-accent);
      stroke-width: 36;
    }
    svg > .core {
      fill: var(--pq-highlight-solid);
    }
    svg > :nth-child(2) {
      animation-delay: 40ms;
    }
    svg > :nth-child(3) {
      animation-delay: 80ms;
    }
    svg > :nth-child(4) {
      animation-delay: 120ms;
    }
    svg > :nth-child(5) {
      animation-delay: 160ms;
    }
    svg > :nth-child(6) {
      animation-delay: 240ms;
    }
    svg > :nth-child(7) {
      animation-delay: 300ms;
    }
    /* Seen large: the modules come from further away, each from its own side. */
    :host(.scattered) svg {
      overflow: visible;
    }
    :host(.scattered) svg > * {
      animation-name: gather;
      animation-duration: 900ms;
    }
    :host(.scattered) :nth-child(1) {
      --from: -190px, -120px;
    }
    :host(.scattered) :nth-child(2) {
      --from: -330px, 10px;
    }
    :host(.scattered) :nth-child(3) {
      --from: -240px, 140px;
    }
    :host(.scattered) :nth-child(4) {
      --from: -120px, 250px;
    }
    :host(.scattered) :nth-child(5) {
      --from: 260px, -190px;
    }
    :host(.scattered) :nth-child(6) {
      --from: 330px, 90px;
    }
    :host(.scattered) :nth-child(7) {
      --from: 210px, 230px;
    }
    @media (prefers-reduced-motion: reduce) {
      :host(.scattered) svg > * {
        animation: none;
      }
    }
    :host-context([data-motion='reduced']) svg > * {
      animation: none;
    }
    @keyframes gather {
      from {
        opacity: 0;
        transform: translate(var(--from)) rotate(80deg) scale(0.5);
      }
    }
    @keyframes assemble {
      from {
        opacity: 0;
        transform: scale(0.6);
      }
    }
  `,
})
export class BrandMark {}
