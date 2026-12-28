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
import { usersCreate } from '../../api/fn/users/users-create';
import { usersList } from '../../api/fn/users/users-list';
import { usersMakeOwner } from '../../api/fn/users/users-make-owner';
import { usersPartialUpdate } from '../../api/fn/users/users-partial-update';
import { usersResetMfa } from '../../api/fn/users/users-reset-mfa';
import { usersResetPassword } from '../../api/fn/users/users-reset-password';
import type { ResetLink } from '../../api/models/reset-link';
import type { RoleEnum } from '../../api/models/role-enum';
import type { User } from '../../api/models/user';
import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';
import { RevealOnScroll } from '../../shared/motion';
import { Avatar } from '../../shared/profile/avatar';
import { Drawer } from '../../shared/ui/drawer';
import { EmptyState } from '../../shared/ui/empty-state';
import { PageHeader } from '../../shared/ui/page-header';
import { Skeleton } from '../../shared/ui/skeleton';
import { ToastService } from '../../shared/ui/toast';
import { QrCanvas } from '../../kiosk/qr-canvas';
import { RevealPassword } from '../../shared/ui/reveal-password';
import { ConfirmService } from '../../shared/ui/confirm';
import { ResponsiveTable } from '../../shared/ui/responsive-table';

export const ROLE_LABELS: Record<RoleEnum, string> = {
  owner: 'Administrateur principal',
  admin: 'Administrateur secondaire',
  agent: 'Agent',
};

/**
 * Accounts and roles (EF-40, ADR-0016). Accounts are deactivated, never deleted. Only the main
 * administrator names secondary administrators and hands over their own role.
 */
