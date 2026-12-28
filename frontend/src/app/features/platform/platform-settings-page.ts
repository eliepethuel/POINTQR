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

import { Api } from '../../api/api';
import { platformSettings } from '../../api/fn/platform/platform-settings';
import { platformSettingsUpdate } from '../../api/fn/platform/platform-settings-update';
import type { PlatformSettings } from '../../api/models/platform-settings';
import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';
import { EmptyState } from '../../shared/ui/empty-state';
import { Skeleton } from '../../shared/ui/skeleton';
import { LucideCreditCard, LucideUserPlus, LucideWrench } from '@lucide/angular';
import { PageHeader } from '../../shared/ui/page-header';
import { ToastService } from '../../shared/ui/toast';
import { ConfirmService } from '../../shared/ui/confirm';

/** Platform settings: sign-up, controlled maintenance, subscription automations. */
@Component({
  selector: 'pq-platform-settings-page',
  imports: [
    LucideCreditCard,
    LucideUserPlus,
    LucideWrench,
    Skeleton,
    EmptyState,
    DatePipe,
    FormsModule,
    PageHeader,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-page-header title="Paramètres de la plateforme" eyebrow="Console PointQR" />

    @if (current.error() && !current.hasValue()) {
      <section class="pq-card">
        <pq-empty-state title="Paramètres indisponibles" message="Réessayez dans un instant.">
          <button type="button" class="pq-btn" (click)="current.reload()">Réessayer</button>
        </pq-empty-state>
      </section>
    } @else if (!current.hasValue()) {
      <section class="pq-card"><pq-skeleton [rows]="6" /></section>
    } @else {
      @let s = current.value();
      <form class="grid" (ngSubmit)="save()">
        <section class="pq-card block">
          <h2>
            <span class="pq-tile" aria-hidden="true"><svg lucideUserPlus [size]="18"></svg></span
            >Inscriptions
          </h2>
          <label class="pq-switch">
            <input
              type="checkbox"
              name="signup"
              [(ngModel)]="form.signup_open"
              [disabled]="!isAdmin()"
            />
            Les entreprises peuvent créer leur espace elles-mêmes
          </label>
          <p class="muted">
            Fermées : la page « Créer mon entreprise » affiche un message et l'équipe crée les
            espaces.
          </p>
        </section>

        <section class="pq-card block" [class.alert]="form.maintenance_mode">
          <h2>
            <span class="pq-tile" aria-hidden="true"><svg lucideWrench [size]="18"></svg></span>Mode
            maintenance contrôlé
          </h2>
          <label class="pq-switch">
            <input
              type="checkbox"
              name="maintenance"
              [(ngModel)]="form.maintenance_mode"
              [disabled]="!isAdmin()"
            />
            Suspendre les modifications des entreprises
          </label>
          <label class="pq-field">
            <span class="pq-label">Message affiché</span>
            <input
              class="pq-input"
              name="message"
              maxlength="300"
              placeholder="PointQR est en maintenance jusqu'à 23 h 30."
              [(ngModel)]="form.maintenance_message"
              [disabled]="!isAdmin()"
            />
          </label>
          <p class="muted">
            Les connexions, la consultation et les pointages continuent ; seules les autres
            modifications sont mises en pause. L'équipe PointQR n'est jamais bloquée.
          </p>
        </section>

        <section class="pq-card block">
          <h2>
            <span class="pq-tile" aria-hidden="true"><svg lucideCreditCard [size]="18"></svg></span
            >Abonnements
          </h2>
          <label class="pq-field">
            <span class="pq-label">Rappels avant échéance (jours, séparés par des virgules)</span>
            <input
              class="pq-input"
              name="reminders"
              [(ngModel)]="reminders"
              [disabled]="!isAdmin()"
            />
          </label>
          <label class="pq-field">
            <span class="pq-label">Période de grâce après échéance (jours)</span>
            <input
              class="pq-input"
              type="number"
              min="0"
              max="90"
              name="grace"
              [(ngModel)]="form.grace_days"
              [disabled]="!isAdmin()"
            />
          </label>
          <label class="pq-switch">
            <input
              type="checkbox"
              name="failed"
              [(ngModel)]="form.failed_payment_reminder"
              [disabled]="!isAdmin()"
            />
            Relancer l'entreprise après un paiement échoué
          </label>
          <p class="muted">
            Après la grâce, l'espace passe en lecture seule ; il revient automatiquement à la
            confirmation d'un paiement.
          </p>
        </section>

        @if (isAdmin()) {
          <div class="actions">
            <span class="muted"
              >Dernière modification : {{ s.updated_at | date: 'dd/MM/yyyy HH:mm' }}</span
            >
            <button type="submit" class="pq-btn pq-btn-primary" [disabled]="busy()">
              Enregistrer
            </button>
          </div>
        }
      </form>
    }
  `,
  styles: `
    :host {
      --pq-head-gap: 4px;
      display: grid;
      gap: 16px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
      gap: 12px;
      align-items: start;
    }
    .block {
      display: grid;
      gap: 14px;
      transition: border-color var(--pq-dur-base) ease;
    }
    .block.alert {
      border-color: var(--pq-warning);
    }
    h2 {
      display: flex;
      align-items: center;
      gap: 12px;
      margin: 0;
      font: 600 1.05rem var(--pq-font-display);
    }
    .muted {
      color: var(--pq-text-muted);
      font-size: 0.8125rem;
      margin: 0;
    }
    .actions {
      grid-column: 1 / -1;
      display: flex;
      justify-content: flex-end;
      align-items: center;
      gap: 12px;
    }
  `,
})
export class PlatformSettingsPage {
  private readonly confirm = inject(ConfirmService);
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  private readonly session = inject(Session);
  protected readonly isAdmin = computed(() => this.session.platformRole() === 'superadmin');
  protected readonly busy = signal(false);
  protected form: Partial<PlatformSettings> = {};
  protected reminders = '';
  protected readonly current = resource({
    loader: async () => {
      const s = await this.api.invoke(platformSettings);
      this.form = { ...s };
      this.reminders = (s.renewal_reminder_days ?? []).join(', ');
      return s;
    },
  });

  protected async save(): Promise<void> {
    if (
      this.form.maintenance_mode &&
      !(this.current.hasValue() ? this.current.value() : undefined)?.maintenance_mode
    ) {
      if (
        !(await this.confirm.ask({
          title: 'Activer la maintenance ?',
          message: 'Les entreprises ne pourront plus rien modifier. Les pointages continuent.',
          action: 'Activer',
          danger: true,
        }))
      )
        return;
    }
    this.busy.set(true);
    try {
      const days = this.reminders
        .split(/[,; ]+/)
        .map((d) => Number(d))
        .filter((d) => Number.isInteger(d) && d > 0);
      await this.api.invoke(platformSettingsUpdate, {
        body: {
          signup_open: this.form.signup_open,
          maintenance_mode: this.form.maintenance_mode,
          maintenance_message: this.form.maintenance_message ?? '',
          renewal_reminder_days: days,
          grace_days: Number(this.form.grace_days),
          failed_payment_reminder: this.form.failed_payment_reminder,
        },
      });
      this.toast.success('Paramètres enregistrés.');
      this.current.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
