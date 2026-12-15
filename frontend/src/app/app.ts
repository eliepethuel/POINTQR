import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { UpdateBanner } from './core/update/update-banner';

@Component({
  selector: 'pq-root',
  imports: [RouterOutlet, UpdateBanner],
  template: `<router-outlet /><pq-update-banner />`,
})
export class App {}
