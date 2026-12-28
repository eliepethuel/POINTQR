import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import QRCode from 'qrcode';

import { Api } from '../../api/api';
import { agentsApproveJoin } from '../../api/fn/agents/agents-approve-join';
import { agentsList } from '../../api/fn/agents/agents-list';
import { agentsRejectJoin } from '../../api/fn/agents/agents-reject-join';
import { joinCodesCreate } from '../../api/fn/join-codes/join-codes-create';
import { joinCodesList } from '../../api/fn/join-codes/join-codes-list';
import { joinCodesRevoke } from '../../api/fn/join-codes/join-codes-revoke';
import { orgUnitsList } from '../../api/fn/org-units/org-units-list';
import { schedulesList } from '../../api/fn/schedules/schedules-list';
import { sitesList } from '../../api/fn/sites/sites-list';
import type { Agent } from '../../api/models/agent';
import type { ApproveJoinRequest } from '../../api/models/approve-join-request';
import type { JoinCode } from '../../api/models/join-code';
import type { JoinCodeRequest } from '../../api/models/join-code-request';
import { problemMessage } from '../../core/http/problem';
import { Drawer } from '../../shared/ui/drawer';
import { Avatar } from '../../shared/profile/avatar';
import { EmptyState } from '../../shared/ui/empty-state';
import { PageHeader } from '../../shared/ui/page-header';
import { Skeleton } from '../../shared/ui/skeleton';
import { ToastService } from '../../shared/ui/toast';
import { ConfirmService } from '../../shared/ui/confirm';
import { ResponsiveTable } from '../../shared/ui/responsive-table';

const STATES: Record<string, string> = {
  active: 'actif',
  expired: 'expiré',
  exhausted: 'épuisé',
  revoked: 'révoqué',
};

/**
 * Collective join codes (EF-52) and the queue of members to validate (EF-53, RG-19).
 * Individual invitations stay in Agents.
 */
@Component({
  selector: 'pq-memberships-page',
  imports: [
    Avatar,
    Skeleton,
    ResponsiveTable,
    DatePipe,
    FormsModule,
    Drawer,
    EmptyState,
    PageHeader,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './memberships-page.html',
  styleUrl: './memberships-page.css',
})
export class MembershipsPage {
  protected share(uses: number, max: number): number {
    return Math.min(1, uses / max);
  }

  private readonly confirm = inject(ConfirmService);
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  protected readonly states = STATES;

  protected readonly codes = resource({
    loader: () => this.api.invoke(joinCodesList, { limit: 100 }),
  });
  protected readonly pending = resource({
    loader: () => this.api.invoke(agentsList, { status: 'pending', limit: 200 }),
  });
  protected readonly sites = resource({ loader: () => this.api.invoke(sitesList, { limit: 200 }) });
  protected readonly schedules = resource({
    loader: () => this.api.invoke(schedulesList, { limit: 200 }),
  });
  protected readonly units = resource({
    loader: () => this.api.invoke(orgUnitsList, { limit: 500 }),
  });

  protected readonly busy = signal(false);

  // --- codes ---------------------------------------------------------------------------------
  protected readonly creating = signal(false);
  protected form: JoinCodeRequest = this.emptyCode();
  protected readonly shown = signal<{ code: JoinCode; qr: string } | null>(null);

  protected openNew(): void {
    this.form = this.emptyCode();
    this.creating.set(true);
  }

  protected async create(): Promise<void> {
    this.busy.set(true);
    try {
      const created = await this.api.invoke(joinCodesCreate, {
        body: {
          ...this.form,
          max_uses: this.form.max_uses || null,
          site: this.form.site || null,
          org_unit: this.form.org_unit || null,
        },
      });
      this.creating.set(false);
      this.codes.reload();
      await this.show(created);
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async show(code: JoinCode): Promise<void> {
    const qr = await QRCode.toDataURL(code.link, {
      margin: 1,
      width: 320,
      color: { dark: '#0E0F1A', light: '#FFFFFF' },
    });
    this.shown.set({ code, qr });
  }

  protected async copy(link: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(link);
      this.toast.success('Lien copié.');
    } catch {
      this.toast.error('Copie impossible : sélectionnez le lien à la main.');
    }
  }

  protected async revoke(code: JoinCode): Promise<void> {
    if (
      !(await this.confirm.ask({
        title: `Révoquer le code ${code.code} ?`,
        message: "Il ne permettra plus de rejoindre l'entreprise.",
        action: 'Révoquer',
        danger: true,
      }))
    )
      return;
    try {
      await this.api.invoke(joinCodesRevoke, { id: code.id });
      this.toast.success('Code révoqué.');
      this.shown.set(null);
      this.codes.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    }
  }

  // --- validation queue ----------------------------------------------------------------------
  protected readonly approving = signal<Agent | null>(null);
  protected approval: ApproveJoinRequest = { employee_number: '' };

  protected openApprove(agent: Agent): void {
    this.approval = {
      employee_number: '',
      site: agent.site ?? null,
      schedule: null,
      org_unit: agent.org_unit ?? null,
      job_title: '',
    };
    this.approving.set(agent);
  }

  protected async approve(): Promise<void> {
    const agent = this.approving();
    if (!agent) return;
    this.busy.set(true);
    try {
      await this.api.invoke(agentsApproveJoin, { id: agent.id, body: this.approval });
      this.toast.success(`${agent.first_names} ${agent.last_name} peut désormais pointer.`);
      this.approving.set(null);
      this.pending.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async reject(agent: Agent): Promise<void> {
    if (
      !(await this.confirm.ask({
        title: `Refuser l'adhésion de ${agent.first_names} ${agent.last_name} ?`,
        message:
          'La personne ne pourra pas pointer. Elle pourra refaire une demande avec un code valide.',
        action: 'Refuser',
        danger: true,
      }))
    )
      return;
    try {
      await this.api.invoke(agentsRejectJoin, { id: agent.id });
      this.toast.success('Adhésion refusée.');
      this.pending.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    }
  }

  private emptyCode(): JoinCodeRequest {
    return { label: '', days: 7, max_uses: null, email_domain: '', site: null, org_unit: null };
  }
}
