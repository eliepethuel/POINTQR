import { DatePipe, JsonPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { Api } from '../../api/api';
import { platformAuditList } from '../../api/fn/platform/platform-audit-list';
import type { PlatformAuditLog } from '../../api/models/platform-audit-log';
import { problemMessage } from '../../core/http/problem';
import { PageHeader } from '../../shared/ui/page-header';

const PAGE = 50;

/**
 * Super-administrator: the audit trail of the whole platform, newest first. Read only: an
 * entry can be neither changed nor deleted, by anyone.
 */
@Component({
  selector: 'pq-platform-audit-page',
  imports: [DatePipe, JsonPipe, FormsModule, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-page-header title="Sécurité & audit" eyebrow="Console PointQR · Journal" />

    <form class="toolbar" (ngSubmit)="load(true)">
      <input
        class="pq-input search"
        type="search"
        name="q"
        placeholder="Auteur, objet ou action…"
        aria-label="Rechercher dans le journal"
        [(ngModel)]="q"
      />
      <input class="pq-input" type="date" name="date" aria-label="Jour" [(ngModel)]="date" />
      <label class="check">
        <input type="checkbox" name="team" [(ngModel)]="teamOnly" (ngModelChange)="load(true)" />
        Actions de l'équipe PointQR seulement
      </label>
      <button type="submit" class="pq-btn">Filtrer</button>
    </form>

    <section class="pq-card wrap">
      @if (error(); as message) {
        <p class="pq-error-text" role="alert">{{ message }}</p>
      } @else if (entries().length === 0 && !busy()) {
        <p class="muted">Aucune entrée.</p>
      } @else {
        <table class="pq-table">
          <thead>
            <tr>
              <th>Date (serveur)</th>
              <th>Auteur</th>
              <th>Action</th>
              <th>Objet</th>
              <th>Entreprise</th>
              <th>Adresse IP</th>
            </tr>
          </thead>
          <tbody>
            @for (e of entries(); track e.id) {
              <tr class="row" (click)="open.set(open() === e.id ? null : e.id)">
                <td class="pq-mono nowrap">{{ e.created_at | date: 'dd/MM/yyyy HH:mm:ss' }}</td>
                <td>{{ e.actor_label }}</td>
                <td>
                  <code>{{ e.action }}</code>
                </td>
                <td>{{ e.object_label || e.object_type }}</td>
                <td>{{ e.company || '—' }}</td>
                <td class="pq-mono muted">{{ e.ip || '—' }}</td>
              </tr>
              @if (open() === e.id) {
                <tr class="detail">
                  <td colspan="6">
                    @if (e.before) {
                      <p><strong>Avant</strong></p>
                      <pre>{{ e.before | json }}</pre>
                    }
                    @if (e.after) {
                      <p><strong>Après</strong></p>
                      <pre>{{ e.after | json }}</pre>
                    }
                    <p class="muted">{{ e.user_agent || 'Navigateur inconnu' }}</p>
                  </td>
                </tr>
              }
            }
          </tbody>
        </table>
      }
      @if (busy()) {
        <p class="muted">Chargement…</p>
      }
    </section>
    @if (next()) {
      <button type="button" class="pq-btn more" [disabled]="busy()" (click)="load(false)">
        Plus ancien
      </button>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 16px;
    }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .search {
      flex: 1 1 240px;
    }
    .check {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 0.875rem;
    }
    .wrap {
      overflow-x: auto;
    }
    .row {
      cursor: pointer;
    }
    .nowrap {
      white-space: nowrap;
    }
    .muted {
      color: var(--pq-text-muted);
    }
    code {
      font-size: 0.8125rem;
    }
    pre {
      margin: 4px 0 8px;
      padding: 8px;
      border-radius: var(--pq-radius-sm);
      background: color-mix(in srgb, var(--pq-text) 5%, transparent);
      font-size: 0.75rem;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .detail p {
      margin: 0;
    }
    .more {
      justify-self: center;
    }
  `,
})
export class PlatformAuditPage {
  private readonly api = inject(Api);
  protected q = '';
  protected date = '';
  protected teamOnly = false;
  protected readonly entries = signal<PlatformAuditLog[]>([]);
  protected readonly next = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly open = signal<string | null>(null);

  constructor() {
    void this.load(true);
  }

  protected async load(reset: boolean): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const page = await this.api.invoke(platformAuditList, {
        q: this.q.trim() || undefined,
        date: this.date || undefined,
        scope: this.teamOnly ? 'platform' : undefined,
        cursor: reset ? undefined : (this.next() ?? undefined),
        page_size: PAGE,
      });
      this.entries.update((list) => (reset ? page.results : [...list, ...page.results]));
      this.next.set(cursorOf(page.next));
    } catch (err) {
      this.error.set(problemMessage(err, 'Journal indisponible.'));
    } finally {
      this.busy.set(false);
    }
  }
}

function cursorOf(url: string | null | undefined): string | null {
  if (!url) return null;
  return new URL(url, 'http://x').searchParams.get('cursor');
}