@Component({
  selector: 'pq-users-page',
  imports: [
    Avatar,
    EmptyState,
    Skeleton,
    ResponsiveTable,
    FormsModule,
    PageHeader,
    Drawer,
    RevealOnScroll,
    QrCanvas,
    RevealPassword,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-page-header
      title="Utilisateurs"
      eyebrow="Administration"
      subtitle="Administrateur principal, administrateurs secondaires et agents."
    >
      <button type="button" class="pq-btn pq-btn-primary" (click)="openNew()">
        Nouveau compte
      </button>
    </pq-page-header>
    <div class="pq-toolbar">
      <div class="pq-segmented" role="group" aria-label="Rôle">
        @for (f of filters; track f.value) {
          <button
            type="button"
            [class.on]="role() === f.value"
            [attr.aria-pressed]="role() === f.value"
            (click)="role.set(f.value)"
          >
            {{ f.label }}
          </button>
        }
      </div>
      <input
        class="pq-input"
        type="search"
        placeholder="Nom ou identifiant…"
        aria-label="Rechercher un compte"
        [ngModel]="search()"
        (ngModelChange)="search.set($event)"
      />
      <span class="pq-count">{{ shown().length }} compte(s)</span>
    </div>
    <section class="pq-card">
      @if (users.error()) {
        <pq-empty-state title="Comptes indisponibles" message="Réessayez dans un instant.">
          <button type="button" class="pq-btn" (click)="users.reload()">Réessayer</button>
        </pq-empty-state>
      } @else if (!users.hasValue()) {
        <pq-skeleton [rows]="6" />
      } @else if (shown().length) {
        <table class="pq-table">
          <thead>
            <tr>
              <th>Compte</th>
              <th>Rôles</th>
              <th>État</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (user of shown(); track user.id; let i = $index) {
              <tr pqRevealOnScroll [revealIndex]="i % 15">
                <td>
                  <span class="pq-person">
                    <pq-avatar [name]="user.display_name || user.username" />
                    <span>
                      <strong>{{ user.display_name || user.username }}</strong>
                      <small class="pq-mono">{{ user.username }}</small>
                    </span>
                  </span>
                </td>
                <td class="pq-wide">
                  @for (role of user.roles; track role) {
                    <span
                      class="pq-badge"
                      [class.pq-badge-accent]="role === 'owner'"
                      [class.pq-badge-info]="role === 'admin'"
                      >{{ labels[role] }}</span
                    >
                  }
                </td>
                <td class="pq-corner">
                  <span class="pq-badge" [class.pq-badge-success]="user.is_active">{{
                    user.is_active ? 'actif' : 'désactivé'
                  }}</span>
                </td>
                <td class="pq-row-actions">
                  <button type="button" class="pq-btn pq-btn-sm" (click)="edit(user)">
                    Modifier
                  </button>
                </td>
              </tr>
            }
          </tbody>
        </table>
      } @else {
        <pq-empty-state title="Aucun compte" message="Personne ne correspond à cette recherche." />
      }
    </section>

    <section class="pq-card rights" aria-labelledby="rights-title">
      <h2 id="rights-title">Qui peut faire quoi</h2>
      <ul>
        <li>
          <span class="pq-badge pq-badge-accent">Administrateur principal</span>
          <span>Tout, dont l'offre, les administrateurs et la propriété de l'espace.</span>
        </li>
        <li>
          <span class="pq-badge pq-badge-info">Administrateur secondaire</span>
          <span>La gestion quotidienne : agents, pointages, demandes, rapports, bornes.</span>
        </li>
        <li>
          <span class="pq-badge">Agent</span>
          <span>Pointer, voir son historique, envoyer une demande.</span>
        </li>
      </ul>
    </section>

    <pq-drawer
      [open]="open()"
      [title]="editingId() ? 'Modifier le compte' : 'Nouveau compte'"
      (closed)="open.set(false)"
    >
      <form class="form" (ngSubmit)="save()">
        <label class="pq-field"
          ><span class="pq-label">Identifiant</span>
          <input
            class="pq-input"
            name="username"
            [(ngModel)]="username"
            [disabled]="!!editingId()"
            required
        /></label>
        <label class="pq-field"
          ><span class="pq-label">Nom affiché</span>
          <input class="pq-input" name="display_name" [(ngModel)]="displayName"
        /></label>
        <label class="pq-field"
          ><span class="pq-label">{{
            editingId() ? 'Nouveau mot de passe (optionnel)' : 'Mot de passe'
          }}</span>
          <input
            class="pq-input"
            type="password"
            name="password"
            [(ngModel)]="password"
            minlength="10"
            autocomplete="new-password"
        /></label>
        <fieldset class="roles">
          <legend class="pq-label">Rôles</legend>
          @if (roles().includes('owner')) {
            <p class="pq-hint">
              Administrateur principal : ce rôle ne change que par transfert de propriété.
            </p>
          }
          @for (role of editableRoles; track role) {
            <label
              ><input
                type="checkbox"
                [checked]="roles().includes(role)"
                [disabled]="role === 'admin' && !isOwner()"
                (change)="toggleRole(role)"
              />
              {{ labels[role] }}</label
            >
          }
          @if (!isOwner()) {
            <p class="pq-hint">Seul l'administrateur principal nomme les administrateurs.</p>
          }
        </fieldset>
        @if (editingId()) {
          <label><input type="checkbox" name="active" [(ngModel)]="active" /> Compte actif</label>
        }
        <button type="submit" class="pq-btn pq-btn-primary" [disabled]="roles().length === 0">
          Enregistrer
        </button>
        @if (transferable(); as user) {
          <button type="button" class="pq-btn pq-btn-ghost" (click)="transfer(user)">
            Transférer la propriété à ce compte
          </button>
        }
      </form>
      @if (editing(); as user) {
        @if (canReset(user)) {
          <section class="recovery">
            <h3>Accès perdu</h3>
            <button type="button" class="pq-btn pq-btn-ghost" (click)="resetPassword(user)">
              Réinitialiser le mot de passe
            </button>
            @if (isOwner() && user.roles.includes('admin') && !user.roles.includes('owner')) {
              <button type="button" class="pq-btn pq-btn-ghost" (click)="resetMfa(user)">
                Réinitialiser la double authentification
              </button>
            }
            @if (resetLink(); as r) {
              <div class="reset-link pq-pop-in">
                @if (r.sent_to) {
                  <p class="pq-hint">
                    Lien envoyé à {{ r.sent_to }}. Vous pouvez aussi le montrer :
                  </p>
                } @else {
                  <p class="pq-hint">
                    Pas d'e-mail sur ce compte : faites scanner ce QR, ou copiez le lien.
                  </p>
                }
                <pq-qr-canvas
                  class="reset-qr"
                  [value]="r.link"
                  label="Lien du nouveau mot de passe"
                />
                <button type="button" class="pq-btn pq-btn-sm" (click)="copy(r.link)">
                  Copier le lien
                </button>
                <p class="pq-hint">Valable une seule fois, 24 heures.</p>
              </div>
            }
          </section>
        }
      }
    </pq-drawer>
  `,
  styles: `
    .form {
      display: grid;
      gap: 14px;
    }
    .roles {
      display: grid;
      gap: 8px;
      border: 0;
      padding: 0;
      margin: 0;
    }
    td .pq-badge {
      margin-right: 4px;
    }
    .pq-toolbar {
      margin-bottom: 14px;
    }
    .rights {
      margin-top: 14px;
    }
    .rights h2 {
      margin: 0 0 14px;
      font-size: 1rem;
    }
    .rights ul {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
      gap: 16px 28px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .rights li {
      display: grid;
      justify-items: start;
      gap: 8px;
      color: var(--pq-text-muted);
      font-size: var(--pq-text-sm);
      line-height: 1.5;
    }
    .recovery {
      display: grid;
      gap: 10px;
      margin-top: 24px;
      padding-top: 16px;
      border-top: 1px solid var(--pq-border);
    }
    .recovery h3 {
      margin: 0;
      font-size: 0.9375rem;
    }
    .reset-link {
      display: grid;
      gap: 8px;
      justify-items: start;
    }
    .reset-qr {
      width: 200px;
    }
  `,
})
export class UsersPage {
  private readonly confirm = inject(ConfirmService);
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  protected readonly labels = ROLE_LABELS;
  private readonly session = inject(Session);
  protected readonly isOwner = computed(() => this.session.hasRole('owner'));
  protected readonly editableRoles: RoleEnum[] = ['admin', 'agent'];
  /** The account being edited, when the owner may hand their role over to it. */
  protected readonly transferable = signal<User | null>(null);
  protected readonly users = resource({ loader: () => this.api.invoke(usersList, { limit: 500 }) });

  protected readonly filters: { value: RoleEnum | ''; label: string }[] = [
    { value: '', label: 'Tous' },
    { value: 'admin', label: 'Administrateurs' },
    { value: 'agent', label: 'Agents' },
  ];
  protected readonly role = signal<RoleEnum | ''>('');
  protected readonly search = signal('');
  protected readonly shown = computed(() => {
    const role = this.role();
    const search = this.search().trim().toLowerCase();
    return (this.users.hasValue() ? this.users.value().results : []).filter(
      (u) =>
        (!role || u.roles.includes(role) || (role === 'admin' && u.roles.includes('owner'))) &&
        (!search || `${u.display_name} ${u.username}`.toLowerCase().includes(search)),
    );
  });

  protected readonly open = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly roles = signal<RoleEnum[]>(['agent']);
  protected username = '';
  protected displayName = '';
  protected password = '';
  protected active = true;

  protected openNew(): void {
    this.editingId.set(null);
    this.username = this.displayName = this.password = '';
    this.roles.set(['agent']);
    this.transferable.set(null);
    this.open.set(true);
  }

  protected edit(user: User): void {
    this.resetLink.set(null);
    this.editingId.set(user.id);
    this.username = user.username;
    this.displayName = user.display_name ?? '';
    this.password = '';
    this.active = user.is_active ?? true;
    this.roles.set([...user.roles]);
    const eligible = this.isOwner() && user.is_active && !user.roles.includes('owner');
    this.transferable.set(eligible ? user : null);
    this.open.set(true);
  }

  // --- lost access: new password link, second factor ----------------------------------------

  protected readonly editing = computed(() => {
    const id = this.editingId();
    return (
      (this.users.hasValue() ? this.users.value().results : []).find((u) => u.id === id) ?? null
    );
  });
  protected readonly resetLink = signal<ResetLink | null>(null);

  /** Same rules as the server: the main administrator's account is reset by PointQR only. */
  protected canReset(user: User): boolean {
    if (user.roles.includes('owner') || user.is_active === false) return false;
    return this.isOwner() || !user.roles.includes('admin');
  }

  protected async resetPassword(user: User): Promise<void> {
    try {
      this.resetLink.set(await this.api.invoke(usersResetPassword, { id: user.id }));
      this.toast.success('Nouveau lien créé : les anciens ne fonctionnent plus.');
    } catch (err) {
      this.toast.error(problemMessage(err));
    }
  }

  protected async resetMfa(user: User): Promise<void> {
    const name = user.display_name || user.username;
    if (
      !(await this.confirm.ask({
        title: `Réinitialiser la double authentification de ${name} ?`,
        message: 'À sa prochaine connexion, un nouveau QR sera à scanner avec son téléphone.',
        action: 'Réinitialiser',
      }))
    )
      return;
    try {
      await this.api.invoke(usersResetMfa, { id: user.id });
      this.toast.success(`Double authentification de ${name} réinitialisée.`);
    } catch (err) {
      this.toast.error(problemMessage(err));
    }
  }

  protected async copy(link: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(link);
      this.toast.success('Lien copié.');
    } catch {
      this.toast.error('Copie impossible : sélectionnez le lien à la main.');
    }
  }

  protected toggleRole(role: RoleEnum): void {
    this.roles.update((list) =>
      list.includes(role) ? list.filter((r) => r !== role) : [...list, role],
    );
  }

  protected async save(): Promise<void> {
    const id = this.editingId();
    try {
      if (id) {
        await this.api.invoke(usersPartialUpdate, {
          id,
          body: {
            display_name: this.displayName,
            roles: this.roles(),
            is_active: this.active,
            ...(this.password ? { password: this.password } : {}),
          },
        });
      } else {
        await this.api.invoke(usersCreate, {
          body: {
            username: this.username,
            display_name: this.displayName,
            password: this.password,
            roles: this.roles(),
          },
        });
      }
      this.toast.success('Compte enregistré.');
      this.open.set(false);
      this.users.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    }
  }

  protected async transfer(user: User): Promise<void> {
    const name = user.display_name || user.username;
    if (
      !(await this.confirm.ask({
        title: `Faire de ${name} l'administrateur principal ?`,
        message: 'Vous resterez administrateur secondaire.',
        action: 'Transférer',
        danger: true,
      }))
    )
      return;
    try {
      await this.api.invoke(usersMakeOwner, { id: user.id });
      this.toast.success(`${name} est désormais l'administrateur principal.`);
      this.open.set(false);
      await this.session.refresh();
      this.users.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    }
  }
}
