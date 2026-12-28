import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, inject, signal } from '@angular/core';
import { LucideBell } from '@lucide/angular';

import type { Notification } from '../../api/models/notification';
import { NotificationCenter } from '../../core/notifications/notification-center';

/**
 * The bell of every signed-in screen (administration and agent app): unread count, the latest
 * notifications, and the switch that turns on notifications on this device (app closed too).
 */
@Component({
  selector: 'pq-notification-bell',
  imports: [DatePipe, LucideBell],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'close()',
    '(document:click)': 'outside($event)',
  },
  template: `
    <button
      type="button"
      class="pq-btn pq-btn-ghost pq-btn-icon bell"
      [class.has-unread]="center.unread() > 0"
      (click)="toggle()"
      [attr.aria-expanded]="open()"
      aria-haspopup="dialog"
      [attr.aria-label]="
        center.unread() ? center.unread() + ' notifications non lues' : 'Notifications'
      "
    >
      <svg lucideBell [size]="20"></svg>
      @if (center.unread() > 0) {
        <span class="count" aria-hidden="true">{{
          center.unread() > 99 ? '99+' : center.unread()
        }}</span>
      }
    </button>

    @if (open()) {
      <div class="panel" animate.leave="pq-leave" role="dialog" aria-label="Notifications">
        <header>
          <strong>Notifications</strong>
          @if (center.unread() > 0) {
            <button type="button" class="link" (click)="center.markAllRead()">
              Tout marquer comme lu
            </button>
          }
        </header>

        @switch (center.push()) {
          @case ('off') {
            <button type="button" class="push" (click)="enable()" [disabled]="busy()">
              <strong>Activer les notifications sur cet appareil</strong>
              <span>Recevez-les même quand l'application est fermée.</span>
            </button>
          }
          @case ('on') {
            <p class="push on">
              <span>Notifications activées sur cet appareil.</span>
              <button type="button" class="link" (click)="center.disablePush()">Désactiver</button>
            </p>
          }
          @case ('denied') {
            <p class="push">
              <span
                >Les notifications sont bloquées par le navigateur : autorisez-les dans les réglages
                du site (icône à gauche de l'adresse).</span
              >
            </p>
          }
          @case ('unsupported') {
            <p class="push">
              <span
                >Sur iPhone, ajoutez d'abord PointQR à l'écran d'accueil pour recevoir les
                notifications.</span
              >
            </p>
          }
        }

        <ul>
          @for (n of center.items(); track n.id) {
            <li>
              <button type="button" [class.unread]="!n.read_at" (click)="go(n)">
                <span class="title">{{ n.title }}</span>
                @if (n.body) {
                  <span class="body">{{ n.body }}</span>
                }
                <span class="when">{{ n.created_at | date: 'd MMM, HH:mm' }}</span>
              </button>
            </li>
          } @empty {
            <li class="empty">
              {{ center.loading() ? 'Chargement…' : 'Aucune notification pour le moment.' }}
            </li>
          }
        </ul>
      </div>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: inline-flex;
    }
    .bell {
      position: relative;
      display: grid;
      place-items: center;
      padding: 0;
    }
    .bell.has-unread svg {
      transform-origin: top center;
      animation: ring 700ms ease-out 1;
    }
    .count {
      position: absolute;
      top: 2px;
      right: 0;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      border-radius: 999px;
      background: var(--pq-danger);
      color: #0e0f1a;
      font: 700 0.6875rem/18px var(--pq-font-body);
      text-align: center;
    }
    .panel {
      position: absolute;
      top: calc(100% + 8px);
      right: 0;
      z-index: 60;
      width: min(380px, calc(100vw - 24px));
      max-height: min(70vh, 560px);
      overflow: auto;
      display: grid;
      align-content: start;
      gap: 8px;
      padding: 12px;
      border: 1px solid var(--pq-border-strong);
      border-radius: var(--pq-radius-lg);
      background: var(--pq-raised);
      box-shadow: var(--pq-shadow);
      transform-origin: top right;
      animation: pq-menu-in var(--pq-dur-base) var(--pq-ease-out-expo) both;
    }
    .panel.pq-leave {
      animation: pq-leave 130ms ease-in forwards;
    }
    /* Phones: the whole width under the top bar, never off screen. */
    @media (max-width: 600px) {
      .panel {
        position: fixed;
        top: calc(62px + env(safe-area-inset-top));
        left: 12px;
        right: 12px;
        width: auto;
      }
    }
    header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }
    .link {
      border: 0;
      background: none;
      color: var(--pq-accent-text);
      min-height: 36px;
      font: 600 0.8125rem var(--pq-font-body);
      cursor: pointer;
    }
    .push {
      display: grid;
      gap: 2px;
      margin: 0;
      padding: 10px 12px;
      border: 1px dashed var(--pq-border);
      border-radius: 12px;
      background: var(--pq-surface-2);
      color: var(--pq-text-muted);
      font: 400 0.8125rem var(--pq-font-body);
      text-align: left;
    }
    button.push {
      cursor: pointer;
      border-style: solid;
      border-color: var(--pq-accent);
    }
    button.push strong {
      color: var(--pq-text);
    }
    .push.on {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-style: solid;
      color: var(--pq-success);
    }
    ul {
      display: grid;
      gap: 4px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li button {
      display: grid;
      gap: 2px;
      width: 100%;
      padding: 10px 12px;
      border: 0;
      border-radius: 12px;
      background: transparent;
      color: var(--pq-text);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    li button:hover {
      background: var(--pq-surface-2);
    }
    li button.unread {
      background: color-mix(in srgb, var(--pq-accent) 12%, transparent);
    }
    li button.unread .title::before {
      content: '';
      display: inline-block;
      width: 8px;
      height: 8px;
      margin-right: 6px;
      border-radius: 50%;
      background: var(--pq-accent-fill);
      vertical-align: middle;
    }
    .title {
      font-weight: 600;
      font-size: 0.875rem;
    }
    .body {
      color: var(--pq-text-muted);
      font-size: 0.8125rem;
    }
    .when {
      color: var(--pq-text-muted);
      font-size: 0.75rem;
    }
    .empty {
      padding: 16px 8px;
      color: var(--pq-text-muted);
      text-align: center;
      font-size: 0.875rem;
    }
    @keyframes ring {
      0%,
      100% {
        transform: rotate(0);
      }
      20% {
        transform: rotate(14deg);
      }
      40% {
        transform: rotate(-12deg);
      }
      60% {
        transform: rotate(8deg);
      }
      80% {
        transform: rotate(-4deg);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .bell.has-unread svg {
        animation: none;
      }
    }
  `,
})
export class NotificationBell {
  protected readonly center = inject(NotificationCenter);
  private readonly host = inject(ElementRef<HTMLElement>);
  protected readonly open = signal(false);
  protected readonly busy = signal(false);

  protected toggle(): void {
    this.open.update((o) => !o);
    if (this.open()) void this.center.load();
  }

  protected close(): void {
    this.open.set(false);
  }

  protected outside(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.close();
  }

  protected async go(n: Notification): Promise<void> {
    this.close();
    await this.center.open(n);
  }

  protected async enable(): Promise<void> {
    this.busy.set(true);
    await this.center.enablePush();
    this.busy.set(false);
  }
}
