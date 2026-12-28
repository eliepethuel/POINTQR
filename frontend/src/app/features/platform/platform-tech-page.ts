import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { EChartsCoreOption } from 'echarts/core';

import { Api } from '../../api/api';
import { platformBackups } from '../../api/fn/platform/platform-backups';
import { platformIntegrations } from '../../api/fn/platform/platform-integrations';
import { platformIntegrationsTest } from '../../api/fn/platform/platform-integrations-test';
import { platformMonitoring } from '../../api/fn/platform/platform-monitoring';
import { platformSettingsUpdate } from '../../api/fn/platform/platform-settings-update';
import { platformWebhooksList } from '../../api/fn/platform/platform-webhooks-list';
import type { Integration } from '../../api/models/integration';
import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';
import { ChartTheme } from '../../shared/charts/chart-theme';
import { EChart } from '../../shared/charts/echart';
import { EmptyState } from '../../shared/ui/empty-state';
import { Skeleton } from '../../shared/ui/skeleton';
import { LucideDatabase } from '@lucide/angular';
import { PageHeader } from '../../shared/ui/page-header';
import { ToastService } from '../../shared/ui/toast';
import { ResponsiveTable } from '../../shared/ui/responsive-table';

const OUTCOMES: Record<string, string> = {
  processed: 'Traité',
  ignored: 'Ignoré',
  rejected: 'Refusé',
  unknown: 'Paiement inconnu',
  error: 'Erreur',
};

