import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  resource,
  computed,
  signal,
} from '@angular/core';
import { LucideSmartphone } from '@lucide/angular';

import { Api } from '../../api/api';
import { deviceRequestsApprove } from '../../api/fn/device-requests/device-requests-approve';
import { deviceRequestsList } from '../../api/fn/device-requests/device-requests-list';
import { deviceRequestsReject } from '../../api/fn/device-requests/device-requests-reject';
import { problemMessage } from '../../core/http/problem';
import { RevealOnScroll } from '../../shared/motion';
import { EmptyState } from '../../shared/ui/empty-state';
import { PageHeader } from '../../shared/ui/page-header';
import { Skeleton } from '../../shared/ui/skeleton';
import { ToastService } from '../../shared/ui/toast';

/** Phone change requests to approve or reject (EF-10, RG-13). */
@Component({
  selector: 'pq-device-requests-page',
  imports: [LucideSmartphone, Skeleton, DatePipe, PageHeader, EmptyState, RevealOnScroll],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-page-header
      title="Changements de téléphone"
      eyebrow="Administration"
      subtitle="Un seul téléphone par agent : tout changement passe par le service RH."
    />
    <div class="pq-toolbar">
      <div class="pq-segmented" role="group" aria-label="Filtre">
        <button
          type="button"
          [class.on]="!all()"
          [attr.aria-pressed]="!all()"
          (click)="all.set(false)"
        >
          À traiter{{ waiting() ? ' (' + waiting() + ')' : '' }}
        </button>
        <button
          type="button"
          [class.on]="all()"
          [attr.aria-pressed]="all()"
          (click)="all.set(true)"
        >
          Toutes
        </button>
      </div>
    </div>
    @if (requests.error()) {
      <section class="pq-card">
        <pq-empty-state title="Demandes indisponibles" message="Réessayez dans un instant.">
          <button type="button" class="pq-btn" (click)="requests.reload()">Réessayer</button>
        </pq-empty-state>
      </section>
    } @else if (!requests.hasValue()) {
      <section class="pq-card"><pq-skeleton [rows]="4" /></section>
    } @else {
      <section class="grid" aria-label="Demandes de changement">
        @for (req of shown(); track req.id; let i = $index) {
          <article class="pq-card item" pqRevealOnScroll [revealIndex]="i" animate.leave="pq-leave">
            <span class="phone" aria-hidden="true"><svg lucideSmartphone [size]="26"></svg></span>
            <div class="about">
              <strong>{{ req.agent_name }}</strong>
              <p>{{ req.model || 'Téléphone' }} {{ req.os }}</p>
              <p class="muted">
                Demandé le {{ req.created_at | date: 'dd/MM/yyyy à HH:mm' }}
                @if (req.decided_at) {
                  · décidé le {{ req.decided_at | date: 'dd/MM/yyyy' }}
                }
              </p>
            </div>
            @if (req.status === 'pending') {
              <div class="actions">
                <button
                  type="button"
                  class="pq-btn pq-btn-approve pq-btn-sm"
                  [disabled]="busy() === req.id"
                  (click)="decide(req.id, true)"
                >
                  Valider
                </button>
                <button
                  type="button"
                  class="pq-btn pq-btn-danger pq-btn-sm"
                  [disabled]="busy() === req.id"
                  (click)="decide(req.id, false)"
                >
                  Refuser
                </button>
              </div>
            } @else {
              <span
                class="pq-badge"
                [attr.data-tone]="req.status === 'approved' ? 'success' : 'danger'"
              >
                {{ req.status === 'approved' ? 'validée' : 'refusée' }}
              </span>
            }
          </article>
        } @empty {
          <div class="pq-card wide">
            <pq-empty-state
              [title]="all() ? 'Aucune demande' : 'Rien à traiter'"
              message="Les demandes apparaissent quand un agent se connecte depuis un nouveau téléphone."
            />
          </div>
        }
      </section>
    }
    <section class="pq-card how" aria-labelledby="how-title">
      <h2 id="how-title">Pourquoi un seul téléphone</h2>
      <ol class="pq-steps">
        <li>
          <strong>Lié à la première connexion</strong>
          <span>Le téléphone de l'agent est reconnu : personne ne pointe à sa place.</span>
        </li>
        <li>
          <strong>Nouveau téléphone</strong>
          <span>L'agent se connecte dessus, sa demande arrive ici.</span>
        </li>
        <li>
          <strong>Votre accord</strong>
          <span>Valider lie le nouveau téléphone et coupe l'ancien.</span>
        </li>
      </ol>
    </section>
  `,
  styles: `
    .pq-toolbar,
    .grid {
      margin-bottom: 14px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 440px), 1fr));
      gap: 14px;
    }
    .wide {
      grid-column: 1 / -1;
    }
    .item {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 14px 16px;
    }
    .phone {
      flex: none;
      display: grid;
      place-items: center;
      width: 44px;
      height: 60px;
      border: 1.5px solid var(--pq-border-strong);
      border-radius: 11px;
      background: var(--pq-field);
      color: var(--pq-accent-text);
    }
    .about {
      flex: 1 1 190px;
      min-width: 0;
    }
    p {
      margin: 3px 0 0;
      font-size: var(--pq-text-base);
    }
    .muted {
      color: var(--pq-text-muted);
      font-size: var(--pq-text-sm);
    }
    .actions {
      display: flex;
      gap: 8px;
    }
    .how h2 {
      margin: 0 0 16px;
      font-size: 1rem;
    }
  `,
})
export class DeviceRequestsPage {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  protected readonly requests = resource({
    loader: () => this.api.invoke(deviceRequestsList, { limit: 200 }),
  });

  protected readonly all = signal(false);
  protected readonly busy = signal<string | null>(null);
  private readonly rows = computed(() =>
    this.requests.hasValue() ? this.requests.value().results : [],
  );
  protected readonly waiting = computed(
    () => this.rows().filter((r) => r.status === 'pending').length,
  );
  protected readonly shown = computed(() =>
    this.all() ? this.rows() : this.rows().filter((r) => r.status === 'pending'),
  );

  protected async decide(id: string, approve: boolean): Promise<void> {
    this.busy.set(id);
    try {
      await this.api.invoke(approve ? deviceRequestsApprove : deviceRequestsReject, { id });
      this.toast.success(approve ? 'Nouveau téléphone lié.' : 'Demande refusée.');
      this.requests.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.busy.set(null);
    }
  }
}
