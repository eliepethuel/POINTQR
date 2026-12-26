import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { Api } from '../../api/api';
import { reportSchedulesCreate } from '../../api/fn/report-schedules/report-schedules-create';
import { reportSchedulesDestroy } from '../../api/fn/report-schedules/report-schedules-destroy';
import { reportSchedulesList } from '../../api/fn/report-schedules/report-schedules-list';
import { reportSchedulesPartialUpdate } from '../../api/fn/report-schedules/report-schedules-partial-update';
import { reportSchedulesSendNow } from '../../api/fn/report-schedules/report-schedules-send-now';
import type { FrequencyEnum } from '../../api/models/frequency-enum';
import type { PeriodEnum } from '../../api/models/period-enum';
import type { ReportKindEnum } from '../../api/models/report-kind-enum';
import type { ReportSchedule } from '../../api/models/report-schedule';
import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../shared/ui/toast';
import { ConfirmService } from '../../shared/ui/confirm';

const FREQUENCIES: { value: FrequencyEnum; label: string }[] = [
  { value: 'daily', label: 'Chaque jour' },
  { value: 'weekly', label: 'Chaque semaine' },
  { value: 'monthly', label: 'Chaque mois' },
];
const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const PERIODS: { value: PeriodEnum; label: string }[] = [
  { value: 'previous_day', label: 'La veille' },
  { value: 'previous_week', label: 'La semaine précédente (lundi → dimanche)' },
  { value: 'last_7_days', label: 'Les 7 derniers jours' },
  { value: 'previous_month', label: 'Le mois précédent' },
  { value: 'month_to_date', label: 'Le mois en cours (jusqu’à la veille)' },
  { value: 'last_30_days', label: 'Les 30 derniers jours' },
];
const DEFAULT_PERIOD: Record<FrequencyEnum, PeriodEnum> = {
  daily: 'previous_day',
  weekly: 'previous_week',
  monthly: 'previous_month',
};
/** Documents without a period are not scheduled (the server refuses them too). */
const UNSCHEDULABLE = new Set(['badges', 'full_export']);

interface Draft {
  kinds: ReportKindEnum[];
  frequency: FrequencyEnum;
  weekday: number;
  day_of_month: number;
  hour: number;
  period: PeriodEnum;
  recipients: string;
}

/**
 * Reports e-mailed automatically (EF-38): one, several or all reports, every day, on a chosen weekday or day of
 * the month, at a chosen hour, covering the chosen period. Edit, pause, delete, or send now.
 */
