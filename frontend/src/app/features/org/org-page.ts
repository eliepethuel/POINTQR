import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { Api } from '../../api/api';
import { orgUnitsCreate } from '../../api/fn/org-units/org-units-create';
import { orgUnitsTree } from '../../api/fn/org-units/org-units-tree';
import type { OrgUnitKindEnum as KindEnum } from '../../api/models/org-unit-kind-enum';
import type { OrgTreeNode } from '../../api/models/org-tree-node';
import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';
import { CountUp } from '../../shared/motion';
import { Drawer } from '../../shared/ui/drawer';
import { EmptyState } from '../../shared/ui/empty-state';
import { PageHeader } from '../../shared/ui/page-header';
import { Skeleton } from '../../shared/ui/skeleton';
import { ToastService } from '../../shared/ui/toast';
import { OrgTree } from './org-tree';
import { UnitInvite } from './unit-invite';

@Component({
  selector: 'pq-org-page',
  imports: [CountUp, Drawer, EmptyState, FormsModule, OrgTree, PageHeader, Skeleton, UnitInvite],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-page-header
      title="Organigramme"
      eyebrow="Organisation"
      subtitle="Directions, services et équipes. Chacun a son lien d'invitation."
    >
      @if (canEdit()) {
        <button type="button" class="pq-btn pq-btn-primary" (click)="adding.set(true)">
          Nouvelle unité
        </button>
      }
    </pq-page-header>

    <pq-drawer [open]="adding()" title="Nouvelle unité" (closed)="adding.set(false)">
      <form class="form" (ngSubmit)="create()">
        <label class="pq-field"
          ><span class="pq-label">Nom</span>
          <input class="pq-input" name="name" required [(ngModel)]="name"
        /></label>
        <label class="pq-field"
          ><span class="pq-label">Type</span>
          <select class="pq-select" name="kind" [(ngModel)]="kind">
            <option value="direction">Direction</option>
            <option value="service">Service</option>
            <option value="team">Équipe</option>
          </select></label
        >
        <label class="pq-field"
          ><span class="pq-label">Rattachée à</span>
          <select class="pq-select" name="parent" [(ngModel)]="parent">
            <option [ngValue]="null">— (racine)</option>
            @for (unit of flat(); track unit.id) {
              <option [ngValue]="unit.id">{{ unit.label }}</option>
            }
          </select></label
        >
        <div class="actions">
          <button type="submit" class="pq-btn pq-btn-primary" [disabled]="!name || saving()">
            Créer
          </button>
          <button type="button" class="pq-btn pq-btn-ghost" (click)="adding.set(false)">
            Annuler
          </button>
        </div>
      </form>
    </pq-drawer>

    @if (tree.error()) {
      <section class="pq-card">
        <pq-empty-state title="Organigramme indisponible" message="Réessayez dans un instant.">
          <button type="button" class="pq-btn" (click)="tree.reload()">Réessayer</button>
        </pq-empty-state>
      </section>
    } @else if (!tree.hasValue()) {
      <section class="pq-card"><pq-skeleton [rows]="7" /></section>
    } @else if (tree.value().length) {
      @let c = counts();
      <div class="pq-stats stats">
        <div class="pq-stat">
          <strong [pqCountUp]="c.direction"></strong><small>directions</small>
        </div>
        <div class="pq-stat"><strong [pqCountUp]="c.service"></strong><small>services</small></div>
        <div class="pq-stat"><strong [pqCountUp]="c.team"></strong><small>équipes</small></div>
        <div class="pq-stat">
          <strong [pqCountUp]="c.agents"></strong><small>agents rattachés</small>
        </div>
      </div>
      <pq-org-tree [nodes]="tree.value()" [canInvite]="canEdit()" (invite)="inviting.set($event)" />
    } @else {
      <section class="pq-card">
        <pq-empty-state
          title="Organigramme vide"
          message="Créez la direction générale puis ses services."
        />
      </section>
    }

    <pq-unit-invite [unit]="inviting()" (closed)="inviting.set(null)" />
  `,
  styles: `
    .form {
      display: grid;
      gap: 14px;
    }
    .stats {
      margin-bottom: 16px;
    }
    .actions {
      display: flex;
      gap: 8px;
    }
  `,
})
export class OrgPage {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  private readonly session = inject(Session);
  protected readonly canEdit = computed(() => this.session.hasRole('owner', 'admin'));
  protected readonly tree = resource({ loader: () => this.api.invoke(orgUnitsTree) });
  protected readonly counts = computed(() => {
    const total = { direction: 0, service: 0, team: 0, agents: 0 };
    const visit = (nodes: readonly OrgTreeNode[]) => {
      for (const node of nodes) {
        if (node.kind in total) total[node.kind as 'direction' | 'service' | 'team'] += 1;
        total.agents += node.agent_count;
        visit((node.children ?? []) as unknown as OrgTreeNode[]);
      }
    };
    visit(this.tree.hasValue() ? this.tree.value() : []);
    return total;
  });
  protected readonly adding = signal(false);
  protected readonly saving = signal(false);
  /** Unit whose invitation link is open. */
  protected readonly inviting = signal<OrgTreeNode | null>(null);
  protected name = '';
  protected kind: KindEnum = 'service';
  protected parent: string | null = null;

  protected readonly flat = computed(() => {
    const out: { id: string; label: string }[] = [];
    const walk = (nodes: readonly OrgTreeNode[], depth: number) => {
      for (const n of nodes) {
        out.push({ id: n.id, label: `${'— '.repeat(depth)}${n.name}` });
        walk((n.children ?? []) as unknown as OrgTreeNode[], depth + 1);
      }
    };
    walk(this.tree.hasValue() ? this.tree.value() : [], 0);
    return out;
  });

  protected async create(): Promise<void> {
    this.saving.set(true);
    try {
      await this.api.invoke(orgUnitsCreate, {
        body: { name: this.name, kind: this.kind, parent: this.parent },
      });
      this.toast.success('Unité créée.');
      this.name = '';
      this.adding.set(false);
      this.tree.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.saving.set(false);
    }
  }
}
