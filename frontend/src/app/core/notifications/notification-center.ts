import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { SwPush } from '@angular/service-worker';
import { firstValueFrom } from 'rxjs';

import { Api } from '../../api/api';
import { notificationsList } from '../../api/fn/notifications/notifications-list';
import { notificationsMarkRead } from '../../api/fn/notifications/notifications-mark-read';
import { notificationsPushKey } from '../../api/fn/notifications/notifications-push-key';
import { notificationsPushSubscribe } from '../../api/fn/notifications/notifications-push-subscribe';
import { notificationsPushUnsubscribe } from '../../api/fn/notifications/notifications-push-unsubscribe';
import { notificationsUnread } from '../../api/fn/notifications/notifications-unread';
import type { Notification } from '../../api/models/notification';
import { ToastService } from '../../shared/ui/toast';
import { Session } from '../auth/session';
import { DashboardSocket, type LiveEvent } from '../realtime/dashboard-socket';

export type PushState = 'unsupported' | 'unavailable' | 'denied' | 'off' | 'on';

/**
 * Notifications of the signed-in person, everywhere in the app: the unread count and list (bell),
 * live arrival through the socket (toast + list), and Web Push on this device so they also come
 * when the app is closed (phone lock screen, computer).
 */
@Injectable({ providedIn: 'root' })
export class NotificationCenter {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly socket = inject(DashboardSocket);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly swPush = inject(SwPush);

  readonly unread = signal(0);
  readonly items = signal<readonly Notification[]>([]);
  readonly loading = signal(false);
  readonly push = signal<PushState>('unsupported');
  private publicKey = '';
  private stop: (() => void) | null = null;

  constructor() {
    effect(() => {
      const signedIn = !!this.session.user() && !this.session.isSuperadmin();
      untracked(() => (signedIn ? this.start() : this.end()));
    });
    this.session.onBeforeLogout(() => this.forgetDevice());
  }

  /** The list, freshly loaded (the bell opens). */
  async load(): Promise<void> {
    this.loading.set(true);
    try {
      const page = await this.api.invoke(notificationsList, { limit: 30 });
      this.items.set(page.results);
    } catch {
      /* the bell shows what it already has */
    } finally {
      this.loading.set(false);
    }
  }

  async markAllRead(): Promise<void> {
    if (!this.unread()) return;
    const now = new Date().toISOString();
    this.items.update((list) => list.map((n) => (n.read_at ? n : { ...n, read_at: now })));
    this.unread.set(0);
    await this.api.invoke(notificationsMarkRead, { body: {} }).catch(() => undefined);
  }

  async open(n: Notification): Promise<void> {
    if (!n.read_at) {
      const now = new Date().toISOString();
      this.items.update((list) => list.map((x) => (x.id === n.id ? { ...x, read_at: now } : x)));
      this.unread.update((c) => Math.max(0, c - 1));
      void this.api.invoke(notificationsMarkRead, { body: { ids: [n.id] } }).catch(() => null);
    }
    if (n.link) await this.router.navigateByUrl(n.link);
  }

  /** The switch « Recevoir les notifications sur cet appareil ». */
  async enablePush(): Promise<boolean> {
    if (!this.swPush.isEnabled || !this.publicKey) return false;
    try {
      const sub = await this.swPush.requestSubscription({ serverPublicKey: this.publicKey });
      await this.register(sub);
      this.push.set('on');
      return true;
    } catch {
      this.push.set(globalThis.Notification?.permission === 'denied' ? 'denied' : 'off');
      return false;
    }
  }

  async disablePush(): Promise<void> {
    await this.forgetDevice();
    await this.swPush.unsubscribe().catch(() => undefined);
    this.push.set('off');
  }

  private start(): void {
    if (this.stop) return;
    void this.refreshUnread();
    this.stop = this.socket.on(['notification.created'], (e) => this.arrived(e));
    void this.initPush();
  }

  private end(): void {
    this.stop?.();
    this.stop = null;
    this.unread.set(0);
    this.items.set([]);
  }

  private async refreshUnread(): Promise<void> {
    try {
      this.unread.set((await this.api.invoke(notificationsUnread)).unread);
    } catch {
      /* next event */
    }
  }

  private arrived(event: LiveEvent): void {
    const n = event.payload as unknown as Notification;
    const item: Notification = { ...n, read_at: null };
    this.items.update((list) => [item, ...list.filter((x) => x.id !== item.id)].slice(0, 50));
    this.unread.update((c) => c + 1);
    this.toast.show(item.body ? `${item.title} — ${item.body}` : item.title, 'info', 6000);
    navigator.vibrate?.(60);
  }

  private async initPush(): Promise<void> {
    if (!this.swPush.isEnabled || !('Notification' in globalThis)) {
      this.push.set('unsupported');
      return;
    }
    try {
      this.publicKey = (await this.api.invoke(notificationsPushKey)).public_key;
    } catch {
      this.publicKey = '';
    }
    if (!this.publicKey) {
      this.push.set('unavailable');
      return;
    }
    if (Notification.permission === 'denied') {
      this.push.set('denied');
      return;
    }
    // Already allowed on this device: make sure the server knows it belongs to this person.
    const current = await firstValueFrom(this.swPush.subscription);
    if (current && Notification.permission === 'granted') {
      await this.register(current).catch(() => undefined);
      this.push.set('on');
    } else {
      this.push.set('off');
    }
  }

  private async register(sub: PushSubscription): Promise<void> {
    const json = sub.toJSON();
    await this.api.invoke(notificationsPushSubscribe, {
      body: {
        endpoint: sub.endpoint,
        p256dh: json.keys?.['p256dh'] ?? '',
        auth: json.keys?.['auth'] ?? '',
      },
    });
  }

  /** Signing out: this device stops receiving the person's notifications. */
  private async forgetDevice(): Promise<void> {
    if (!this.swPush.isEnabled) return;
    const sub = await firstValueFrom(this.swPush.subscription);
    if (sub) {
      await this.api
        .invoke(notificationsPushUnsubscribe, { body: { endpoint: sub.endpoint } })
        .catch(() => undefined);
    }
  }
}
