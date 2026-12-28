import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  resource,
  signal,
  type WritableSignal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';

import { Api } from '../../api/api';
import { platformCompaniesList } from '../../api/fn/platform/platform-companies-list';
import { platformUsersBlock } from '../../api/fn/platform/platform-users-block';
import { platformUsersEndSessions } from '../../api/fn/platform/platform-users-end-sessions';
import { platformUsersList } from '../../api/fn/platform/platform-users-list';
import { platformUsersUnblock } from '../../api/fn/platform/platform-users-unblock';
import type { PlatformUser } from '../../api/models/platform-user';
import { problemMessage } from '../../core/http/problem';
import { Drawer } from '../../shared/ui/drawer';
import { Avatar } from '../../shared/profile/avatar';
import { EmptyState } from '../../shared/ui/empty-state';
import { PageHeader } from '../../shared/ui/page-header';
import { Skeleton } from '../../shared/ui/skeleton';
import { ToastService } from '../../shared/ui/toast';
import { ResponsiveTable } from '../../shared/ui/responsive-table';

type Act = 'block' | 'unblock' | 'sessions';
const PAGE = 50;
const ROLE_LABELS: Record<string, string> = {
  owner: 'Administrateur principal',
  admin: 'Administrateur',
  agent: 'Agent',
};
const ACT_LABELS: Record<Act, string> = {
  block: 'Bloquer le compte',
  unblock: 'Débloquer le compte',
  sessions: 'Déconnecter partout',
};

/**
 * Every account of every client company (Support): search, filters, last sign-in, two-factor,
 * block / unblock and sign out everywhere — always with a reason, written to the audit trail.
 */
