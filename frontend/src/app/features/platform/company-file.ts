import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { Api } from '../../api/api';
import { platformCompaniesChangeOwner } from '../../api/fn/platform/platform-companies-change-owner';
import { platformCompaniesGrant } from '../../api/fn/platform/platform-companies-grant';
import { platformCompaniesOverview } from '../../api/fn/platform/platform-companies-overview';
import { platformCompaniesResetMfa } from '../../api/fn/platform/platform-companies-reset-mfa';
import { platformCompaniesResendConfirmation } from '../../api/fn/platform/platform-companies-resend-confirmation';
import { platformCompaniesSupportAccess } from '../../api/fn/platform/platform-companies-support-access';
import { platformCompaniesUnlock } from '../../api/fn/platform/platform-companies-unlock';
import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';
import { RESOURCE_LABELS, limitOf } from '../../shared/offers';
import { Skeleton } from '../../shared/ui/skeleton';
import { ToastService } from '../../shared/ui/toast';

type Panel = 'support' | 'grant' | 'owner' | 'unlock' | 'mfa' | null;

/**
 * Company record of the console (EF-46): accounts, usage, subscription and its history,
 * support accesses; and the team's actions by role (EF-47 to EF-49).
 */
@Component({
  selector: 'pq-company-file',
  imports: [Skeleton, DatePipe, FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './company-file.html',
  styleUrl: './company-file.css',
})
export class CompanyFile {
  protected ratio(used: number, limit: number): number {
    return Math.min(1, used / limit);
  }
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  private readonly session = inject(Session);

  readonly companyId = input.required<string>();
  readonly changed = output();

  protected readonly resourceLabels = RESOURCE_LABELS;
  protected readonly eventLabels: Record<string, string> = {
    offer_assigned: 'Offre attribuée',
    offer_changed: "Changement d'offre",
    status_changed: "Changement d'état",
    granted: 'Grâce ou capacité accordée',
  };
  protected readonly limitOf = limitOf;
  protected readonly isAdmin = computed(() => this.session.platformRole() === 'superadmin');
  protected readonly canSupport = computed(() =>
    ['superadmin', 'support'].includes(this.session.platformRole()),
  );

  protected readonly file = resource({
    params: () => this.companyId(),
    loader: ({ params }) => this.api.invoke(platformCompaniesOverview, { id: params }),
  });

  protected readonly panel = signal<Panel>(null);
  protected readonly busy = signal(false);
  protected support = { reason: '', minutes: 30 };
  protected grant = {
    reason: '',
    grace_until: '',
    bonus_agents: 0,
    bonus_sites: 0,
    bonus_until: '',
  };
  protected owner = { user: '', reason: '' };
  protected unlockName = '';
  protected mfa = { user: '', reason: '' };

  protected open(panel: Panel): void {
    this.panel.set(this.panel() === panel ? null : panel);
  }

  protected async openSupport(): Promise<void> {
    await this.run(async () => {
      const opened = await this.api.invoke(platformCompaniesSupportAccess, {
        id: this.companyId(),
        body: this.support,
      });
      // The token travels in the fragment: never sent to a server, removed at once by the page.
      window.open(`/assistance#jeton=${encodeURIComponent(opened.token)}`, '_blank', 'noopener');
      this.toast.success("Accès d'assistance ouvert dans un nouvel onglet.");
      this.support = { reason: '', minutes: 30 };
      this.panel.set(null);
      this.file.reload();
    });
  }

  protected async saveGrant(): Promise<void> {
    await this.run(async () => {
      await this.api.invoke(platformCompaniesGrant, {
        id: this.companyId(),
        body: {
          reason: this.grant.reason,
          grace_until: this.grant.grace_until || null,
          bonus_agents: this.grant.bonus_agents,
          bonus_sites: this.grant.bonus_sites,
          bonus_until: this.grant.bonus_until || null,
        },
      });
      this.toast.success('Accordé et inscrit dans l’historique.');
      this.panel.set(null);
      this.file.reload();
      this.changed.emit();
    });
  }

  protected async changeOwner(): Promise<void> {
    await this.run(async () => {
      await this.api.invoke(platformCompaniesChangeOwner, {
        id: this.companyId(),
        body: this.owner,
      });
      this.toast.success('Administrateur principal changé.');
      this.panel.set(null);
      this.file.reload();
    });
  }

  protected async unlock(): Promise<void> {
    await this.run(async () => {
      await this.api.invoke(platformCompaniesUnlock, {
        id: this.companyId(),
        body: { username: this.unlockName },
      });
      this.toast.success(`Compte « ${this.unlockName} » débloqué.`);
      this.unlockName = '';
      this.panel.set(null);
    });
  }

  protected async resetMfa(): Promise<void> {
    await this.run(async () => {
      await this.api.invoke(platformCompaniesResetMfa, {
        id: this.companyId(),
        body: { user: this.mfa.user, reason: this.mfa.reason },
      });
      this.toast.success('Double authentification réinitialisée : un nouveau QR sera proposé.');
      this.mfa = { user: '', reason: '' };
      this.panel.set(null);
    });
  }

  protected async resend(): Promise<void> {
    await this.run(async () => {
      await this.api.invoke(platformCompaniesResendConfirmation, { id: this.companyId() });
      this.toast.success('Nouveau lien de confirmation envoyé.');
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await action();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
