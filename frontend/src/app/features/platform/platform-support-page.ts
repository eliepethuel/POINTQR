import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';

import { Api } from '../../api/api';
import { platformTeamList } from '../../api/fn/platform/platform-team-list';
import { platformTicketsList } from '../../api/fn/platform/platform-tickets-list';
import { platformTicketsReply } from '../../api/fn/platform/platform-tickets-reply';
import { platformTicketsRetrieve } from '../../api/fn/platform/platform-tickets-retrieve';
import { platformTicketsUpdate } from '../../api/fn/platform/platform-tickets-update';
import type { Ticket } from '../../api/models/ticket';
import type { TicketDetail } from '../../api/models/ticket-detail';
import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';
import {
  TICKET_CATEGORIES,
  TICKET_PRIORITY,
  TICKET_STATUS,
  TicketThread,
  type TicketReply,
} from '../../shared/support/ticket-thread';
import { Drawer } from '../../shared/ui/drawer';
import { EmptyState } from '../../shared/ui/empty-state';
import { LucideMessageSquare } from '@lucide/angular';
import { PageHeader } from '../../shared/ui/page-header';
import { Skeleton } from '../../shared/ui/skeleton';
import { ToastService } from '../../shared/ui/toast';

/** Support centre of the PointQR team: every ticket, assignment, priority, replies and notes. */
@Component({
  selector: 'pq-platform-support-page',
  imports: [
    LucideMessageSquare,
    EmptyState,
    Skeleton,
    DatePipe,
    FormsModule,
    PageHeader,
    Drawer,
    TicketThread,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-page-header title="Support & assistance" eyebrow="Console PointQR" />

    <div class="pq-toolbar">
      <input
        class="pq-input"
        type="search"
        placeholder="Référence, sujet, entreprise…"
        aria-label="Rechercher un ticket"
        [ngModel]="search()"
        (ngModelChange)="search.set($event)"
      />
      <select
        class="pq-select"
        aria-label="État"
        [ngModel]="status()"
        (ngModelChange)="status.set($event)"
      >
        <option value="active">À traiter</option>
        <option value="">Tous</option>
        @for (s of statusEntries; track s[0]) {
          <option [value]="s[0]">{{ s[1] }}</option>
        }
      </select>
      <select
        class="pq-select"
        aria-label="Assignation"
        [ngModel]="assigned()"
        (ngModelChange)="assigned.set($event)"
      >
        <option value="">Toute l'équipe</option>
        <option value="me">Assignés à moi</option>
        <option value="none">Non assignés</option>
      </select>
      <span class="pq-count"
        >{{ (tickets.hasValue() ? tickets.value() : undefined)?.count ?? 0 }} ticket(s)</span
      >
    </div>

    <section class="pq-card">
      @if (tickets.isLoading() && !tickets.hasValue()) {
        <pq-skeleton />
      } @else if (
        ((tickets.hasValue() ? tickets.value() : undefined)?.results ?? []).length === 0
      ) {
        <pq-empty-state
          title="Aucun ticket"
          message="Les demandes des entreprises arrivent ici dès leur envoi."
        />
      } @else {
        <ul class="pq-rows">
          @for (
            t of (tickets.hasValue() ? tickets.value() : undefined)?.results ?? [];
            track t.id
          ) {
            <li>
              <button type="button" class="pq-row" (click)="open(t)">
                <span class="pq-tile" [attr.data-tone]="tone(t.priority)" aria-hidden="true"
                  ><svg lucideMessageSquare [size]="18"></svg
                ></span>
                <span class="pq-row-main">
                  <strong>{{ t.subject }}</strong>
                  <small
                    >{{ t.company_name }} · {{ category(t.category) }} ·
                    {{ t.requester_label }}</small
                  >
                </span>
                <span class="side">
                  <small class="pq-mono">{{ t.reference }}</small>
                  <small
                    >{{ t.assigned_to_label || 'Non assigné' }} ·
                    {{ t.created_at | date: 'dd/MM HH:mm' }}</small
                  >
                </span>
                @if (t.priority === 'critical' || t.priority === 'high') {
                  <span class="pq-badge" [attr.data-tone]="tone(t.priority)">{{
                    priority(t.priority)
                  }}</span>
                }
                <span class="pq-badge">{{ statusLabel(t.status) }}</span>
              </button>
            </li>
          }
        </ul>
      }
    </section>
    <p class="muted note">
      Délai de première réponse et de résolution suivis sur chaque ticket. Les notes internes ne
      sont jamais visibles par l'entreprise.
    </p>

    <pq-drawer
      [open]="!!current()"
      [title]="current()?.reference ?? ''"
      (closed)="current.set(null)"
    >
      @if (current(); as t) {
        <div class="detail">
          <h3>{{ t.subject }}</h3>
          <p class="muted">
            {{ t.company_name }} · {{ t.requester_label }} · {{ category(t.category) }} · ouvert le
            {{ t.created_at | date: 'dd/MM/yyyy HH:mm' }}
            @if (t.first_response_at) {
              · 1re réponse {{ t.first_response_at | date: 'dd/MM HH:mm' }}
            }
          </p>
          @if (canAct()) {
            <div class="controls">
              <select
                class="pq-select"
                aria-label="État"
                [ngModel]="t.status"
                (ngModelChange)="update(t, { status: $event })"
              >
                @for (s of statusEntries; track s[0]) {
                  <option [value]="s[0]">{{ s[1] }}</option>
                }
              </select>
              <select
                class="pq-select"
                aria-label="Priorité"
                [ngModel]="t.priority"
                (ngModelChange)="update(t, { priority: $event })"
              >
                @for (p of priorityEntries; track p[0]) {
                  <option [value]="p[0]">{{ p[1] }}</option>
                }
              </select>
              <select
                class="pq-select"
                aria-label="Assigné à"
                [ngModel]="t.assigned_to ?? ''"
                (ngModelChange)="update(t, { assigned_to: $event || null })"
              >
                <option value="">Non assigné</option>
                @for (m of team(); track m.id) {
                  <option [value]="m.id">{{ m.display_name || m.username }}</option>
                }
              </select>
            </div>
          }
          <pq-ticket-thread
            [ticket]="t"
            [team]="true"
            [busy]="busy() || !canAct()"
            (replied)="reply(t, $event)"
          />
        </div>
      }
    </pq-drawer>
  `,
  styles: `
    :host {
      --pq-head-gap: 4px;
      display: grid;
      gap: 16px;
    }
    .side {
      display: grid;
      gap: 2px;
    }
    .muted {
      color: var(--pq-text-muted);
    }
    .note {
      margin: 0;
      font-size: 0.8125rem;
    }
    .detail {
      display: grid;
      gap: 12px;
    }
    .detail h3 {
      margin: 0;
      font: 600 1.05rem var(--pq-font-display);
    }
    .detail p {
      margin: 0;
      font-size: 0.8125rem;
    }
    .controls {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 6px;
    }
  `,
})
export class PlatformSupportPage {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  private readonly session = inject(Session);
  protected readonly statusEntries = Object.entries(TICKET_STATUS);
  protected readonly priorityEntries = Object.entries(TICKET_PRIORITY);
  protected readonly search = signal('');
  protected readonly status = signal('active');
  protected readonly assigned = signal('');
  protected readonly current = signal<TicketDetail | null>(null);
  protected readonly busy = signal(false);
  protected readonly canAct = computed(() =>
    ['superadmin', 'support'].includes(this.session.platformRole()),
  );

  protected readonly tickets = resource({
    params: () => ({
      search: this.search().trim() || undefined,
      status: this.status() || undefined,
      assigned: (this.assigned() || undefined) as 'me' | 'none' | undefined,
      limit: 100,
    }),
    loader: ({ params }) => this.api.invoke(platformTicketsList, params),
  });
  private readonly teamList = resource({
    loader: () =>
      this.canAct() && this.session.platformRole() === 'superadmin'
        ? this.api.invoke(platformTeamList, {})
        : Promise.resolve(null),
  });
  protected readonly team = computed(() => {
    const value = (this.teamList.hasValue() ? this.teamList.value() : undefined) as unknown;
    const rows = Array.isArray(value)
      ? value
      : ((value as { results?: unknown[] } | null)?.results ?? []);
    const me = this.session.user();
    const list = rows as { id: string; username: string; display_name: string }[];
    return list.length || !me
      ? list
      : [{ id: me.id, username: me.username, display_name: me.display_name ?? '' }];
  });

  constructor() {
    const id = inject(ActivatedRoute).snapshot.queryParamMap.get('ticket');
    if (id) void this.load(id);
  }

  protected category(key: string): string {
    return TICKET_CATEGORIES[key] ?? key;
  }
  protected priority(key: string): string {
    return TICKET_PRIORITY[key] ?? key;
  }
  protected statusLabel(key: string): string {
    return TICKET_STATUS[key] ?? key;
  }

  protected tone(priority: string): string {
    return priority === 'critical' ? 'danger' : priority === 'high' ? 'warning' : 'info';
  }

  protected open(t: Ticket): void {
    void this.load(t.id);
  }

  protected async reply(t: TicketDetail, r: TicketReply): Promise<void> {
    await this.run(async () => {
      this.current.set(
        await this.api.invoke(platformTicketsReply, {
          id: t.id,
          body: { body: r.body, internal: r.internal, attachment: r.attachment },
        }),
      );
      this.toast.success(r.internal ? 'Note ajoutée.' : 'Réponse envoyée à l’entreprise.');
    });
  }

  protected async update(
    t: TicketDetail,
    body: { status?: string; priority?: string; assigned_to?: string | null },
  ): Promise<void> {
    await this.run(async () => {
      this.current.set(
        await this.api.invoke(platformTicketsUpdate, { id: t.id, body: body as never }),
      );
    });
  }

  private async load(id: string): Promise<void> {
    await this.run(async () =>
      this.current.set(await this.api.invoke(platformTicketsRetrieve, { id })),
    );
  }

  private async run(work: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await work();
      this.tickets.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