@Component({
  selector: 'pq-platform-users-page',
  imports: [
    EmptyState,
    Avatar,
    Skeleton,
    ResponsiveTable,
    DatePipe,
    FormsModule,
    PageHeader,
    Drawer,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-page-header title="Utilisateurs & accès" eyebrow="Console PointQR" />

    <div class="pq-toolbar">
      <input
        class="pq-input"
        type="search"
        placeholder="Nom, identifiant, e-mail, téléphone, entreprise…"
        aria-label="Rechercher un compte"
        [ngModel]="query()"
        (ngModelChange)="typed($event)"
      />
      <select
        class="pq-select"
        aria-label="Entreprise"
        [ngModel]="company()"
        (ngModelChange)="set(company, $event)"
      >
        <option value="">Toutes les entreprises</option>
        @for (c of companies(); track c.id) {
          <option [value]="c.id">{{ c.legal_name }}</option>
        }
      </select>
      <select
        class="pq-select"
        aria-label="Rôle"
        [ngModel]="role()"
        (ngModelChange)="set(role, $event)"
      >
        <option value="">Tous les rôles</option>
        <option value="owner">Administrateur principal</option>
        <option value="admin">Administrateur</option>
        <option value="agent">Agent</option>
      </select>
      <select
        class="pq-select"
        aria-label="État"
        [ngModel]="status()"
        (ngModelChange)="set(status, $event)"
      >
        <option value="">Tous les états</option>
        <option value="active">Actifs</option>
        <option value="blocked">Bloqués</option>
        <option value="never">Jamais connectés</option>
      </select>
      <select
        class="pq-select"
        aria-label="Trier"
        [ngModel]="ordering()"
        (ngModelChange)="set(ordering, $event)"
      >
        @for (o of orderings; track o.value) {
          <option [value]="o.value">Trier : {{ o.label }}</option>
        }
      </select>
      <span class="pq-count"
        >{{ (users.hasValue() ? users.value() : undefined)?.count ?? 0 }} compte(s)</span
      >
    </div>

    <section class="pq-card wrap">
      @if (users.isLoading() && !users.hasValue()) {
        <pq-skeleton />
      } @else if (users.error() && !users.hasValue()) {
        <pq-empty-state title="Comptes indisponibles" message="Réessayez dans un instant.">
          <button type="button" class="pq-btn" (click)="users.reload()">Réessayer</button>
        </pq-empty-state>
      } @else if (((users.hasValue() ? users.value() : undefined)?.results ?? []).length === 0) {
        <pq-empty-state title="Aucun compte" message="Aucun compte ne correspond à ces filtres." />
      } @else {
        <table class="pq-table">
          <thead>
            <tr>
              <th>Compte</th>
              @if (!grouped()) {
                <th>Entreprise</th>
              }
              <th>Rôle</th>
              <th>Dernière connexion</th>
              <th>Sécurité</th>
              <th>État</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (
              u of (users.hasValue() ? users.value() : undefined)?.results ?? [];
              track u.id;
              let i = $index
            ) {
              @if (
                grouped() &&
                (i === 0 ||
                  (users.hasValue() ? users.value() : undefined)!.results[i - 1].company_id !==
                    u.company_id)
              ) {
                <tr class="group">
                  <th [attr.colspan]="6" scope="rowgroup">
                    {{ u.company }} <span class="pq-mono muted">{{ u.company_code }}</span>
                  </th>
                </tr>
              }
              <tr>
                <td>
                  <span class="pq-person">
                    <pq-avatar [name]="u.display_name || u.username" />
                    <span>
                      <strong>{{ u.display_name || u.username }}</strong>
                      @for (line of contact(u); track $index) {
                        <small>{{ line }}</small>
                      }
                      @if (deleted(u)) {
                        <small class="danger">Compte supprimé</small>
                      }
                    </span>
                  </span>
                </td>
                @if (!grouped()) {
                  <td>
                    {{ u.company }} <small class="pq-mono muted">{{ u.company_code }}</small>
                  </td>
                }
                <td>{{ roleLabel(u) }}</td>
                <td>
                  @if (u.last_login) {
                    {{ u.last_login | date: 'dd/MM/yyyy HH:mm' }}
                  } @else {
                    <span class="muted">Jamais</span>
                  }
                </td>
                <td>
                  <span
                    class="pq-badge"
                    [class.pq-badge-success]="u.mfa_enabled"
                    [attr.title]="u.mfa_enabled ? 'Double authentification' : 'Mot de passe seul'"
                    >{{ u.mfa_enabled ? '2FA' : 'Mot de passe' }}</span
                  >
                </td>
                <td class="pq-corner">
                  <span
                    class="pq-badge"
                    [class.pq-badge-success]="u.is_active"
                    [class.pq-badge-danger]="!u.is_active"
                    >{{ u.is_active ? 'Actif' : 'Bloqué' }}</span
                  >
                </td>
                <td class="pq-row-actions">
                  @if (u.is_active) {
                    <button
                      type="button"
                      class="pq-btn pq-btn-ghost pq-btn-sm"
                      (click)="ask(u, 'sessions')"
                    >
                      Déconnecter
                    </button>
                    <button
                      type="button"
                      class="pq-btn pq-btn-ghost pq-btn-sm danger"
                      (click)="ask(u, 'block')"
                    >
                      Bloquer
                    </button>
                  } @else {
                    <button type="button" class="pq-btn pq-btn-sm" (click)="ask(u, 'unblock')">
                      Débloquer
                    </button>
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
      }
    </section>

    @if (pages() > 1) {
      <nav class="pager" aria-label="Pages">
        <button
          type="button"
          class="pq-btn pq-btn-sm"
          [disabled]="page() === 0"
          (click)="page.set(page() - 1)"
        >
          Précédent
        </button>
        <span class="muted">Page {{ page() + 1 }} / {{ pages() }}</span>
        <button
          type="button"
          class="pq-btn pq-btn-sm"
          [disabled]="page() + 1 >= pages()"
          (click)="page.set(page() + 1)"
        >
          Suivant
        </button>
      </nav>
    }

    <p class="muted note">
      Les mots de passe ne sont jamais visibles. Un mot de passe oublié se réinitialise par
      l'entreprise ou par « Mot de passe oublié ». Chaque intervention est inscrite au journal
      d'audit de l'entreprise, avec son motif.
    </p>

    <pq-drawer [open]="!!pending()" [title]="pendingTitle()" (closed)="pending.set(null)">
      @if (pending(); as p) {
        <form class="confirm" (ngSubmit)="confirm()">
          <p>
            <strong>{{ p.user.display_name || p.user.username }}</strong> —
            {{ p.user.company }}
          </p>
          <p class="muted">
            @switch (p.act) {
              @case ('block') {
                Le compte ne pourra plus se connecter et toutes ses sessions sont fermées
                immédiatement.
              }
              @case ('unblock') {
                Le compte pourra de nouveau se connecter avec son mot de passe actuel.
              }
              @default {
                Toutes les sessions ouvertes sont fermées : il faudra se reconnecter.
              }
            }
          </p>
          <label class="pq-field">
            <span class="pq-label">Motif de l'intervention (obligatoire)</span>
            <textarea
              class="pq-textarea"
              name="reason"
              rows="3"
              minlength="5"
              required
              [(ngModel)]="reason"
            ></textarea>
          </label>
          <button
            type="submit"
            class="pq-btn"
            [class.pq-btn-primary]="p.act !== 'block'"
            [class.pq-btn-danger]="p.act === 'block'"
            [disabled]="busy() || reason.trim().length < 5"
          >
            {{ busy() ? 'En cours…' : pendingTitle() }}
          </button>
        </form>
      }
    </pq-drawer>
  `,
  styles: `
    :host {
      --pq-head-gap: 4px;
      display: grid;
      gap: 16px;
    }
    .wrap {
      overflow-x: auto;
    }
    .wrap table {
      font-size: 0.875rem;
    }
    .group th {
      padding-top: 18px;
      text-align: left;
      font: 600 0.95rem var(--pq-font-display);
      color: var(--pq-accent-text);
      border-bottom: 1px solid var(--pq-border);
    }
    .block {
      display: block;
    }
    .muted {
      color: var(--pq-text-muted);
    }
    .danger {
      color: var(--pq-danger);
    }
    .pager {
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 12px;
    }
    .note {
      margin: 0;
      font-size: 0.8125rem;
    }
    .confirm {
      display: grid;
      gap: 14px;
    }
    .confirm p {
      margin: 0;
    }
  `,
})
export class PlatformUsersPage {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);

  private readonly initial = inject(ActivatedRoute).snapshot.queryParamMap.get('q') ?? '';
  protected readonly query = signal(this.initial);
  private readonly search = signal(this.initial);
  protected readonly role = signal('');
  protected readonly company = signal('');
  protected readonly ordering = signal('company__legal_name');
  protected readonly orderings = [
    { value: 'company__legal_name', label: 'par entreprise' },
    { value: '-created_at', label: 'plus récents' },
    { value: 'display_name', label: 'par nom' },
    { value: '-last_login', label: 'dernière connexion' },
  ];
  /** Sorted by company (and not narrowed to one): a heading per company. */
  protected readonly grouped = computed(
    () => this.ordering() === 'company__legal_name' && !this.company(),
  );
  protected readonly companies = computed(() =>
    [...((this.companyList.hasValue() ? this.companyList.value() : undefined)?.results ?? [])].sort(
      (a, b) => a.legal_name.localeCompare(b.legal_name, 'fr'),
    ),
  );
  private readonly companyList = resource({
    loader: () => this.api.invoke(platformCompaniesList, { limit: 500 }),
  });
  protected readonly status = signal('');
  protected readonly page = signal(0);
  protected readonly pending = signal<{ user: PlatformUser; act: Act } | null>(null);
  protected readonly busy = signal(false);
  protected reason = '';
  private timer: ReturnType<typeof setTimeout> | undefined;

  protected readonly users = resource({
    params: () => ({
      search: this.search() || undefined,
      company: this.company() || undefined,
      ordering: this.ordering(),
      role: (this.role() || undefined) as 'owner' | 'admin' | 'agent' | undefined,
      status: (this.status() || undefined) as 'active' | 'blocked' | 'never' | undefined,
      limit: PAGE,
      offset: this.page() * PAGE,
    }),
    loader: ({ params }) => this.api.invoke(platformUsersList, params),
  });
  protected readonly pages = computed(() =>
    Math.ceil(((this.users.hasValue() ? this.users.value() : undefined)?.count ?? 0) / PAGE),
  );
  protected readonly pendingTitle = computed(() => {
    const p = this.pending();
    return p ? ACT_LABELS[p.act] : '';
  });

  constructor() {
    // A new filter starts again from the first page.
    effect(() => {
      this.search();
      this.company();
      this.ordering();
      this.role();
      this.status();
      this.page.set(0);
    });
  }

  protected typed(value: string): void {
    this.query.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.search.set(value.trim()), 300);
  }

  protected set(target: WritableSignal<string>, value: string): void {
    target.set(value);
  }

  /** Identifier, e-mail and phone, without repeating the e-mail used as identifier. */
  protected contact(user: PlatformUser): string[] {
    const login = user.username.split('~')[0];
    const lines = [login];
    if (user.email && user.email !== login) lines.push(user.email);
    if (user.phone) lines.push(user.phone);
    return lines;
  }

  /** An account removed by its company keeps a renamed identifier (« …~supprime-… »). */
  protected deleted(user: PlatformUser): boolean {
    return user.username.includes('~supprime');
  }

  protected roleLabel(user: PlatformUser): string {
    return user.roles.map((r) => ROLE_LABELS[r] ?? r).join(', ') || '—';
  }

  protected ask(user: PlatformUser, act: Act): void {
    this.reason = '';
    this.pending.set({ user, act });
  }

  protected async confirm(): Promise<void> {
    const p = this.pending();
    if (!p) return;
    this.busy.set(true);
    const body = { reason: this.reason.trim() };
    try {
      if (p.act === 'sessions') {
        const res = await this.api.invoke(platformUsersEndSessions, { id: p.user.id, body });
        this.toast.success(`${res.sessions_ended} session(s) fermée(s).`);
      } else {
        const fn = p.act === 'block' ? platformUsersBlock : platformUsersUnblock;
        await this.api.invoke(fn, { id: p.user.id, body });
        this.toast.success(p.act === 'block' ? 'Compte bloqué.' : 'Compte débloqué.');
        this.users.reload();
      }
      this.pending.set(null);
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
