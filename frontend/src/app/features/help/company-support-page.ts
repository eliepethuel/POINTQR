import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { LucideMessageSquare } from '@lucide/angular';

import { Api } from '../../api/api';
import { supportTicketsCreate } from '../../api/fn/support/support-tickets-create';
import { supportTicketsList } from '../../api/fn/support/support-tickets-list';
import { supportTicketsReply } from '../../api/fn/support/support-tickets-reply';
import { supportTicketsRetrieve } from '../../api/fn/support/support-tickets-retrieve';
import type { Ticket } from '../../api/models/ticket';
import type { TicketDetail } from '../../api/models/ticket-detail';
import { problemMessage } from '../../core/http/problem';
import {
  TICKET_CATEGORIES,
  TICKET_STATUS,
  TicketThread,
  type TicketReply,
} from '../../shared/support/ticket-thread';
import { Drawer } from '../../shared/ui/drawer';
import { EmptyState } from '../../shared/ui/empty-state';
import { PageHeader } from '../../shared/ui/page-header';
import { Skeleton } from '../../shared/ui/skeleton';
import { ToastService } from '../../shared/ui/toast';

/** « Assistance PointQR »: the company's administrators write to the PointQR team. */
@Component({
  selector: 'pq-company-support-page',
  imports: [
    EmptyState,
    LucideMessageSquare,
    Skeleton,
    DatePipe,
    FormsModule,
    PageHeader,
    Drawer,
    TicketThread,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-page-header
      title="Assistance PointQR"
      eyebrow="Aide"
      subtitle="Écrivez à l'équipe PointQR : la réponse arrive ici et par notification."
    >
      <button type="button" class="pq-btn pq-btn-primary" (click)="creating.set(true)">
        Nouvelle demande
      </button>
    </pq-page-header>

    <section class="pq-card wrap">
      @if (tickets.error() && !tickets.hasValue()) {
        <pq-empty-state title="Assistance indisponible" message="Réessayez dans un instant.">
          <button type="button" class="pq-btn" (click)="tickets.reload()">Réessayer</button>
        </pq-empty-state>
      } @else if (!tickets.hasValue()) {
        <pq-skeleton />
      } @else if (!tickets.value().results.length) {
        <pq-empty-state
          title="Aucune demande"
          message="Un problème de connexion, de pointage, de paiement ? Écrivez-nous."
        />
      } @else {
        <ul class="tickets">
          @for (t of tickets.value().results; track t.id) {
            <li>
              <button type="button" (click)="open(t)">
                <span class="pq-tile" [attr.data-tone]="tone(t.status)" aria-hidden="true"
                  ><svg lucideMessageSquare [size]="18"></svg
                ></span>
                <span class="about">
                  <strong>{{ t.subject }}</strong>
                  <small
                    ><span class="pq-mono">{{ t.reference }}</span> · {{ category(t.category) }} ·
                    {{ t.updated_at | date: 'dd/MM/yyyy HH:mm' }}</small
                  >
                </span>
                <span class="pq-badge" [attr.data-tone]="tone(t.status)">{{
                  statusLabel(t.status)
                }}</span>
              </button>
            </li>
          }
        </ul>
      }
    </section>

    <pq-drawer [open]="creating()" title="Nouvelle demande" (closed)="creating.set(false)">
      <form class="form" (ngSubmit)="create()">
        <label class="pq-field">
          <span class="pq-label">Sujet</span>
          <input
            class="pq-input"
            name="subject"
            required
            minlength="5"
            maxlength="200"
            [(ngModel)]="subject"
          />
        </label>
        <label class="pq-field">
          <span class="pq-label">Type de demande</span>
          <select class="pq-select" name="category" [(ngModel)]="categoryValue">
            @for (c of categories; track c[0]) {
              <option [value]="c[0]">{{ c[1] }}</option>
            }
          </select>
        </label>
        <label class="pq-field">
          <span class="pq-label">Urgence</span>
          <select class="pq-select" name="priority" [(ngModel)]="priorityValue">
            <option value="normal">Normale</option>
            <option value="high">Élevée : l'activité est gênée</option>
            <option value="critical">Critique : plus personne ne peut pointer</option>
          </select>
        </label>
        <label class="pq-field">
          <span class="pq-label">Décrivez le problème</span>
          <textarea
            class="pq-textarea"
            name="body"
            rows="6"
            required
            minlength="10"
            [(ngModel)]="body"
          ></textarea>
        </label>
        <label class="pq-drop">
          <input type="file" class="pq-sr-only" (change)="pick($event)" />
          <span>{{ fileName() || "Capture d'écran (facultatif)" }}</span>
        </label>
        <button
          type="submit"
          class="pq-btn pq-btn-primary"
          [disabled]="busy() || subject.trim().length < 5 || body.trim().length < 10"
        >
          {{ busy() ? 'Envoi…' : 'Envoyer à l’équipe PointQR' }}
        </button>
      </form>
    </pq-drawer>

    <pq-drawer
      [open]="!!current()"
      [title]="current()?.reference ?? ''"
      (closed)="current.set(null)"
    >
      @if (current(); as t) {
        <h3 class="subject">{{ t.subject }}</h3>
        <p class="muted small">{{ statusLabel(t.status) }} · {{ category(t.category) }}</p>
        <pq-ticket-thread [ticket]="t" [busy]="busy()" (replied)="reply(t, $event)" />
      }
    </pq-drawer>
  `,
  styles: `
    :host {
      --pq-head-gap: 4px;
      display: grid;
      gap: 16px;
    }
    .tickets {
      display: grid;
      margin: -8px;
      padding: 0;
      list-style: none;
    }
    .tickets li + li {
      border-top: 1px solid var(--pq-border);
    }
    .tickets button {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px 14px;
      width: 100%;
      padding: 14px 10px;
      border: 0;
      border-radius: var(--pq-radius-sm);
      background: none;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
      transition: background-color var(--pq-dur-fast) ease;
    }
    .tickets button:hover {
      background: var(--pq-hover);
    }
    .about {
      flex: 1 1 200px;
      display: grid;
      gap: 2px;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .about small {
      color: var(--pq-text-muted);
    }
    .muted {
      color: var(--pq-text-muted);
    }
    .small {
      margin: 0 0 12px;
      font-size: 0.8125rem;
    }
    .subject {
      margin: 0 0 4px;
      font: 600 1.05rem var(--pq-font-display);
    }
    .form {
      display: grid;
      gap: 12px;
    }
  `,
})
export class CompanySupportPage {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  protected readonly categories = Object.entries(TICKET_CATEGORIES);
  protected readonly creating = signal(false);
  protected readonly current = signal<TicketDetail | null>(null);
  protected readonly busy = signal(false);
  protected subject = '';
  protected body = '';
  protected categoryValue = 'technical';
  protected priorityValue = 'normal';
  private file: File | null = null;
  protected readonly fileName = signal('');
  protected readonly tickets = resource({
    loader: () => this.api.invoke(supportTicketsList, { limit: 100 }),
  });

  constructor() {
    const id = inject(ActivatedRoute).snapshot.queryParamMap.get('ticket');
    if (id) void this.load(id);
  }

  protected category(key: string): string {
    return TICKET_CATEGORIES[key] ?? key;
  }
  protected statusLabel(key: string): string {
    return TICKET_STATUS[key] ?? key;
  }
  protected tone(status: string): string {
    return status === 'resolved' || status === 'closed' ? 'success' : 'info';
  }
  protected pick(event: Event): void {
    this.file = (event.target as HTMLInputElement).files?.[0] ?? null;
    this.fileName.set(this.file?.name ?? '');
  }
  protected open(t: Ticket): void {
    void this.load(t.id);
  }

  protected async create(): Promise<void> {
    await this.run(async () => {
      const t = await this.api.invoke(supportTicketsCreate, {
        body: {
          subject: this.subject.trim(),
          category: this.categoryValue as never,
          priority: this.priorityValue as never,
          body: this.body.trim(),
          attachment: this.file,
        },
      });
      this.creating.set(false);
      this.subject = this.body = '';
      this.file = null;
      this.fileName.set('');
      this.current.set(t);
      this.toast.success(`Demande ${t.reference} envoyée à l'équipe PointQR.`);
    });
  }

  protected async reply(t: TicketDetail, r: TicketReply): Promise<void> {
    await this.run(async () => {
      this.current.set(
        await this.api.invoke(supportTicketsReply, {
          id: t.id,
          body: { body: r.body, attachment: r.attachment },
        }),
      );
    });
  }

  private async load(id: string): Promise<void> {
    await this.run(async () =>
      this.current.set(await this.api.invoke(supportTicketsRetrieve, { id })),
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
