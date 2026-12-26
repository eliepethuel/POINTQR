import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { Api } from '../../api/api';
import { authProfile } from '../../api/fn/auth/auth-profile';
import { authProfileUpdate } from '../../api/fn/auth/auth-profile-update';
import type { Profile } from '../../api/models/profile';
import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';
import { ThemeService } from '../../core/theme/theme';
import { AvatarEditor } from '../../shared/profile/avatar-editor';
import { PasswordForm } from '../../shared/profile/password-form';
import { PageHeader } from '../../shared/ui/page-header';
import { Skeleton } from '../../shared/ui/skeleton';
import { ToastService } from '../../shared/ui/toast';
import { PLATFORM_ROLES } from './team-panel';

/**
 * « Mon profil » of a member of the PointQR team: name and e-mail, role (set by a
 * super-administrator), two-factor status, password change and theme.
 */
@Component({
  selector: 'pq-platform-profile-page',
  imports: [Skeleton, DatePipe, FormsModule, PageHeader, AvatarEditor, PasswordForm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-page-header title="Mon profil" eyebrow="Console PointQR" />

    @if (profile.isLoading() && !profile.hasValue()) {
      <pq-skeleton />
    } @else if (profile.hasValue() && profile.value(); as p) {
      <div class="grid">
        <section class="pq-card identity">
          <pq-avatar-editor [url]="p.avatar_url" [name]="p.display_name || p.username" />
          <div>
            <strong>{{ p.display_name || p.username }}</strong>
            <span class="muted">{{ roleLabel(p) }}</span>
            <span class="muted small">Identifiant : {{ p.username }}</span>
          </div>
        </section>

        <form class="pq-card form" (ngSubmit)="save()">
          <h2>Mes informations</h2>
          <label class="pq-field">
            <span class="pq-label">Nom affiché</span>
            <input
              class="pq-input"
              name="display_name"
              autocomplete="name"
              maxlength="200"
              required
              [(ngModel)]="name"
            />
          </label>
          <label class="pq-field">
            <span class="pq-label">E-mail</span>
            <input
              class="pq-input"
              name="email"
              type="email"
              autocomplete="email"
              [(ngModel)]="email"
            />
          </label>
          <button type="submit" class="pq-btn pq-btn-primary" [disabled]="busy() || !name.trim()">
            {{ busy() ? 'Enregistrement…' : 'Enregistrer' }}
          </button>
        </form>

        <section class="pq-card form">
          <h2>Mot de passe</h2>
          <pq-password-form />
        </section>

        <section class="pq-card form">
          <h2>Sécurité et préférences</h2>
          <dl>
            <div>
              <dt>Double authentification</dt>
              <dd>
                <span class="pq-badge" [class.pq-badge-success]="p.mfa_enabled">{{
                  p.mfa_enabled ? 'Activée' : 'Non activée'
                }}</span>
              </dd>
            </div>
            <div>
              <dt>Dernière connexion</dt>
              <dd>{{ p.last_login ? (p.last_login | date: 'dd/MM/yyyy HH:mm') : '—' }}</dd>
            </div>
            <div>
              <dt>Thème</dt>
              <dd>
                <button type="button" class="pq-btn pq-btn-sm" (click)="toggleTheme($event)">
                  {{ theme.mode() === 'dark' ? 'Passer au clair' : 'Passer au sombre' }}
                </button>
              </dd>
            </div>
          </dl>
          <p class="muted small">
            Votre rôle et l'accès à la console sont gérés par un super-administrateur, dans « Équipe
            PointQR ». Téléphone d'authentification perdu : demandez-lui de réinitialiser la double
            authentification.
          </p>
        </section>
      </div>
    } @else {
      <p class="pq-error-text" role="alert">Profil indisponible.</p>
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
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr));
      gap: 12px;
      align-items: start;
    }
    .identity {
      grid-column: 1 / -1;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 16px;
    }
    .identity div {
      display: grid;
      gap: 2px;
    }
    .avatar {
      flex: none;
      display: grid;
      place-items: center;
      width: 64px;
      height: 64px;
      border-radius: 50%;
      background: var(--pq-accent-fill);
      color: var(--pq-accent-contrast);
      font: 700 1.4rem var(--pq-font-display);
    }
    .form {
      display: grid;
      gap: 12px;
    }
    h2 {
      margin: 0;
      font: 600 1.05rem var(--pq-font-display);
    }
    dl {
      margin: 0;
      display: grid;
      gap: 10px;
    }
    dl div {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }
    dt {
      color: var(--pq-text-muted);
    }
    dd {
      margin: 0;
    }
    .muted {
      color: var(--pq-text-muted);
    }
    .small {
      margin: 0;
      font-size: 0.8125rem;
    }
  `,
})
export class PlatformProfilePage {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly toast = inject(ToastService);
  protected readonly theme = inject(ThemeService);
  protected readonly busy = signal(false);
  protected name = '';
  protected email = '';

  protected readonly profile = resource({
    loader: async () => {
      const p = await this.api.invoke(authProfile);
      this.fill(p);
      return p;
    },
  });

  protected roleLabel(p: Profile): string {
    return PLATFORM_ROLES[p.platform_role as keyof typeof PLATFORM_ROLES] ?? 'Équipe PointQR';
  }

  protected async save(): Promise<void> {
    this.busy.set(true);
    try {
      const p = await this.api.invoke(authProfileUpdate, {
        body: { display_name: this.name.trim(), email: this.email.trim() },
      });
      this.profile.set(p);
      this.fill(p);
      this.session.user.update((u) =>
        u ? { ...u, display_name: p.display_name ?? u.display_name } : u,
      );
      this.toast.success('Profil enregistré.');
    } catch (err) {
      this.toast.error(problemMessage(err, 'Enregistrement impossible.'));
    } finally {
      this.busy.set(false);
    }
  }

  protected toggleTheme(event: MouseEvent): void {
    this.theme.toggle({ x: event.clientX, y: event.clientY });
  }

  private fill(p: Profile): void {
    this.name = p.display_name || '';
    this.email = p.email || '';
  }
}
