import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { LucideCheck } from '@lucide/angular';

import { Api } from '../../api/api';
import { agentsCreate } from '../../api/fn/agents/agents-create';
import { kiosksPairingCode } from '../../api/fn/kiosks/kiosks-pairing-code';
import { orgUnitsCreate } from '../../api/fn/org-units/org-units-create';
import { schedulesCreate } from '../../api/fn/schedules/schedules-create';
import { schedulesList } from '../../api/fn/schedules/schedules-list';
import { companySettingsUpdate } from '../../api/fn/settings/company-settings-update';
import { sitesCreate } from '../../api/fn/sites/sites-create';
import { sitesList } from '../../api/fn/sites/sites-list';
import type { PairingCode } from '../../api/models/pairing-code';
import { problemMessage } from '../../core/http/problem';
import { PageHeader } from '../../shared/ui/page-header';
import { ToastService } from '../../shared/ui/toast';

const STEPS = ['Site', 'Horaire', 'Services', 'Agents', 'Borne'] as const;
const DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

interface AgentRow {
  employee_number: string;
  last_name: string;
  first_names: string;
  email: string;
}

/**
 * Setup assistant of a new company (EF-04): site and GPS zone, schedule, departments, agents,
 * kiosk. Every step saves at once with the usual endpoints; « Passer » and « Terminer » both
 * record that the assistant is done, so it is not shown again.
 */
@Component({
  selector: 'pq-setup-page',
  imports: [LucideCheck, FormsModule, PageHeader, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './setup-page.html',
  styleUrl: './setup-page.css',
})
export class SetupPage {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  protected readonly steps = STEPS;
  protected readonly days = DAYS;
  protected readonly step = signal(0);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  private readonly sites = resource({ loader: () => this.api.invoke(sitesList, { limit: 50 }) });
  private readonly schedules = resource({
    loader: () => this.api.invoke(schedulesList, { limit: 50 }),
  });
  protected readonly siteId = signal<string | null>(null);
  protected readonly scheduleId = signal<string | null>(null);
  protected readonly existingSite = computed(() => this.sites.value()?.results?.[0] ?? null);
  protected readonly existingSchedule = computed(
    () => this.schedules.value()?.results?.[0] ?? null,
  );

  // Step 1 — site
  protected site = { name: 'Siège', address: '', latitude: '', longitude: '', radius_m: 150 };
  protected readonly locating = signal(false);
  // Step 2 — schedule
  protected schedule = {
    name: 'Journée',
    start_time: '07:30',
    end_time: '16:30',
    late_tolerance_min: 10,
    weekdays: [0, 1, 2, 3, 4],
  };
  // Step 3 — departments
  protected units = '';
  // Step 4 — agents
  protected agents: AgentRow[] = [this.emptyAgent(), this.emptyAgent()];
  // Step 5 — kiosk
  protected readonly pairing = signal<PairingCode | null>(null);

  protected locate(): void {
    if (!navigator.geolocation) {
      this.error.set('Ce navigateur ne donne pas la position : saisissez-la à la main.');
      return;
    }
    this.locating.set(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.site.latitude = pos.coords.latitude.toFixed(6);
        this.site.longitude = pos.coords.longitude.toFixed(6);
        this.locating.set(false);
      },
      () => {
        this.error.set('Position indisponible : autorisez la localisation ou saisissez-la.');
        this.locating.set(false);
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  protected toggleDay(day: number, on: boolean): void {
    const set = new Set(this.schedule.weekdays);
    if (on) set.add(day);
    else set.delete(day);
    this.schedule.weekdays = [...set].sort();
  }

  protected useExistingSite(): void {
    this.siteId.set(this.existingSite()?.id ?? null);
    this.go(1);
  }

  protected useExistingSchedule(): void {
    this.scheduleId.set(this.existingSchedule()?.id ?? null);
    this.go(2);
  }

  protected async saveSite(): Promise<void> {
    await this.run(async () => {
      const created = await this.api.invoke(sitesCreate, { body: { ...this.site } });
      this.siteId.set(created.id);
      this.go(1);
    });
  }

  protected async saveSchedule(): Promise<void> {
    await this.run(async () => {
      const created = await this.api.invoke(schedulesCreate, { body: { ...this.schedule } });
      this.scheduleId.set(created.id);
      this.go(2);
    });
  }

  protected async saveUnits(): Promise<void> {
    const names = this.units
      .split('\n')
      .map((n) => n.trim())
      .filter(Boolean);
    await this.run(async () => {
      for (const name of names) {
        await this.api.invoke(orgUnitsCreate, { body: { name, kind: 'service' } });
      }
      this.go(3);
    });
  }

  protected addAgent(): void {
    this.agents = [...this.agents, this.emptyAgent()];
  }

  protected async saveAgents(): Promise<void> {
    const rows = this.agents.filter((a) => a.employee_number && a.last_name && a.first_names);
    await this.run(async () => {
      for (const row of rows) {
        await this.api.invoke(agentsCreate, {
          body: {
            ...row,
            email: row.email || undefined,
            site: this.siteId(),
            schedule: this.scheduleId(),
          },
        });
      }
      if (rows.length) this.toast.success(`${rows.length} agent(s) ajouté(s).`);
      this.agents = [this.emptyAgent()];
      this.go(4);
    });
  }

  protected async pairKiosk(): Promise<void> {
    const site = this.siteId() ?? this.existingSite()?.id;
    if (!site) {
      this.error.set("Créez d'abord un site (étape 1).");
      return;
    }
    await this.run(async () => {
      this.pairing.set(
        await this.api.invoke(kiosksPairingCode, { body: { site, name: 'Borne principale' } }),
      );
    });
  }

  protected printableSite(): string | null {
    return this.siteId() ?? this.existingSite()?.id ?? null;
  }

  protected async finish(): Promise<void> {
    await this.run(async () => {
      await this.api.invoke(companySettingsUpdate, { body: { setup_completed: true } });
      this.toast.success('Votre espace est prêt.');
      await this.router.navigateByUrl('/app/tableau-de-bord');
    });
  }

  protected go(step: number): void {
    this.error.set(null);
    this.step.set(step);
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
    } catch (err) {
      this.error.set(problemMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  private emptyAgent(): AgentRow {
    return { employee_number: '', last_name: '', first_names: '', email: '' };
  }
}
