import { DestroyRef, Injectable, inject, signal } from '@angular/core';

import { Session } from '../auth/session';

export interface LiveEvent {
  readonly event:
    | 'hello'
    | 'checkin.accepted'
    | 'checkin.refused'
    | 'kiosk.status'
    | 'request.created'
    // Personal events (every signed-in person): their notifications and their own check-ins.
    | 'notification.created'
    | 'checkin.mine';
  readonly payload: Record<string, unknown>;
}

/**
 * One WebSocket to /ws/live/ per tab, shared by every page that listens. Everyone receives their
 * own events; administrators also receive the whole company's. The JWT travels in the
 * subprotocol list, never in the URL (logged by proxies). Reconnects with exponential backoff,
 * and at once when the page comes back to the foreground or the network returns (phones).
 */
@Injectable({ providedIn: 'root' })
export class DashboardSocket {
  private readonly session = inject(Session);
  private socket: WebSocket | null = null;
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private listeners = new Set<(e: LiveEvent) => void>();
  readonly connected = signal(false);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.close());
    const wake = () => {
      if (this.listeners.size > 0 && !this.socket && document.visibilityState === 'visible') {
        clearTimeout(this.timer);
        this.retry = 0;
        void this.session.refresh().then(() => this.open());
      }
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
  }

  /** Listen to one kind of event only; returns the function that stops listening. */
  on(events: readonly LiveEvent['event'][], listener: (e: LiveEvent) => void): () => void {
    return this.subscribe((e) => {
      if (events.includes(e.event)) listener(e);
    });
  }

  subscribe(listener: (e: LiveEvent) => void): () => void {
    this.listeners.add(listener);
    if (!this.socket) this.open();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.close();
    };
  }

  private open(): void {
    const token = this.session.token();
    if (!token || this.socket) return;
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    const socket = new WebSocket(`${scheme}://${location.host}/ws/live/`, [
      'pointqr.v1',
      `bearer.${token}`,
    ]);
    this.socket = socket;
    socket.onopen = () => {
      this.retry = 0;
      this.connected.set(true);
    };
    socket.onmessage = (message) => {
      try {
        const event = JSON.parse(String(message.data)) as LiveEvent;
        this.listeners.forEach((l) => l(event));
      } catch {
        /* ignore malformed frames */
      }
    };
    socket.onclose = () => {
      if (this.socket !== socket) return; // an older socket, already replaced
      this.connected.set(false);
      this.socket = null;
      if (this.listeners.size === 0) return;
      // The access token may have expired: refresh it before reconnecting.
      const delay = Math.min(30_000, 1000 * 2 ** this.retry++);
      this.timer = setTimeout(() => void this.session.refresh().then(() => this.open()), delay);
    };
  }

  private close(): void {
    clearTimeout(this.timer);
    this.socket?.close();
    this.socket = null;
    this.connected.set(false);
  }
}
