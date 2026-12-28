import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { Solid } from '../solid';

/** Illustrated empty state: a few modules assemble once on their tray, then a message. */
@Component({
  selector: 'pq-empty-state',
  imports: [Solid],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="empty pq-pop-in">
      <pq-solid kind="empty" />
      <p class="title">{{ title() }}</p>
      @if (message()) {
        <p class="message">{{ message() }}</p>
      }
      <ng-content />
    </div>
  `,
  styles: `
    .empty {
      display: grid;
      justify-items: center;
      gap: 8px;
      padding: clamp(28px, 5vw, 56px) 16px;
      text-align: center;
    }
    pq-solid {
      width: 128px;
      margin-bottom: 2px;
    }
    .title {
      margin: 0;
      font: 600 1.1875rem var(--pq-font-display);
    }
    .message {
      margin: 0;
      color: var(--pq-text-muted);
      max-width: 420px;
      line-height: 1.5;
    }
  `,
})
export class EmptyState {
  readonly title = input.required<string>();
  readonly message = input('');
}
