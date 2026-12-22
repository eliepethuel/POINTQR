import { DatePipe, JsonPipe } from '@angular/common';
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
import { platformAuditExport } from '../../api/fn/platform/platform-audit-export';
import { platformAuditList } from '../../api/fn/platform/platform-audit-list';
import { platformCompaniesList } from '../../api/fn/platform/platform-companies-list';
import type { PlatformAuditLog } from '../../api/models/platform-audit-log';
import { problemMessage } from '../../core/http/problem';
import { auditIsSensitive, auditLabel } from '../../shared/audit-labels';
import { PageHeader } from '../../shared/ui/page-header';
import { ToastService } from '../../shared/ui/toast';
import { ResponsiveTable } from '../../shared/ui/responsive-table';

type Kind = '' | 'team' | 'company' | 'system' | 'me';
const PAGE = 50;
const KINDS: { value: Kind; label: string }[] = [
  { value: '', label: 'Tout' },
  { value: 'me', label: 'Mes actions' },
  { value: 'team', label: 'Équipe PointQR' },
  { value: 'company', label: 'Entreprises' },
  { value: 'system', label: 'Système' },
];

/**
 * Traceability (super-administrator): everything the PointQR team and the companies did, newest
 * first — sign-ins, changes, refusals, the team's consultations. Read only: nobody can edit or
 * delete an entry. Filtered by author, company, period and text; exported as CSV.
 */
