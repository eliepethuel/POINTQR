import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import type { TicketDetail } from '../../api/models/ticket-detail';

export const TICKET_CATEGORIES: Record<string, string> = {
  login: 'Problème de connexion',
  checkin: 'Problème de pointage QR',
  billing: 'Erreur de facturation',
  payment: 'Problème de paiement',
  setup: 'Problème de configuration',
  plan: "Changement d'abonnement",
  technical: 'Problème technique',
  suggestion: "Suggestion d'amélioration",
};
export const TICKET_STATUS: Record<string, string> = {
  open: 'Ouvert',
  in_progress: 'En cours',
  waiting: 'En attente du client',
  resolved: 'Résolu',
  closed: 'Fermé',
};
export const TICKET_PRIORITY: Record<string, string> = {
  normal: 'Normale',
  high: 'Élevée',
  critical: 'Critique',
};

export interface TicketReply {
  body: string;
  internal: boolean;
  attachment: File | null;
}

/** The conversation of a support ticket and the reply box (team or company side). */
@Component({
  selector: 'pq-ticket-thread',
  imports: [DatePipe, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let t = ticket();
    <ol class="thread">
      @for (m of t.messages; track m.id) {
        <li [class.team]="m.from_team" [class.internal]="m.internal">
          <header>
            <strong>{{ m.author_label }}</strong>
            @if (m.internal) {
              <span class="pq-badge pq-badge-highlight">Note interne</span>
            }
            <time class="muted">{{ m.created_at | date: 'dd/MM/yyyy HH:mm' }}</time>
          </header>
          <p>{{ m.body }}</p>
          @if (m.attachment_url) {
            <a [href]="m.attachment_url" target="_blank" rel="noopener">Pièce jointe</a>
          }
        </li>
      }
    </ol>
    @if (t.status !== 'closed') {
      <form class="reply" (ngSubmit)="send()">
        <label class="pq-field">
          <span class="pq-label">{{ team() ? 'Réponse ou note' : 'Votre message' }}</span>
          <textarea
            class="pq-textarea"
            name="body"
            rows="4"
            required
            minlength="2"
            [(ngModel)]="body"
          ></textarea>
        </label>
        <div class="row">
          <label class="file">
            <input type="file" (change)="pick($event)" />
            {{ file()?.name ?? 'Joindre un fichier' }}
          </label>
          @if (team()) {
            <label class="check">
              <input type="checkbox" name="internal" [(ngModel)]="internal" /> Note interne
              (invisible pour l'entreprise)
            </label>
          }
          <button
            type="submit"
            class="pq-btn pq-btn-primary"
            [disabled]="busy() || body.trim().length < 2"
          >
            {{ busy() ? 'Envoi…' : internal ? 'Ajouter la note' : 'Envoyer' }}
          </button>
        </div>
      </form>
    }
  `,
  styles: `
    .thread {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 10px;
    }
    .thread li {
      padding: 12px 14px;
      border-radius: var(--pq-radius);
      border: 1px solid var(--pq-border);
      background: color-mix(in srgb, var(--pq-text) 3%, transparent);
    }
    .thread li.team {
      border-color: color-mix(in srgb, var(--pq-accent) 40%, transparent);
    }
    .thread li.internal {
      border-style: dashed;
      border-color: var(--pq-highlight);
    }
    header {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      font-size: 0.875rem;
    }
    header time {
      margin-left: auto;
    }
    p {
      margin: 6px 0 0;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .muted {
      color: var(--pq-text-muted);
    }
    .reply {
      display: grid;
      gap: 10px;
      margin-top: 14px;
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }
    .row button {
      margin-left: auto;
    }
    .file,
    .check {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 0.8125rem;
      color: var(--pq-text-muted);
      cursor: pointer;
    }
    .file input {
      max-width: 180px;
    }
  `,
})
export class TicketThread {
  readonly ticket = input.required<TicketDetail>();
  readonly team = input(false);
  readonly busy = input(false);
  readonly replied = output<TicketReply>();
  protected body = '';
  protected internal = false;
  protected readonly file = signal<File | null>(null);

  protected pick(event: Event): void {
    this.file.set((event.target as HTMLInputElement).files?.[0] ?? null);
  }

  protected send(): void {
    this.replied.emit({ body: this.body.trim(), internal: this.internal, attachment: this.file() });
    this.body = '';
    this.internal = false;
    this.file.set(null);
  }
}
