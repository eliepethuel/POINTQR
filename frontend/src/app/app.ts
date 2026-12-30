import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { LoadFailurePanel } from './core/routing/load-failure';
import { UpdateBanner } from './core/update/update-banner';
import { ConfirmHost } from './shared/ui/confirm';

@Component({
  selector: 'pq-root',
  imports: [RouterOutlet, LoadFailurePanel, UpdateBanner, ConfirmHost],
  template: `<router-outlet /><pq-load-failure /><pq-update-banner /><pq-confirm-host />`,
})
export class App {}