@Component({
  selector: 'pq-platform-audit-page',
  imports: [ResponsiveTable, DatePipe, JsonPipe, FormsModule, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-page-header title="Journal de traçabilité" eyebrow="Console PointQR · Sécurité & audit">
      <button type="button" class="pq-btn" [disabled]="exporting()" (click)="exportCsv()">
        {{ exporting() ? 'Export…' : 'Exporter en CSV' }}
      </button>
    </pq-page-header>

    <div class="kinds" role="radiogroup" aria-label="Auteur">
      @for (k of kinds; track k.value) {
        <button
          type="button"
          role="radio"
          [attr.aria-checked]="kind() === k.value"
          [class.on]="kind() === k.value"
          (click)="kind.set(k.value); load(true)"
        >
          {{ k.label }}
        </button>
      }
    </div>

    <form class="toolbar" (ngSubmit)="load(true)">
      <input
        class="pq-input search"
        type="search"
        name="q"
        placeholder="Auteur, objet ou action…"
        aria-label="Rechercher dans le journal"
        [(ngModel)]="q"
      />
      <select
        class="pq-input"
        name="company"
        aria-label="Entreprise"
        [(ngModel)]="company"
        (ngModelChange)="load(true)"
      >
        <option value="">Toutes les entreprises</option>
        @for (c of companies(); track c.id) {
          <option [value]="c.id">{{ c.legal_name }}</option>
        }
      </select>
      <label class="date"
        >Du
        <input class="pq-input" type="date" name="from" [(ngModel)]="from" />
      </label>
      <label class="date"
        >au
        <input class="pq-input" type="date" name="to" [(ngModel)]="to" />
      </label>
      <button type="submit" class="pq-btn">Filtrer</button>
    </form>

    <section class="pq-card wrap">
      @if (error(); as message) {
        <p class="pq-error-text" role="alert">{{ message }}</p>
      } @else if (entries().length === 0 && !busy()) {
        <p class="muted">Aucune entrée pour ces filtres.</p>
      } @else {
        <table class="pq-table">
          <thead>
            <tr>
              <th>Date (heure serveur)</th>
              <th>Auteur</th>
              <th>Action</th>
              <th>Objet</th>
              <th>Entreprise</th>
              <th>Adresse IP</th>
            </tr>
          </thead>
          <tbody>
            @for (e of entries(); track e.id) {
              <tr
                class="row"
                tabindex="0"
                [class.sensitive]="sensitive(e.action)"
                (click)="toggle(e.id)"
                (keydown.enter)="toggle(e.id)"
              >
                <td class="pq-mono nowrap">{{ e.created_at | date: 'dd/MM/yyyy HH:mm:ss' }}</td>
                <td>
                  <span class="who" [class.team]="isTeam(e)">{{ e.actor_label }}</span>
                </td>
                <td>
                  {{ label(e.action) }}
                  <small class="muted block pq-mono">{{ e.action }}</small>
                </td>
                <td>{{ objectOf(e) }}</td>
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
    <p class="muted note">
      Chaque connexion, modification, suppression et refus d’accès est inscrit ici, ainsi que les
      consultations sensibles de l’équipe PointQR (fiche entreprise, comptes, factures, journal).
      Les entrées ne peuvent être ni modifiées ni supprimées.
    </p>
  `,
  styles: `
    :host {
      display: grid;
      gap: 16px;
    }
    .kinds {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 4px;
      padding: 4px;
      border-radius: 999px;
      border: 1px solid var(--pq-border);
      justify-self: start;
    }
    .kinds button {
      border: 0;
      border-radius: 999px;
      padding: 6px 14px;
      background: transparent;
      color: var(--pq-text-muted);
      font: 600 0.875rem var(--pq-font-body);
      cursor: pointer;
    }
    .kinds button.on {
      background: var(--pq-accent-fill);
      color: var(--pq-accent-contrast);
    }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .search {
      flex: 1 1 220px;
    }
    .toolbar select {
      flex: 0 1 220px;
    }
    .date {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 0.875rem;
      color: var(--pq-text-muted);
    }
    .wrap {
      overflow-x: auto;
    }
    .wrap table {
      font-size: 0.875rem;
    }
    .row {
      cursor: pointer;
    }
    .row.sensitive td:nth-child(3) {
      color: var(--pq-danger);
    }
    .who.team {
      color: var(--pq-accent-text);
      font-weight: 600;
    }
    .nowrap {
      white-space: nowrap;
    }
    .block {
      display: block;
    }
    .muted {
      color: var(--pq-text-muted);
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
    .note {
      margin: 0;
      font-size: 0.8125rem;
    }
  `,
})
export class PlatformAuditPage {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  protected readonly kinds = KINDS;
  protected readonly kind = signal<Kind>('');
  protected q = '';
  protected company = inject(ActivatedRoute).snapshot.queryParamMap.get('entreprise') ?? '';
  protected from = '';
  protected to = '';
  protected readonly entries = signal<PlatformAuditLog[]>([]);
  protected readonly next = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly exporting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly open = signal<string | null>(null);
  protected readonly label = auditLabel;
  protected readonly sensitive = auditIsSensitive;
  private readonly companyList = resource({
    loader: () => this.api.invoke(platformCompaniesList, { limit: 500 }),
  });
  protected readonly companies = computed(() =>
    [...(this.companyList.value()?.results ?? [])].sort((a, b) =>
      a.legal_name.localeCompare(b.legal_name, 'fr'),
    ),
  );

  constructor() {
    void this.load(true);
  }

  protected toggle(id: string): void {
    this.open.set(this.open() === id ? null : id);
  }

  protected isTeam(e: PlatformAuditLog): boolean {
    return e.actor_label.startsWith('Équipe PointQR') || e.action.startsWith('platform.');
  }

  /** What was touched: the named object, else the API resource of an activity entry. */
  protected objectOf(e: PlatformAuditLog): string {
    if (e.object_label) return e.object_label;
    if (e.object_type === 'api') return e.object_id.replace(/[-/]/g, ' ');
    return e.object_type || '—';
  }

  protected async load(reset: boolean): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const page = await this.api.invoke(platformAuditList, {
        ...this.filters(),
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

  protected async exportCsv(): Promise<void> {
    this.exporting.set(true);
    try {
      const blob = await this.api.invoke(platformAuditExport, this.filters());
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `journal-pointqr-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      this.toast.error(problemMessage(err, 'Export impossible.'));
    } finally {
      this.exporting.set(false);
    }
  }

  private filters() {
    const kind = this.kind();
    return {
      q: this.q.trim() || undefined,
      company: this.company || undefined,
      date_from: this.from || undefined,
      date_to: this.to || undefined,
      actor_kind: kind && kind !== 'me' ? kind : undefined,
      actor: kind === 'me' ? 'me' : undefined,
    };
  }
}

function cursorOf(url: string | null | undefined): string | null {
  if (!url) return null;
  return new URL(url, 'http://x').searchParams.get('cursor');
}
