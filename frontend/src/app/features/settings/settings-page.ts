import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { Api } from '../../api/api';
import { authProfileUpdate } from '../../api/fn/auth/auth-profile-update';
import { authSelfCheckinEnable } from '../../api/fn/auth/auth-self-checkin-enable';
import { companySettingsGet } from '../../api/fn/settings/company-settings-get';
import { companySettingsUpdate } from '../../api/fn/settings/company-settings-update';
import type { CompanySettings } from '../../api/models/company-settings';
import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';
import { ThemeService } from '../../core/theme/theme';
import { MotionService, type MotionPreference } from '../../shared/motion';
import { AvatarEditor } from '../../shared/profile/avatar-editor';
import { PasswordForm } from '../../shared/profile/password-form';
import { PageHeader } from '../../shared/ui/page-header';
import { ToastService } from '../../shared/ui/toast';

/**
 * Settings in clear sections: my account (photo, name, e-mail), my own check-in, security
 * (password, two-factor), appearance, then the company (administrators).
 */
@Component({
  selector: 'pq-settings-page',
  imports: [FormsModule, PageHeader, AvatarEditor, PasswordForm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings-page.html',
  styleUrl: './settings-page.css',
})
export class SettingsPage {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  protected readonly session = inject(Session);
  protected readonly theme = inject(ThemeService);
  protected readonly motion = inject(MotionService);
  protected readonly isAdmin = computed(() => this.session.hasRole('owner', 'admin'));

  protected readonly settings = resource({ loader: () => this.api.invoke(companySettingsGet) });
  protected readonly form = signal<Partial<CompanySettings>>({});
  protected readonly saving = signal(false);
  protected readonly savingProfile = signal(false);
  protected readonly enabling = signal(false);
  protected readonly active = signal('compte');
  protected displayName = this.session.user()?.display_name ?? '';
  protected email = this.session.user()?.email ?? '';
  protected readonly sections = computed(() =>
    [
      { id: 'compte', label: 'Mon compte', show: true },
      { id: 'pointage', label: 'Mon pointage', show: this.isAdmin() },
      { id: 'securite', label: 'Sécurité', show: true },
      { id: 'apparence', label: 'Apparence', show: true },
      { id: 'entreprise', label: 'Entreprise', show: this.isAdmin() },
    ].filter((s) => s.show),
  );

  constructor() {
    effect(() => {
      const value = this.settings.value();
      if (value) this.form.set({ ...value });
    });
    // Live preview of the brand colours while the administrator edits them.
    effect(() => this.theme.applyBranding(this.form().primary_color, this.form().highlight_color));
  }

  protected go(event: Event, id: string): void {
    event.preventDefault();
    this.active.set(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected async saveProfile(): Promise<void> {
    this.savingProfile.set(true);
    try {
      const p = await this.api.invoke(authProfileUpdate, {
        body: { display_name: this.displayName.trim(), email: this.email.trim() },
      });
      this.session.user.update((u) =>
        u ? { ...u, display_name: p.display_name ?? u.display_name, email: p.email ?? u.email } : u,
      );
      this.toast.success('Vos informations sont enregistrées.');
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.savingProfile.set(false);
    }
  }

  /** The administrator gets their own agent record, badge and check-in space. */
  protected async enableCheckin(): Promise<void> {
    this.enabling.set(true);
    try {
      const res = await this.api.invoke(authSelfCheckinEnable);
      this.session.user.update((u) =>
        u
          ? {
              ...u,
              agent_id: res.agent_id,
              roles: u.roles.includes('agent') ? u.roles : [...u.roles, 'agent'],
            }
          : u,
      );
      this.toast.success(`Pointage activé : matricule ${res.employee_number}.`);
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.enabling.set(false);
    }
  }

  protected patch(patch: Partial<CompanySettings>): void {
    this.form.update((f) => ({ ...f, ...patch }));
  }

  protected setMotion(value: MotionPreference): void {
    this.motion.setPreference(value);
  }

  protected async save(): Promise<void> {
    const f = this.form();
    this.saving.set(true);
    try {
      const saved = await this.api.invoke(companySettingsUpdate, {
        body: {
          legal_name: f.legal_name,
          timezone: f.timezone,
          primary_color: f.primary_color,
          highlight_color: f.highlight_color,
          default_radius_m: f.default_radius_m,
          wifi_check_enabled: f.wifi_check_enabled,
          break_checkins_enabled: f.break_checkins_enabled,
          scan_reminders_enabled: f.scan_reminders_enabled,
          retention_checkins_years: f.retention_checkins_years,
          retention_gps_months: f.retention_gps_months,
        },
      });
      this.settings.set(saved);
      const user = this.session.user();
      if (user?.company) {
        this.session.user.set({
          ...user,
          company: {
            ...user.company,
            primary_color: saved.primary_color ?? user.company.primary_color,
            highlight_color: saved.highlight_color ?? user.company.highlight_color,
          },
        });
      }
      this.toast.success('Paramètres enregistrés.');
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.saving.set(false);
    }
  }
}
