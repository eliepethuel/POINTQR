import { DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  LucideCircleHelp,
  LucideDynamicIcon,
  LucideHistory,
  LucideLogIn,
  LucideLogOut,
  type LucideIconInput,
  LucideQrCode,
  LucideScanLine,
  LucideSettings,
  LucideX,
} from '@lucide/angular';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';

import { Api } from '../api/api';
import { mobileActivate } from '../api/fn/mobile/mobile-activate';
import { mobileCheckin } from '../api/fn/mobile/mobile-checkin';
import { mobilePersonalKey } from '../api/fn/mobile/mobile-personal-key';
import { mobileStatus } from '../api/fn/mobile/mobile-status';
import type { CheckInOutcome } from '../api/models/check-in-outcome';
import { Session } from '../core/auth/session';
import { importHmacKey, personalToken, windowOf, WINDOW_SECONDS } from '../core/crypto/qr-token';
import { deviceId, deviceLabel } from '../core/device/device-id';
import { problemCode, problemMessage } from '../core/http/problem';
import { InstallBanner } from '../core/pwa/install-banner';
import { AppUpdates } from '../core/update/app-updates';
import { QrCanvas } from '../kiosk/qr-canvas';
import { ParticleBurst } from '../shared/motion/particle-burst';
import { QrScanner } from '../shared/scan/qr-scanner';
import { unitLabel } from '../shared/org-unit';
import { GuidesList } from '../shared/guides/guides-list';
import { NotificationBell } from '../shared/ui/notification-bell';
import { Skeleton } from '../shared/ui/skeleton';
import { Toaster } from '../shared/ui/toast';
import { DashboardSocket } from '../core/realtime/dashboard-socket';
import { AgentHistory } from './agent-history';
import { AgentSettings } from './agent-settings';
import { Solid } from '../shared/solid';

type Tab = 'scan' | 'qr' | 'history' | 'help' | 'settings';

const TABS: readonly { id: Tab; label: string; icon: LucideIconInput; query: string }[] = [
  { id: 'scan', label: 'Pointer', icon: LucideScanLine, query: 'pointer' },
  { id: 'qr', label: 'Mon QR', icon: LucideQrCode, query: 'qr' },
  { id: 'history', label: 'Historique', icon: LucideHistory, query: 'historique' },
  { id: 'help', label: 'Aide', icon: LucideCircleHelp, query: 'aide' },
  { id: 'settings', label: 'Paramètres', icon: LucideSettings, query: 'parametres' },
];

/**
 * Agent PWA (`/agent`): check in in two gestures (ENF-22) — open, scan. The position is read only
 * at that moment (ENF-03); the time shown is the server's (RG-01).
 */
