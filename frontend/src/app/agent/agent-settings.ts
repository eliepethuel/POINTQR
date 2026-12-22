import {
  ChangeDetectionStrategy,
  Component,
  inject,
  output,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { Api } from '../api/api';
import { authProfile } from '../api/fn/auth/auth-profile';
import { authProfileUpdate } from '../api/fn/auth/auth-profile-update';
import type { Profile } from '../api/models/profile';
import { Session } from '../core/auth/session';
import { problemMessage } from '../core/http/problem';
import { NotificationCenter } from '../core/notifications/notification-center';
import { AvatarEditor } from '../shared/profile/avatar-editor';
import { PasswordForm } from '../shared/profile/password-form';
import { ThemeService, type ThemeMode } from '../core/theme/theme';

interface Draft {
  first_names: string;
  last_name: string;
  phone: string;
  email: string;
}

/**
 * « Paramètres » tab of the agent app: the person edits their name and contact details, sees
 * their profile photo and password, sees what only the administrators can change, picks the
 * dark or light theme and turns on notifications on this phone.
 */
@Component({
  selector: 'pq-agent-settings',
  imports: [FormsModule, AvatarEditor, PasswordForm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (profile.isLoading() && !profile.hasValue()) {
      <p class="muted center">Chargement…</p>
    } @else if (profile.value(); as p) {
      <section class="settings">
        <div class="identity pq-card">
          <pq-avatar-editor
            [url]="p.avatar_url"
            [name]="(p.first_names || '') + ' ' + (p.last_name || '')"
            [size]="72"
          />
          <div class="who">
            <strong>{{ p.first_names }} {{ p.last_name }}</strong>
            <span class="muted">{{ p.job_title || 'Agent' }}</span>
          </div>
        </div>

        <h3 class="group">Mon profil</h3>
        <form class="pq-card form" (ngSubmit)="save()">
          <h2>Mes informations</h2>
          <label class="pq-field">
            <span class="pq-label">Prénoms</span>
            <input
              class="pq-input"
              name="first_names"
              [(ngModel)]="draft.first_names"
              autocomplete="given-name"
              required
            />
          </label>
          <label class="pq-field">
            <span class="pq-label">Nom</span>
            <input
              class="pq-input"
              name="last_name"
              [(ngModel)]="draft.last_name"
              autocomplete="family-name"
              required
            />
          </label>
          <label class="pq-field">
            <span class="pq-label">Téléphone</span>
            <input
              class="pq-input"
              name="phone"
              type="tel"
              inputmode="tel"
              [(ngModel)]="draft.phone"
              autocomplete="tel"
            />
          </label>
          <label class="pq-field">
            <span class="pq-label">E-mail de contact</span>
            <input
              class="pq-input"
              name="email"
              type="email"
              inputmode="email"
              [(ngModel)]="draft.email"
              autocomplete="email"
            />
          </label>
          @if (error(); as message) {
            <p class="pq-error-text" role="alert">{{ message }}</p>
          }
          @if (saved()) {
            <p class="ok" role="status">Vos informations sont enregistrées.</p>
          }
          <button type="submit" class="pq-btn pq-btn-primary big" [disabled]="busy()">
            {{ busy() ? 'Enregistrement…' : 'Enregistrer' }}
          </button>
        </form>

        <h3 class="group">Sécurité</h3>
        <section class="pq-card">
          <h2>Mot de passe</h2>
          <pq-password-form />
        </section>

        <h3 class="group">Préférences</h3>
        <section class="pq-card">
          <h2>Apparence</h2>
          <div class="segmented" role="radiogroup" aria-label="Thème de l'application">
            @for (option of themes; track option.mode) {
              <button
                type="button"
                role="radio"
                [attr.aria-checked]="theme.mode() === option.mode"
                [class.on]="theme.mode() === option.mode"
                (click)="theme.set(option.mode, { x: $event.clientX, y: $event.clientY })"
              >
                <span aria-hidden="true">{{ option.icon }}</span> {{ option.label }}
              </button>
            }
          </div>
        </section>

        <section class="pq-card">
          <h2>Notifications</h2>
          @switch (center.push()) {
            @case ('on') {
              <p class="muted">Ce téléphone reçoit vos notifications, même application fermée.</p>
              <button type="button" class="pq-btn pq-btn-ghost big" (click)="center.disablePush()">
                Désactiver sur ce téléphone
              </button>
            }
            @case ('off') {
              <p class="muted">
                Recevez vos pointages, les réponses à vos demandes et les rappels sur ce téléphone.
              </p>
              <button type="button" class="pq-btn pq-btn-highlight big" (click)="enablePush()">
                Activer les notifications
              </button>
            }
            @case ('denied') {
              <p class="muted">
                Les notifications sont bloquées : autorisez-les dans les réglages du navigateur pour
                ce site, puis revenez ici.
              </p>
            }
            @case ('unsupported') {
              <p class="muted">
                Installez PointQR sur l'écran d'accueil (sur iPhone : Partager → « Sur l'écran
                d'accueil ») pour recevoir les notifications.
              </p>
            }
            @default {
              <p class="muted">Les notifications s'affichent dans la cloche, en haut.</p>
            }
          }
        </section>

        <h3 class="group">Informations de l'entreprise</h3>
        <dl class="pq-card facts">
          <h2>Géré par votre administrateur</h2>
          <div>
            <dt>Identifiant de connexion</dt>
            <dd>{{ p.username }}</dd>
          </div>
          @if (p.employee_number) {
            <div>
              <dt>Matricule</dt>
              <dd class="pq-mono">{{ p.employee_number }}</dd>
            </div>
          }
          @if (p.site_name) {
            <div>
              <dt>Site</dt>
              <dd>{{ p.site_name }}</dd>
            </div>
          }
          @if (p.org_unit_name) {
            <div>
              <dt>Service</dt>
              <dd>{{ p.org_unit_name }}</dd>
            </div>
          }
        </dl>

        <button type="button" class="pq-btn pq-btn-ghost big" (click)="session.logout()">
          Se déconnecter
        </button>
      </section>
    } @else {
      <p class="pq-error-text center" role="alert">
        Paramètres indisponibles.
        <button type="button" class="pq-btn pq-btn-sm" (click)="profile.reload()">Réessayer</button>
      </p>
    }
  `,
  styles: `
    .settings {
      display: grid;
      gap: 12px;
    }
    .identity {
      display: grid;
      gap: 14px;
    }
    .who {
      display: grid;
      gap: 2px;
    }
    .group {
      margin: 10px 4px 0;
      font: 600 0.75rem var(--pq-font-body);
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--pq-text-muted);
    }
    .form,
    .facts,
    section.pq-card {
      display: grid;
      gap: 12px;
    }
    h2 {
      margin: 0;
      font: 600 1.05rem var(--pq-font-display);
    }
    .facts {
      margin: 0;
    }
    .facts div {
      display: flex;
      justify-content: space-between;
      gap: 12px;
    }
    .facts dt {
      color: var(--pq-text-muted);
    }
    .facts dd {
      margin: 0;
      text-align: right;
      overflow-wrap: anywhere;
    }
    .muted {
      margin: 0;
      color: var(--pq-text-muted);
    }
    .small {
      font-size: 0.75rem;
    }
    .center {
      text-align: center;
    }
    .big {
      min-height: 50px;
      width: 100%;
    }
    .ok {
      margin: 0;
      color: var(--pq-success);
    }
    .segmented {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 4px;
      padding: 4px;
      border-radius: 999px;
      background: var(--pq-bg);
      border: 1px solid var(--pq-border);
    }
    .segmented button {
      min-height: 44px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: var(--pq-text-muted);
      font: 600 0.95rem var(--pq-font-body);
      cursor: pointer;
      transition:
        background-color 0.2s,
        color 0.2s;
    }
    .segmented button.on {
      background: var(--pq-accent-fill);
      color: var(--pq-accent-contrast);
    }
  `,
})
export class AgentSettings {
  private readonly api = inject(Api);
  protected readonly session = inject(Session);
  protected readonly center = inject(NotificationCenter);
  protected readonly theme = inject(ThemeService);
  protected readonly themes: readonly { mode: ThemeMode; label: string; icon: string }[] = [
    { mode: 'dark', label: 'Sombre', icon: '☾' },
    { mode: 'light', label: 'Clair', icon: '☀' },
  ];
  /** The name changed: the greeting above follows. */
  readonly changed = output();

  protected draft: Draft = { first_names: '', last_name: '', phone: '', email: '' };
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly saved = signal(false);
  protected readonly profile = resource({
    loader: async () => {
      const p = await this.api.invoke(authProfile);
      this.fill(p);
      return p;
    },
  });

  protected async save(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    this.saved.set(false);
    try {
      const p = await this.api.invoke(authProfileUpdate, { body: { ...this.draft } });
      this.profile.set(p);
      this.fill(p);
      this.saved.set(true);
      this.session.user.update((u) =>
        u ? { ...u, display_name: `${p.first_names} ${p.last_name}`.trim() } : u,
      );
      this.changed.emit(undefined);
    } catch (err) {
      this.error.set(problemMessage(err, 'Enregistrement impossible.'));
    } finally {
      this.busy.set(false);
    }
  }

  protected async enablePush(): Promise<void> {
    if (!(await this.center.enablePush()) && this.center.push() !== 'denied') {
      this.error.set("Impossible d'activer les notifications sur ce téléphone.");
    }
  }

  private fill(p: Profile): void {
    this.draft = {
      first_names: p.first_names ?? '',
      last_name: p.last_name ?? '',
      phone: p.phone ?? '',
      email: p.email ?? '',
    };
  }
}
