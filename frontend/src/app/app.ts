import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { MEASUREMENT_ID } from './core/analytics/config';
import { ConsentBanner } from './core/analytics/consent-banner';
import { LoadFailurePanel } from './core/routing/load-failure';
import { UpdateBanner } from './core/update/update-banner';
import { ConfirmHost } from './shared/ui/confirm';

@Component({
  selector: 'pq-root',
  imports: [RouterOutlet, LoadFailurePanel, UpdateBanner, ConfirmHost, ConsentBanner],
  template: `
    <router-outlet /><pq-load-failure /><pq-update-banner /><pq-confirm-host />
    @if (measured) {
      @defer (on idle) {
        <pq-consent-banner />
      }
    }
  `,
})
export class App {
  protected readonly measured = MEASUREMENT_ID !== '';
}
