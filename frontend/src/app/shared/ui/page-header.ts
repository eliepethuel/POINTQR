import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';

import { Solid, solidFor } from '../solid';

@Component({
  selector: 'pq-page-header',
  imports: [Solid],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="head">
      <span class="stage"><pq-solid [kind]="object" /></span>
      <div class="titles">
        @if (eyebrow()) {
          <p class="eyebrow">{{ eyebrow() }}</p>
        }
        <h1>{{ title() }}</h1>
        @if (subtitle()) {
          <p class="subtitle">{{ subtitle() }}</p>
        }
      </div>
      <div class="actions"><ng-content /></div>
    </header>
  `,
  styles: `
    .head {
      display: flex;
      flex-wrap: wrap;
      gap: 14px 18px;
      align-items: center;
      justify-content: space-between;
      margin-bottom: var(--pq-head-gap, 24px);
    }
    /* The object of the page stands on its own module, a little larger than it. */
    .stage {
      flex: none;
      display: grid;
      place-items: center;
      width: 68px;
      height: 68px;
      border: 1px solid var(--pq-border);
      border-radius: 28%;
      background: var(--pq-hero);
      box-shadow: var(--pq-shadow-card);
    }
    pq-solid {
      width: 74px;
      margin: -14px -8px -4px;
    }
    .titles {
      flex: 1 1 220px;
      min-width: 0;
    }
    .eyebrow {
      margin: 0 0 4px;
      font-size: var(--pq-text-sm);
      color: var(--pq-text-muted);
    }
    h1 {
      margin: 0;
      font: 700 var(--pq-text-xl) / 1.15 var(--pq-font-display);
      letter-spacing: -0.02em;
      text-wrap: balance;
      overflow-wrap: anywhere;
    }
    .subtitle {
      margin: 6px 0 0;
      max-width: 68ch;
      color: var(--pq-text-muted);
      font-size: 0.9375rem;
      line-height: 1.5;
    }
    .actions {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .actions:empty {
      display: none;
    }
    /* The path is written in the top bar of large screens (features/shell). */
    @media (min-width: 901px) {
      .eyebrow {
        display: none;
      }
    }
    @media (max-width: 600px) {
      .head {
        gap: 12px 14px;
      }
      .stage {
        width: 52px;
        height: 52px;
        align-self: flex-start;
      }
      pq-solid {
        width: 58px;
      }
      .titles {
        flex-basis: calc(100% - 80px);
      }
    }
  `,
})
export class PageHeader {
  readonly title = input.required<string>();
  readonly eyebrow = input('');
  readonly subtitle = input('');
  /** Each page has its object, found from its address. */
  protected readonly object = solidFor(inject(Router).url);
}
