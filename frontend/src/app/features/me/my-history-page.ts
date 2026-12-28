import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Api } from '../../api/api';
import { meExport } from '../../api/fn/me/me-export';
import { meHistory } from '../../api/fn/me/me-history';
import { duration, summarize } from '../../agent/history';
import { CountUp, RevealOnScroll } from '../../shared/motion';
import { EmptyState } from '../../shared/ui/empty-state';
import { DAY_TONES } from '../../shared/ui/month-calendar';
import { Skeleton } from '../../shared/ui/skeleton';
import { PageHeader } from '../../shared/ui/page-header';
import { STATUS_LABELS } from '../agents/agent-detail-page';
import { ResponsiveTable } from '../../shared/ui/responsive-table';

/** The agent's own data (ENF-05): history, export, contest via a correction request. */
@Component({
  selector: 'pq-my-history-page',
  imports: [
    CountUp,
    DatePipe,
    EmptyState,
    PageHeader,
    ResponsiveTable,
    RevealOnScroll,
    RouterLink,
    Skeleton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-page-header
      title="Mon historique"
      eyebrow="Mes données"
      subtitle="Heures fixées par le serveur. Une erreur ? Demandez une correction."
    >
      <button type="button" class="pq-btn" (click)="download()">Exporter (CSV)</button>
      <a class="pq-btn pq-btn-primary" routerLink="/app/demandes">Contester un pointage</a>
    </pq-page-header>
    @if (history.error()) {
      <section class="pq-card">
        <pq-empty-state title="Historique indisponible" message="Réessayez dans un instant.">
          <button type="button" class="pq-btn" (click)="history.reload()">Réessayer</button>
        </pq-empty-state>
      </section>
    } @else if (!history.hasValue()) {
      <section class="pq-card"><pq-skeleton [rows]="8" /></section>
    } @else {
      @let t = totals();
      <div class="pq-stats stats">
        <div class="pq-stat">
          <strong [pqCountUp]="t.worked"></strong><small>jours travaillés</small>
        </div>
        <div class="pq-stat">
          <strong [pqCountUp]="t.workedMinutes / 60" countSuffix=" h"></strong
          ><small>travaillées</small>
        </div>
        <div class="pq-stat">
          <strong [class.is-warn]="t.late" [pqCountUp]="t.late"></strong
          ><small>retards · {{ span(t.lateMinutes) }}</small>
        </div>
        <div class="pq-stat">
          <strong [class.is-bad]="t.absences" [pqCountUp]="t.absences"></strong
          ><small>absences</small>
        </div>
      </div>
      <section class="pq-card">
        @if (rows().length) {
          <table class="pq-table">
            <thead>
              <tr>
                <th>Jour</th>
                <th>Statut</th>
                <th>Entrée</th>
                <th>Sortie</th>
                <th>Retard</th>
              </tr>
            </thead>
            <tbody>
              @for (d of rows(); track d.id; let i = $index) {
                <tr pqRevealOnScroll [revealIndex]="i % 15">
                  <td>{{ d.date | date: 'EEE d MMM' }}</td>
                  <td class="pq-corner">
                    <span class="pq-badge status" [attr.data-tone]="tones[d.status]">{{
                      labels[d.status]
                    }}</span>
                  </td>
                  <td class="pq-mono">{{ (d.first_in | date: 'HH:mm') ?? '—' }}</td>
                  <td class="pq-mono">{{ (d.last_out | date: 'HH:mm') ?? '—' }}</td>
                  <td class="pq-mono">{{ d.late_minutes ? span(d.late_minutes) : '—' }}</td>
                </tr>
              }
            </tbody>
          </table>
        } @else {
          <pq-empty-state title="Aucune journée" message="Vos journées pointées arrivent ici." />
        }
      </section>
    }
  `,
  styles: `
    .stats {
      margin-bottom: 14px;
    }
    .status {
      background: color-mix(in srgb, var(--tone) 14%, transparent);
      color: var(--tone);
    }
  `,
})
export class MyHistoryPage {
  private readonly api = inject(Api);
  protected readonly labels = STATUS_LABELS;
  protected readonly span = duration;
  protected readonly tones = DAY_TONES;
  protected readonly history = resource({ loader: () => this.api.invoke(meHistory) });
  protected readonly rows = computed(() =>
    this.history.hasValue() ? this.history.value().workdays : [],
  );
  protected readonly totals = computed(() =>
    summarize(this.rows().map((workday) => ({ date: workday.date, workday, checkins: [] }))),
  );

  protected async download(): Promise<void> {
    const res = await this.api.invoke$Response(meExport);
    const blob =
      res.body instanceof Blob ? res.body : new Blob([res.body as BlobPart], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mes-pointages.csv';
    a.click();
    URL.revokeObjectURL(url);
  }
}
