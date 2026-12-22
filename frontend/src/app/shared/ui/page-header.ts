import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';

import { Solid, solidFor } from '../solid';

@Component({
  selector: 'pq-page-header',
  imports: [Solid],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="head">
      <pq-solid [kind]="object" />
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
      gap: 14px 24px;
      align-items: center;
      justify-content: space-between;
      margin-bottom: var(--pq-head-gap, 20px);
    }
    pq-solid {
      flex: none;
      width: 76px;
      margin: -6px -10px -6px -6px;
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
    @media (max-width: 600px) {
      .head {
        gap: 12px 14px;
      }
      pq-solid {
        width: 56px;
        align-self: flex-start;
        margin: 0 -4px 0 -4px;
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
