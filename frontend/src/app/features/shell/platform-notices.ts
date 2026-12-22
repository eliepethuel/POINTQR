import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';

import { Api } from '../../api/api';
import { announcementsBanners } from '../../api/fn/announcements/announcements-banners';
import { platformPublicStatus } from '../../api/fn/platform-status/platform-public-status';
import { Session } from '../../core/auth/session';

const DISMISSED = 'pq.banners.dismissed';

/**
 * Messages of the PointQR team at the top of a company's application: the controlled
 * maintenance in progress, and the announcements sent as a banner (each can be closed).
 */
@Component({
  selector: 'pq-platform-notices',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if ((status.hasValue() ? status.value() : undefined)?.maintenance_mode) {
      <p class="notice maintenance" role="status">
        <strong>Maintenance en cours.</strong>
        {{
          (status.hasValue() ? status.value() : undefined)?.maintenance_message ||
            'Les modifications sont momentanément suspendues ; les pointages continuent.'
        }}
      </p>
    }
    @for (b of visible(); track b.id) {
      <div class="notice" [class]="'notice ' + (b.level ?? 'info')" role="status">
        <div>
          <strong>{{ b.title }}</strong>
          <span>{{ b.body }}</span>
        </div>
        <button type="button" class="close" (click)="dismiss(b.id)" aria-label="Fermer l'annonce">
          ×
        </button>
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 0;
    }
    :host:empty {
      display: none;
    }
    .notice {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      margin: 0 0 12px;
      padding: 10px 14px;
      border-radius: var(--pq-radius);
      border: 1px solid color-mix(in srgb, var(--pq-accent) 40%, transparent);
      background: color-mix(in srgb, var(--pq-accent) 10%, transparent);
      font-size: 0.875rem;
    }
    .notice div {
      display: grid;
      gap: 2px;
      flex: 1;
    }
    .notice.maintenance,
    .notice.security {
      border-color: color-mix(in srgb, var(--pq-danger) 50%, transparent);
      background: color-mix(in srgb, var(--pq-danger) 10%, transparent);
    }
    .close {
      flex: none;
      width: 32px;
      height: 32px;
      margin: -4px -6px -4px 0;
      border: 0;
      background: transparent;
      color: inherit;
      font-size: 1.3rem;
      line-height: 1;
      cursor: pointer;
    }
  `,
})
export class PlatformNotices {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly dismissed = signal<string[]>(read());
  protected readonly status = resource({
    loader: () => this.api.invoke(platformPublicStatus).catch(() => null),
  });
  private readonly banners = resource({
    loader: () =>
      this.session.user()?.company
        ? this.api.invoke(announcementsBanners).catch(() => [])
        : Promise.resolve([]),
  });
  protected readonly visible = computed(() =>
    ((this.banners.hasValue() ? this.banners.value() : undefined) ?? []).filter(
      (b) => !this.dismissed().includes(b.id),
    ),
  );

  protected dismiss(id: string): void {
    const next = [...this.dismissed(), id].slice(-50);
    this.dismissed.set(next);
    try {
      localStorage.setItem(DISMISSED, JSON.stringify(next));
    } catch {
      /* not kept */
    }
  }
}

function read(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(DISMISSED) ?? '[]') as unknown;
    return Array.isArray(value) ? (value as string[]) : [];
  } catch {
    return [];
  }
}
