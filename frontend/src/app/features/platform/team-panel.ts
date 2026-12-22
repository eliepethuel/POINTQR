import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { Api } from '../../api/api';
import { platformTeamCreate } from '../../api/fn/platform/platform-team-create';
import { platformTeamList } from '../../api/fn/platform/platform-team-list';
import { platformTeamPartialUpdate } from '../../api/fn/platform/platform-team-partial-update';
import type { PlatformRoleEnum } from '../../api/models/platform-role-enum';
import type { TeamMember } from '../../api/models/team-member';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../shared/ui/toast';
import { RevealPassword } from '../../shared/ui/reveal-password';
import { ResponsiveTable } from '../../shared/ui/responsive-table';

export const PLATFORM_ROLES: Record<PlatformRoleEnum, string> = {
  superadmin: 'Super-administrateur',
  support: 'Support',
  finance: 'Finance',
  tech: 'Technique',
  auditor: 'Auditeur',
};

/** Accounts of the PointQR team and their role (EF-49), for a super-administrator. */
@Component({
  selector: 'pq-team-panel',
  imports: [ResponsiveTable, DatePipe, FormsModule, RevealPassword],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pq-card">
      <div class="head">
        <p class="muted">
          Support : débloquer un compte, renvoyer un lien, ouvrir un accès d'assistance. Finance :
          paiements, factures et renouvellements, sans accès aux données des clients.
        </p>
        <button
          type="button"
          class="pq-btn pq-btn-primary pq-btn-sm"
          (click)="adding.set(!adding())"
        >
          Nouveau membre
        </button>
      </div>
      @if (adding()) {
        <form class="form" (ngSubmit)="create()" #f="ngForm">
          <div class="pq-grid-2">
            <label class="pq-field"
              ><span class="pq-label">Identifiant</span>
              <input class="pq-input" name="username" [(ngModel)]="form.username" required
            /></label>
            <label class="pq-field"
              ><span class="pq-label">Nom affiché</span>
              <input class="pq-input" name="display" [(ngModel)]="form.display_name"
            /></label>
            <label class="pq-field"
              ><span class="pq-label">Rôle</span>
              <select class="pq-select" name="role" [(ngModel)]="form.platform_role">
                @for (r of roleKeys; track r) {
                  <option [value]="r">{{ roles[r] }}</option>
                }
              </select></label
            >
            <label class="pq-field"
              ><span class="pq-label">Mot de passe provisoire (12 car. min.)</span>
              <input
                class="pq-input"
                type="password"
                name="password"
                autocomplete="new-password"
                minlength="12"
                [(ngModel)]="form.password"
                required
            /></label>
          </div>
          <button type="submit" class="pq-btn pq-btn-primary" [disabled]="busy() || !f.valid">
            Créer
          </button>
        </form>
      }
      <table class="pq-table">
        <thead>
          <tr>
            <th>Membre</th>
            <th>Rôle</th>
            <th>Dernière connexion</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          @for (m of team.value()?.results ?? []; track m.id) {
            <tr>
              <td>
                <strong>{{ m.display_name || m.username }}</strong><br /><span
                  class="muted pq-mono"
                  >{{ m.username }}</span
                >
              </td>
              <td>
                <select
                  class="pq-select"
                  [ngModel]="m.platform_role"
                  (ngModelChange)="update(m, { platform_role: $event })"
                  [attr.aria-label]="'Rôle de ' + m.username"
                >
                  @for (r of roleKeys; track r) {
                    <option [value]="r">{{ roles[r] }}</option>
                  }
                </select>
              </td>
              <td>{{ m.last_login ? (m.last_login | date: 'dd/MM/yyyy HH:mm') : 'jamais' }}</td>
              <td class="pq-row-actions">
                <button
                  type="button"
                  class="pq-btn pq-btn-sm"
                  [class.pq-btn-danger]="m.is_active"
                  (click)="update(m, { is_active: !m.is_active })"
                >
                  {{ m.is_active ? 'Désactiver' : 'Réactiver' }}
                </button>
              </td>
            </tr>
          }
        </tbody>
      </table>
    </section>
  `,
  styles: `
    .head .muted {
      flex: 1 1 320px;
      max-width: 72ch;
    }
    .head {
      display: flex;
      gap: 16px;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 14px;
    }
    .muted {
      margin: 0;
      color: var(--pq-text-muted);
      font-size: 0.8125rem;
    }
    .form {
      display: grid;
      gap: 12px;
      margin-bottom: 18px;
    }
  `,
})
export class TeamPanel {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  protected readonly roles = PLATFORM_ROLES;
  protected readonly roleKeys = Object.keys(PLATFORM_ROLES) as PlatformRoleEnum[];
  protected readonly team = resource({ loader: () => this.api.invoke(platformTeamList, {}) });
  protected readonly adding = signal(false);
  protected readonly busy = signal(false);
  protected form = {
    username: '',
    display_name: '',
    platform_role: 'support' as PlatformRoleEnum,
    password: '',
  };

  protected async create(): Promise<void> {
    this.busy.set(true);
    try {
      await this.api.invoke(platformTeamCreate, { body: this.form });
      this.toast.success(`Compte « ${this.form.username} » créé.`);
      this.form = { username: '', display_name: '', platform_role: 'support', password: '' };
      this.adding.set(false);
      this.team.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async update(
    member: TeamMember,
    body: { platform_role?: PlatformRoleEnum; is_active?: boolean },
  ): Promise<void> {
    try {
      await this.api.invoke(platformTeamPartialUpdate, { id: member.id, body });
      this.toast.success('Membre mis à jour.');
    } catch (err) {
      this.toast.error(problemMessage(err));
    }
    this.team.reload();
  }
}
