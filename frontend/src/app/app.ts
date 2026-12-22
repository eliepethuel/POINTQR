import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { UpdateBanner } from './core/update/update-banner';
import { ConfirmHost } from './shared/ui/confirm';

@Component({
  selector: 'pq-root',
  imports: [RouterOutlet, UpdateBanner, ConfirmHost],
  template: `<router-outlet /><pq-update-banner /><pq-confirm-host />`,
})
export class App {}
