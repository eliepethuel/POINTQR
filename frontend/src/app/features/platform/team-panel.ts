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
import { RevealOnScroll } from '../../shared/motion';
import { Avatar } from '../../shared/profile/avatar';
import { Drawer } from '../../shared/ui/drawer';
import { EmptyState } from '../../shared/ui/empty-state';
import { Skeleton } from '../../shared/ui/skeleton';
import { ToastService } from '../../shared/ui/toast';
import { RevealPassword } from '../../shared/ui/reveal-password';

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
  imports: [
    Avatar,
    DatePipe,
    Drawer,
    EmptyState,
    FormsModule,
    RevealOnScroll,
    RevealPassword,
    Skeleton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="head">
      <p class="muted">
        Support : débloquer un compte, renvoyer un lien, ouvrir un accès d'assistance. Finance :
        paiements, factures et renouvellements, sans accès aux données des clients.
      </p>
      <button type="button" class="pq-btn pq-btn-primary" (click)="adding.set(true)">
        Nouveau membre
      </button>
    </div>
    @if (team.error()) {
      <section class="pq-card">
        <pq-empty-state title="Équipe indisponible" message="Réessayez dans un instant.">
          <button type="button" class="pq-btn" (click)="team.reload()">Réessayer</button>
        </pq-empty-state>
      </section>
    } @else if (!team.hasValue()) {
      <section class="pq-card"><pq-skeleton [rows]="4" /></section>
    } @else {
      <section class="grid" aria-label="Membres">
        @for (m of team.value().results; track m.id; let i = $index) {
          <article class="pq-card" [class.off]="!m.is_active" pqRevealOnScroll [revealIndex]="i">
            <div class="top">
              <span class="pq-person">
                <pq-avatar [name]="m.display_name || m.username" [size]="44" />
                <span>
                  <strong>{{ m.display_name || m.username }}</strong>
                  <small class="pq-mono">{{ m.username }}</small>
                </span>
              </span>
              <span class="pq-badge" [class.pq-badge-success]="m.is_active">{{
                m.is_active ? 'actif' : 'désactivé'
              }}</span>
            </div>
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
            <div class="top">
              <p class="muted">
                Dernière connexion :
                {{ m.last_login ? (m.last_login | date: 'dd/MM/yyyy HH:mm') : 'jamais' }}
              </p>
              <button
                type="button"
                class="pq-btn pq-btn-sm"
                [class.pq-btn-danger]="m.is_active"
                (click)="update(m, { is_active: !m.is_active })"
              >
                {{ m.is_active ? 'Désactiver' : 'Réactiver' }}
              </button>
            </div>
          </article>
        }
      </section>
    }

    <pq-drawer [open]="adding()" title="Nouveau membre" (closed)="adding.set(false)">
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
    </pq-drawer>
  `,
  styles: `
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 16px;
    }
    .head .muted {
      flex: 1 1 320px;
      max-width: 72ch;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
      gap: 14px;
    }
    article {
      display: grid;
      gap: 14px;
    }
    .off .pq-person {
      opacity: 0.55;
    }
    .top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .muted {
      margin: 0;
      color: var(--pq-text-muted);
      font-size: 0.8125rem;
    }
    .form {
      display: grid;
      gap: 14px;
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
