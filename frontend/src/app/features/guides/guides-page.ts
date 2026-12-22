import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { Session } from '../../core/auth/session';
import { GuidesList } from '../../shared/guides/guides-list';
import { PageHeader } from '../../shared/ui/page-header';

/** « Guides » in the back-office: every guide for administrators, the agent ones otherwise. */
@Component({
  selector: 'pq-guides-page',
  imports: [PageHeader, GuidesList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-page-header
      title="Guides"
      eyebrow="Aide"
      subtitle="Des réponses courtes, étape par étape, pour chaque situation."
    />
    <pq-guides-list [audience]="audience()" />
  `,
  styles: `
    :host {
      --pq-head-gap: 4px;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 18px;
      max-width: 860px;
    }
  `,
})
export class GuidesPage {
  private readonly session = inject(Session);
  protected readonly audience = computed(() =>
    this.session.hasRole('owner', 'admin') ? 'admin' : 'agent',
  );
}
