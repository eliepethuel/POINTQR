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
import type { RoleEnum } from '../../api/models/role-enum';
import type { User } from '../../api/models/user';
import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';
import { RevealOnScroll } from '../../shared/motion';
import { Drawer } from '../../shared/ui/drawer';
import { PageHeader } from '../../shared/ui/page-header';
import { ToastService } from '../../shared/ui/toast';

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
  imports: [FormsModule, PageHeader, Drawer, RevealOnScroll],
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
    <section class="pq-card">
      <table class="pq-table">
        <thead>
          <tr>
            <th>Identifiant</th>
            <th>Nom</th>
            <th>Rôles</th>
            <th>État</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          @for (user of users.value()?.results ?? []; track user.id; let i = $index) {
            <tr pqRevealOnScroll [revealIndex]="i">
              <td class="pq-mono">{{ user.username }}</td>
              <td>{{ user.display_name || '—' }}</td>
              <td>
                @for (role of user.roles; track role) {
                  <span class="pq-badge pq-badge-accent">{{ labels[role] }}</span>
                }
              </td>
              <td>
                <span class="pq-badge" [class.pq-badge-success]="user.is_active">{{
                  user.is_active ? 'actif' : 'désactivé'
                }}</span>
              </td>
              <td>
                <button type="button" class="pq-btn pq-btn-sm" (click)="edit(user)">
                  Modifier
                </button>
              </td>
            </tr>
          }
        </tbody>
      </table>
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
    .actions {
      display: flex;
      gap: 6px;
      justify-content: flex-end;
    }
  `,
})
export class UsersPage {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  protected readonly labels = ROLE_LABELS;
  private readonly session = inject(Session);
  protected readonly isOwner = computed(() => this.session.hasRole('owner'));
  protected readonly editableRoles: RoleEnum[] = ['admin', 'agent'];
  /** The account being edited, when the owner may hand their role over to it. */
  protected readonly transferable = signal<User | null>(null);
  protected readonly users = resource({ loader: () => this.api.invoke(usersList, { limit: 500 }) });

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
      !confirm(
        `Faire de ${name} l'administrateur principal ? Vous resterez administrateur secondaire.`,
      )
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