@Component({
  selector: 'pq-agent-page',
  imports: [
    Solid,
    DatePipe,
    InstallBanner,
    QrScanner,
    QrCanvas,
    ParticleBurst,
    AgentHistory,
    AgentSettings,
    GuidesList,
    NotificationBell,
    Skeleton,
    Toaster,
    LucideDynamicIcon,
    LucideLogIn,
    LucideLogOut,
    LucideX,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './agent-page.html',
  styleUrl: './agent-page.css',
})
export class AgentPage {
  private readonly api = inject(Api);
  protected readonly session = inject(Session);
  /** An administrator checking in too: a way back to the administration. */
  protected readonly isStaff = computed(() => this.session.hasRole('owner', 'admin'));
  private readonly device = deviceId();

  protected readonly tabs = TABS;
  protected readonly tab = signal<Tab>('scan');
  /** Where the mark of the bottom bar slides to. */
  protected readonly tabIndex = computed(() => TABS.findIndex((t) => t.id === this.tab()));
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<CheckInOutcome | null>(null);
  protected readonly locating = signal(false);
  protected readonly status = resource({
    loader: () => this.api.invoke(mobileStatus, { device_id: this.device }),
  });
  protected readonly unitLabel = unitLabel;
  /** `value()` throws while the resource is in error: the screen still has to say so. */
  private readonly known = computed(() =>
    this.status.hasValue() ? this.status.value() : undefined,
  );
  protected readonly bound = computed(() => this.known()?.device_bound ?? false);
  protected readonly phoneState = computed(() => this.known()?.phone_state ?? 'unbound');
  protected readonly firstName = computed(() => this.known()?.agent_name.split(' ')[0] ?? '');

  protected readonly personalQr = signal<string | null>(null);
  private personalKey: CryptoKey | null = null;
  private qrTimer: ReturnType<typeof setInterval> | undefined;

  constructor() {
    // A new version waits while a check-in is being located or sent (core/update).
    const release = inject(AppUpdates).holdWhile(() => this.busy() || this.locating());
    // A check-in made elsewhere (kiosk badge, correction by HR) updates this screen at once.
    const off = inject(DashboardSocket).on(['checkin.mine'], () => this.status.reload());
    // A notification tapped on the lock screen opens the right tab (/agent?onglet=historique).
    const query = inject(ActivatedRoute).queryParamMap.subscribe((params) => {
      const wanted = TABS.find((t) => t.query === params.get('onglet'));
      if (wanted) void this.showTab(wanted.id);
    });
    inject(DestroyRef).onDestroy(() => {
      clearInterval(this.qrTimer);
      off();
      query.unsubscribe();
      release();
    });
  }

  protected async activate(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.invoke(mobileActivate, { body: { device_id: this.device, ...deviceLabel() } });
      this.status.reload();
    } catch (err) {
      // Another phone is linked: the change request now waits for HR, the screen says so.
      if (problemCode(err) === 'device_change_pending') this.status.reload();
      else this.error.set(problemMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async onScan(token: string): Promise<void> {
    if (this.busy() || this.result()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const position = await this.locate();
      const outcome = await this.api.invoke(mobileCheckin, {
        body: {
          token,
          device_id: this.device,
          latitude: position?.coords.latitude ?? null,
          longitude: position?.coords.longitude ?? null,
          accuracy_m: position ? Math.round(position.coords.accuracy) : null,
        },
      });
      this.result.set(outcome);
      navigator.vibrate?.(outcome.result === 'accepted' ? [40, 40, 90] : [200, 80, 200]);
      this.status.reload();
    } catch (err) {
      this.error.set(problemMessage(err, 'Pointage impossible.'));
      navigator.vibrate?.([200, 80, 200]);
    } finally {
      this.busy.set(false);
    }
  }

  protected dismiss(): void {
    this.result.set(null);
  }

  protected async showTab(tab: Tab): Promise<void> {
    this.tab.set(tab);
    clearInterval(this.qrTimer);
    if (tab !== 'qr') return;
    try {
      if (!this.personalKey) {
        const res = await this.api.invoke(mobilePersonalKey, { device_id: this.device });
        this.personalKey = await importHmacKey(res.key);
      }
      const refresh = async () => {
        // Read each time: the tab may be opened by a link before the status has arrived.
        const agentId = this.known()?.agent_id;
        if (this.personalKey && agentId) {
          this.personalQr.set(await personalToken(this.personalKey, agentId, windowOf(Date.now())));
        }
      };
      await refresh();
      this.qrTimer = setInterval(() => void refresh(), 1000);
    } catch (err) {
      this.error.set(problemMessage(err));
    }
  }

  protected readonly windowSeconds = WINDOW_SECONDS;

  /** Position read once, at check-in time only, never in the background (ENF-03). */
  private locate(): Promise<GeolocationPosition | null> {
    if (!navigator.geolocation) return Promise.resolve(null);
    this.locating.set(true);
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          this.locating.set(false);
          resolve(pos);
        },
        () => {
          this.locating.set(false);
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 },
      );
    });
  }
}