@Component({
  selector: 'pq-schedules-panel',
  imports: [DatePipe, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pq-card">
      <h2>Envois automatiques</h2>
      <p class="muted">
        Les rapports choisis sont générés puis envoyés dans un seul e-mail aux destinataires, au
        jour et à l'heure choisis (heure de l'entreprise).
      </p>
      @if (canEdit()) {
        <form class="grid" (ngSubmit)="submit()">
          <fieldset class="kinds wide">
            <legend class="pq-label">Rapports à envoyer</legend>
            <label class="kind">
              <input
                type="checkbox"
                [checked]="hasAll(draft.kinds)"
                [indeterminate]="draft.kinds.length > 0 && !hasAll(draft.kinds)"
                (change)="toggleAll()"
              />
              <strong>Tous les rapports</strong>
            </label>
            @for (k of schedulable(); track k.value) {
              <label class="kind">
                <input
                  type="checkbox"
                  [checked]="draft.kinds.includes(k.value)"
                  (change)="toggleKind(k.value)"
                />
                {{ k.label }}
              </label>
            }
          </fieldset>
          <label class="pq-field">
            <span class="pq-label">Fréquence</span>
            <select
              class="pq-select"
              name="frequency"
              [ngModel]="draft.frequency"
              (ngModelChange)="setFrequency($event)"
            >
              @for (f of frequencies; track f.value) {
                <option [value]="f.value">{{ f.label }}</option>
              }
            </select>
          </label>
          @if (draft.frequency === 'weekly') {
            <label class="pq-field">
              <span class="pq-label">Jour</span>
              <select class="pq-select" name="weekday" [(ngModel)]="draft.weekday">
                @for (d of weekdays; track $index) {
                  <option [ngValue]="$index">{{ d }}</option>
                }
              </select>
            </label>
          } @else if (draft.frequency === 'monthly') {
            <label class="pq-field">
              <span class="pq-label">Jour du mois</span>
              <select class="pq-select" name="day" [(ngModel)]="draft.day_of_month">
                @for (d of days; track d) {
                  <option [ngValue]="d">le {{ d }}</option>
                }
                <option [ngValue]="0">le dernier jour</option>
              </select>
            </label>
          }
          <label class="pq-field">
            <span class="pq-label">Heure d'envoi</span>
            <select class="pq-select" name="hour" [(ngModel)]="draft.hour">
              @for (h of hours; track h) {
                <option [ngValue]="h">{{ h }} h 00</option>
              }
            </select>
          </label>
          <label class="pq-field wide">
            <span class="pq-label">Période couverte</span>
            <select class="pq-select" name="period" [(ngModel)]="draft.period">
              @for (p of periods; track p.value) {
                <option [value]="p.value">{{ p.label }}</option>
              }
            </select>
          </label>
          <label class="pq-field wide">
            <span class="pq-label">Destinataires (séparés par des virgules)</span>
            <input
              class="pq-input"
              name="recipients"
              type="text"
              inputmode="email"
              [(ngModel)]="draft.recipients"
              placeholder="rh@entreprise.ci, paie@entreprise.ci"
              required
            />
          </label>
          <p class="summary wide">{{ summary(draft) }}</p>
          <div class="actions wide">
            @if (editing()) {
              <button type="button" class="pq-btn pq-btn-ghost" (click)="cancel()">Annuler</button>
            }
            <button
              type="submit"
              class="pq-btn pq-btn-primary"
              [disabled]="busy() || !draft.kinds.length || !draft.recipients.trim()"
            >
              {{ editing() ? 'Enregistrer les modifications' : 'Programmer' }}
            </button>
          </div>
        </form>
      }

      @for (s of schedules(); track s.id) {
        <article class="item" [class.paused]="s.is_active === false">
          <div class="meta">
            <strong>{{ kindsLabel(kindsOf(s)) }}</strong>
            <span>{{ when(s) }}</span>
            <span class="muted"
              >Prochain envoi {{ s.next_period }} · {{ recipientsOf(s) }}
              @if (s.last_sent_at) {
                · dernier envoi le {{ s.last_sent_at | date: 'dd/MM/yyyy HH:mm' }}
              }
            </span>
          </div>
          <span class="pq-badge" [class.pq-badge-success]="s.is_active !== false">
            {{ s.is_active === false ? 'en pause' : 'actif' }}
          </span>
          @if (canEdit()) {
            <div class="row-actions">
              <button type="button" class="pq-btn pq-btn-sm" (click)="sendNow(s)">
                Envoyer maintenant
              </button>
              <button type="button" class="pq-btn pq-btn-ghost pq-btn-sm" (click)="edit(s)">
                Modifier
              </button>
              <button type="button" class="pq-btn pq-btn-ghost pq-btn-sm" (click)="toggle(s)">
                {{ s.is_active === false ? 'Reprendre' : 'Pause' }}
              </button>
              <button type="button" class="pq-btn pq-btn-ghost pq-btn-sm" (click)="remove(s)">
                Supprimer
              </button>
            </div>
          }
        </article>
      } @empty {
        <p class="muted">Aucun envoi programmé.</p>
      }
    </section>
  `,
  styles: `
    h2 {
      margin: 0 0 6px;
      font: 600 1rem var(--pq-font-display);
    }
    .muted {
      color: var(--pq-text-muted);
      font-size: 0.8125rem;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 12px;
      margin: 14px 0;
      align-items: end;
    }
    .wide {
      grid-column: 1 / -1;
    }
    .kinds {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 18px;
      margin: 0;
      padding: 0;
      border: 0;
    }
    .kind {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-height: 44px;
      font-size: 0.875rem;
      cursor: pointer;
    }
    .kind input {
      width: 18px;
      height: 18px;
      accent-color: var(--pq-accent-fill);
    }
    .summary {
      margin: 0;
      padding: 10px 12px;
      border-radius: var(--pq-radius-sm);
      background: color-mix(in srgb, var(--pq-accent) 10%, transparent);
      font-size: 0.875rem;
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
    .item {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      padding: 12px 0;
      border-top: 1px solid var(--pq-border);
    }
    .item.paused .meta {
      opacity: 0.6;
    }
    .meta {
      flex: 1 1 260px;
      display: grid;
      gap: 2px;
    }
    .row-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
  `,
})
export class SchedulesPanel {
  private readonly confirm = inject(ConfirmService);
  /** Report kinds offered by the page. */
  readonly kinds = input.required<readonly { value: ReportKindEnum; label: string }[]>();
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  private readonly session = inject(Session);

  protected readonly frequencies = FREQUENCIES;
  protected readonly weekdays = WEEKDAYS;
  protected readonly periods = PERIODS;
  protected readonly days = Array.from({ length: 28 }, (_, i) => i + 1);
  protected readonly hours = Array.from({ length: 24 }, (_, i) => i);
  protected readonly canEdit = computed(() => this.session.hasRole('owner', 'admin'));
  protected readonly schedulable = computed(() =>
    this.kinds().filter((k) => !UNSCHEDULABLE.has(k.value)),
  );
  protected readonly busy = signal(false);
  protected readonly editing = signal<string | null>(null);
  protected draft: Draft = this.empty();

  private readonly list = resource({
    loader: () => this.api.invoke(reportSchedulesList, { limit: 50 }),
  });
  protected readonly schedules = computed(() =>
    this.list.hasValue() ? (this.list.value()?.results ?? []) : [],
  );

  protected setFrequency(value: FrequencyEnum): void {
    this.draft = { ...this.draft, frequency: value, period: DEFAULT_PERIOD[value] };
  }

  protected hasAll(kinds: readonly ReportKindEnum[]): boolean {
    return this.schedulable().every((k) => kinds.includes(k.value));
  }

  protected toggleAll(): void {
    const kinds = this.hasAll(this.draft.kinds) ? [] : this.schedulable().map((k) => k.value);
    this.draft = { ...this.draft, kinds };
  }

  protected toggleKind(kind: ReportKindEnum): void {
    const chosen = this.draft.kinds;
    const kinds = chosen.includes(kind) ? chosen.filter((k) => k !== kind) : [...chosen, kind];
    this.draft = { ...this.draft, kinds };
  }

  protected kindsOf(s: ReportSchedule): ReportKindEnum[] {
    return s.kinds ?? (s.kind ? [s.kind] : []);
  }

  /** « Tous les rapports », or the chosen ones in the order of the page. */
  protected kindsLabel(kinds: readonly ReportKindEnum[]): string {
    if (this.hasAll(kinds)) return 'Tous les rapports';
    return this.schedulable()
      .filter((k) => kinds.includes(k.value))
      .map((k) => k.label)
      .join(', ');
  }

  protected recipientsOf(s: ReportSchedule): string {
    return Array.isArray(s.recipients) ? s.recipients.join(', ') : '';
  }

  /** « Chaque mercredi à 18 h, la semaine précédente ». */
  protected when(s: {
    frequency: FrequencyEnum;
    weekday?: number;
    day_of_month?: number;
    hour?: number;
    period?: string;
  }): string {
    const at = `à ${s.hour ?? 7} h`;
    const day =
      s.frequency === 'daily'
        ? 'Chaque jour'
        : s.frequency === 'weekly'
          ? `Chaque ${WEEKDAYS[s.weekday ?? 0] ?? 'lundi'}`
          : s.day_of_month === 0
            ? 'Le dernier jour de chaque mois'
            : `Le ${s.day_of_month} de chaque mois`;
    const wanted = s.period || DEFAULT_PERIOD[s.frequency];
    const period = PERIODS.find((p) => p.value === wanted);
    return `${day} ${at} · ${period?.label.toLowerCase() ?? ''}`;
  }

  protected summary(d: Draft): string {
    if (!d.kinds.length) return 'Choisissez au moins un rapport.';
    return `${this.kindsLabel(d.kinds)} : ${this.when(d)}.`;
  }

  protected edit(s: ReportSchedule): void {
    this.editing.set(s.id);
    this.draft = {
      kinds: this.kindsOf(s),
      frequency: s.frequency,
      weekday: s.weekday ?? 0,
      day_of_month: s.day_of_month ?? 1,
      hour: s.hour ?? 7,
      period: (s.period as PeriodEnum) || DEFAULT_PERIOD[s.frequency],
      recipients: this.recipientsOf(s),
    };
  }

  protected cancel(): void {
    this.editing.set(null);
    this.draft = this.empty();
  }

  protected async submit(): Promise<void> {
    const recipients = this.draft.recipients
      .split(/[,;\s]+/)
      .map((r) => r.trim())
      .filter(Boolean);
    const body = {
      kinds: this.draft.kinds,
      frequency: this.draft.frequency,
      weekday: Number(this.draft.weekday),
      day_of_month: Number(this.draft.day_of_month),
      hour: Number(this.draft.hour),
      period: this.draft.period,
      recipients,
    };
    const id = this.editing();
    await this.run(
      async () => {
        if (id) await this.api.invoke(reportSchedulesPartialUpdate, { id, body });
        else await this.api.invoke(reportSchedulesCreate, { body: { ...body, is_active: true } });
        this.cancel();
      },
      id ? 'Envoi modifié.' : 'Envoi programmé.',
    );
  }

  protected sendNow(s: ReportSchedule): Promise<void> {
    return this.run(
      () => this.api.invoke(reportSchedulesSendNow, { id: s.id }),
      `Envoi en cours vers ${this.recipientsOf(s)}.`,
    );
  }

  protected toggle(s: ReportSchedule): Promise<void> {
    return this.run(
      () =>
        this.api.invoke(reportSchedulesPartialUpdate, {
          id: s.id,
          body: { is_active: s.is_active === false },
        }),
      s.is_active === false ? 'Envoi repris.' : 'Envoi mis en pause.',
    );
  }

  protected async remove(s: ReportSchedule): Promise<void> {
    if (
      !(await this.confirm.ask({
        title: `Supprimer l'envoi « ${this.kindsLabel(this.kindsOf(s))} » ?`,
        message: 'Plus aucun e-mail ne partira pour cet envoi.',
        action: 'Supprimer',
        danger: true,
      }))
    )
      return;
    return this.run(() => this.api.invoke(reportSchedulesDestroy, { id: s.id }), 'Envoi supprimé.');
  }

  private empty(): Draft {
    return {
      kinds: ['punctuality'],
      frequency: 'monthly',
      weekday: 0,
      day_of_month: 1,
      hour: 7,
      period: 'previous_month',
      recipients: '',
    };
  }

  private async run(action: () => Promise<unknown>, done: string): Promise<void> {
    this.busy.set(true);
    try {
      await action();
      this.toast.success(done);
      this.list.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