/** Technical monitoring: requests, errors, database, queue, disk, backups and integrations. */
@Component({
  selector: 'pq-platform-tech-page',
  imports: [
    LucideDatabase,
    Skeleton,
    EmptyState,
    ResponsiveTable,
    DatePipe,
    DecimalPipe,
    FormsModule,
    PageHeader,
    EChart,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-page-header title="Surveillance technique" eyebrow="Console PointQR · Technique">
      <button type="button" class="pq-btn" (click)="refresh()">Actualiser</button>
    </pq-page-header>

    @if (monitoring.error() && !monitoring.hasValue()) {
      <section class="pq-card">
        <pq-empty-state title="Mesures indisponibles" message="Réessayez dans un instant.">
          <button type="button" class="pq-btn" (click)="monitoring.reload()">Réessayer</button>
        </pq-empty-state>
      </section>
    } @else if (!monitoring.hasValue()) {
      <section class="pq-card"><pq-skeleton [rows]="6" /></section>
    } @else {
      @let m = monitoring.value();
      <section class="pq-stats" aria-label="Mesures">
        <div class="pq-stat">
          <strong>{{ m.requests.requests_per_minute | number: '1.0-1' }}</strong>
          <small>requêtes / minute (1 h)</small>
        </div>
        <div class="pq-stat">
          <strong>{{ m.requests.mean_ms }} ms</strong>
          <small>temps de réponse moyen</small>
        </div>
        <div class="pq-stat">
          <strong [class.is-bad]="m.requests.errors_5xx > 0">{{ m.requests.errors_5xx }}</strong>
          <small>erreurs serveur (5xx, 1 h)</small>
        </div>
        <div class="pq-stat">
          <strong>{{ m.requests.errors_4xx }}</strong>
          <small>refus et erreurs client (4xx)</small>
        </div>
        <div class="pq-stat">
          <strong [class.is-warn]="(m.queue.waiting ?? 0) > 50">{{
            m.queue.ok ? m.queue.waiting : '—'
          }}</strong>
          <small>tâches en attente</small>
        </div>
        <div class="pq-stat">
          <strong [class.is-bad]="m.disk.used_pct > 85">{{ m.disk.used_pct }} %</strong>
          <span class="pq-meter disk" [class.full]="m.disk.used_pct > 85" aria-hidden="true"
            ><span [style.transform]="'scaleX(' + m.disk.used_pct / 100 + ')'"></span
          ></span>
          <small>disque utilisé · {{ size(m.disk.free_bytes) }} libres</small>
        </div>
      </section>

      <section class="pq-card">
        <h2>Requêtes de la dernière heure</h2>
        <div class="chart">
          <pq-echart [options]="chart()" label="Requêtes et erreurs par minute" />
        </div>
        <p class="muted">
          Version {{ m.version || '—' }} · base de données {{ size(m.database.size_bytes) }},
          {{ m.database.connections }} connexion(s) dont {{ m.database.active }} active(s) · mesuré
          à {{ m.checked_at | date: 'HH:mm:ss' }}
        </p>
      </section>

      <section class="pq-card wrap">
        <h2>Tâches planifiées</h2>
        <table class="pq-table">
          <thead>
            <tr>
              <th>Tâche</th>
              <th>Dernière exécution</th>
              <th>État</th>
            </tr>
          </thead>
          <tbody>
            @for (t of m.tasks; track t.name) {
              <tr>
                <td>
                  {{ t.name }}<small class="muted block pq-mono">{{ t.task }}</small>
                </td>
                <td>{{ t.last_run_at ? (t.last_run_at | date: 'dd/MM/yyyy HH:mm') : 'Jamais' }}</td>
                <td class="pq-corner">
                  <span class="pq-badge" [class.pq-badge-success]="t.enabled">{{
                    t.enabled ? 'Active' : 'Désactivée'
                  }}</span>
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="3" class="muted">Aucune tâche enregistrée.</td>
              </tr>
            }
          </tbody>
        </table>
      </section>
    }

    @if (backups.hasValue() ? backups.value() : undefined; as b) {
      <section class="pq-card">
        <h2>Sauvegardes</h2>
        <div class="backup">
          <span class="pq-tile" [attr.data-tone]="b.fresh ? 'success' : 'danger'" aria-hidden="true"
            ><svg lucideDatabase [size]="19"></svg
          ></span>
          @if (b.last) {
            <div>
              <strong
                >Dernière sauvegarde : {{ b.last.created_at | date: 'dd/MM/yyyy HH:mm' }}</strong
              >
              <span class="muted block"
                >{{ b.last.name }} · {{ size(b.last.size_bytes) }} · conservées
                {{ b.keep_days }} jours · {{ b.location }}</span
              >
            </div>
          } @else {
            <strong>{{
              b.folder_visible
                ? 'Aucune sauvegarde trouvée'
                : 'Dossier des sauvegardes non visible ici'
            }}</strong>
          }
        </div>
        <form class="restore" (ngSubmit)="saveRestore()">
          <span>Dernier test de restauration :</span>
          <input
            class="pq-input"
            type="date"
            name="date"
            [(ngModel)]="restoreDate"
            [disabled]="!isAdmin()"
          />
          <input
            class="pq-input note"
            name="note"
            placeholder="Ex. : restauration complète sur un serveur de test, 4 min"
            [(ngModel)]="restoreNote"
            [disabled]="!isAdmin()"
          />
          @if (isAdmin()) {
            <button type="submit" class="pq-btn pq-btn-sm">Enregistrer</button>
          }
        </form>
        <p class="muted">
          Une sauvegarde jamais restaurée n'est pas une garantie : testez une restauration au moins
          une fois par trimestre.
        </p>
      </section>
    }

    <section class="pq-card wrap">
      <h2>Intégrations</h2>
      <table class="pq-table">
        <thead>
          <tr>
            <th>Service</th>
            <th>Prestataire</th>
            <th>Mode</th>
            <th>État</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          @for (
            i of (integrations.hasValue() ? integrations.value() : undefined) ?? [];
            track i.key
          ) {
            <tr>
              <td>
                <strong>{{ i.name }}</strong><small class="muted block">{{ i.detail }}</small>
                @if (i.webhook_url) {
                  <small class="muted block pq-mono">{{ i.webhook_url }}</small>
                }
              </td>
              <td>{{ i.provider }}</td>
              <td>{{ i.mode }}</td>
              <td class="pq-corner">
                <span
                  class="pq-badge"
                  [class.pq-badge-success]="i.configured"
                  [class.pq-badge-danger]="!i.configured"
                  >{{ i.configured ? 'Configuré' : 'Non configuré' }}</span
                >
                @if (tests()[i.key]; as r) {
                  <small class="block" [class.ok]="r.ok" [class.bad]="!r.ok">{{ r.message }}</small>
                }
              </td>
              <td class="pq-row-actions">
                @if (i.testable) {
                  <button type="button" class="pq-btn pq-btn-sm" (click)="test(i)">Tester</button>
                }
              </td>
            </tr>
          }
        </tbody>
      </table>
      <p class="muted">
        Les clés et mots de passe ne sont jamais affichés ; ils restent dans la configuration du
        serveur.
      </p>
    </section>

    <section class="pq-card wrap">
      <h2>Notifications du prestataire de paiement (webhooks)</h2>
      @if (((webhooks.hasValue() ? webhooks.value() : undefined)?.results ?? []).length === 0) {
        <p class="muted">Aucun appel reçu.</p>
      } @else {
        <table class="pq-table">
          <thead>
            <tr>
              <th>Reçu</th>
              <th>Résultat</th>
              <th>Statut annoncé</th>
              <th>Paiement</th>
              <th>Détail</th>
            </tr>
          </thead>
          <tbody>
            @for (
              w of (webhooks.hasValue() ? webhooks.value() : undefined)?.results ?? [];
              track w.id
            ) {
              <tr>
                <td class="nowrap">{{ w.received_at | date: 'dd/MM HH:mm:ss' }}</td>
                <td class="pq-corner">
                  <span
                    class="pq-badge"
                    [class.pq-badge-success]="w.outcome === 'processed'"
                    [class.pq-badge-danger]="w.outcome === 'error' || w.outcome === 'rejected'"
                    >{{ outcome(w.outcome) }}</span
                  >
                </td>
                <td>{{ w.status || '—' }}</td>
                <td class="pq-mono">{{ w.payment_reference || w.reference || '—' }}</td>
                <td class="muted">{{ w.detail }}</td>
              </tr>
            }
          </tbody>
        </table>
      }
    </section>
  `,
  styles: `
    :host {
      --pq-head-gap: 4px;
      display: grid;
      gap: 16px;
    }
    .muted {
      color: var(--pq-text-muted);
      font-size: 0.8125rem;
    }
    p.muted {
      margin: 8px 0 0;
    }
    h2 {
      margin: 0 0 10px;
      font: 600 1.05rem var(--pq-font-display);
    }
    .chart {
      height: 240px;
    }
    .wrap {
      overflow-x: auto;
    }
    .wrap table {
      font-size: 0.875rem;
    }
    .block {
      display: block;
    }
    .nowrap {
      white-space: nowrap;
    }
    .ok {
      color: var(--pq-success);
    }
    .bad {
      color: var(--pq-danger);
    }
    .backup {
      display: flex;
      gap: 12px;
      align-items: center;
    }
    .disk {
      height: 5px;
    }
    .disk.full > span {
      background: var(--pq-danger);
    }
    .restore {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-top: 14px;
      font-size: 0.875rem;
    }
    .restore .note {
      flex: 1 1 260px;
    }
  `,
})
export class PlatformTechPage {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  private readonly session = inject(Session);
  protected readonly isAdmin = computed(() => this.session.platformRole() === 'superadmin');
  protected readonly monitoring = resource({ loader: () => this.api.invoke(platformMonitoring) });
  protected readonly backups = resource({
    loader: async () => {
      const b = await this.api.invoke(platformBackups);
      this.restoreDate = b.last_restore_test_at ?? '';
      this.restoreNote = b.last_restore_test_note ?? '';
      return b;
    },
  });
  protected readonly integrations = resource({
    loader: () => this.api.invoke(platformIntegrations),
  });
  protected readonly webhooks = resource({
    loader: () => this.api.invoke(platformWebhooksList, { limit: 30 }),
  });
  private readonly theme = inject(ChartTheme);
  protected readonly tests = signal<Record<string, { ok: boolean; message: string }>>({});
  protected restoreDate = '';
  protected restoreNote = '';
  protected readonly chart = computed<EChartsCoreOption>(() => {
    const series =
      (this.monitoring.hasValue() ? this.monitoring.value() : undefined)?.requests.series ?? [];
    const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const { tooltip, category, value } = this.theme.base();
    const c = this.theme.colors();
    return {
      grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
      tooltip: { ...tooltip, trigger: 'axis' },
      xAxis: { ...category, data: series.map((s) => time.format(s.minute * 1000)) },
      yAxis: { ...value, minInterval: 1 },
      series: [
        {
          name: 'Requêtes',
          type: 'bar',
          data: series.map((s) => s.requests),
          itemStyle: { color: c.accent, borderRadius: [3, 3, 0, 0] },
        },
        {
          name: 'Erreurs 5xx',
          type: 'line',
          data: series.map((s) => s.errors_5xx),
          itemStyle: { color: c.danger },
        },
      ],
    };
  });

  constructor() {
    const timer = setInterval(() => this.monitoring.reload(), 30_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected refresh(): void {
    this.monitoring.reload();
    this.backups.reload();
    this.integrations.reload();
    this.webhooks.reload();
  }

  protected outcome(key: string): string {
    return OUTCOMES[key] ?? key;
  }

  protected size(bytes: number): string {
    const units = ['o', 'Ko', 'Mo', 'Go', 'To'];
    let value = bytes;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
      value /= 1024;
      unit++;
    }
    return `${new DecimalPipe('fr-FR').transform(value, '1.0-1')} ${units[unit]}`;
  }

  protected async test(i: Integration): Promise<void> {
    try {
      const r = await this.api.invoke(platformIntegrationsTest, { key: i.key });
      this.tests.update((t) => ({ ...t, [i.key]: r }));
    } catch (err) {
      this.toast.error(problemMessage(err));
    }
  }

  protected async saveRestore(): Promise<void> {
    try {
      await this.api.invoke(platformSettingsUpdate, {
        body: {
          last_restore_test_at: this.restoreDate || null,
          last_restore_test_note: this.restoreNote,
        },
      });
      this.toast.success('Test de restauration enregistré.');
      this.backups.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    }
  }
}
