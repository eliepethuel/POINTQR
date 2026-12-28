import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  LucideChevronDown,
  LucideCircleUser,
  LucideLogOut,
  LucideMoon,
  LucideSun,
} from '@lucide/angular';

import { Session } from '../../core/auth/session';
import { ThemeService } from '../../core/theme/theme';
import { Avatar } from '../../shared/profile/avatar';

/** Top bar, right end: one's account, the theme and the way out, behind the profile picture. */
@Component({
  selector: 'pq-account-menu',
  imports: [
    Avatar,
    RouterLink,
    LucideChevronDown,
    LucideCircleUser,
    LucideLogOut,
    LucideMoon,
    LucideSun,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'open.set(false)', '(document:click)': 'outside($event)' },
  template: `
    <button
      type="button"
      class="trigger"
      (click)="open.set(!open())"
      [attr.aria-expanded]="open()"
      [attr.aria-label]="'Mon compte : ' + name()"
    >
      <pq-avatar [url]="session.user()?.avatar_url" [name]="name()" [size]="32" />
      <span class="name">{{ name() }}</span>
      <svg class="chevron" lucideChevronDown [size]="16"></svg>
    </button>
    @if (open()) {
      <div class="pq-menu panel" animate.leave="pq-leave">
        <p class="who">
          <strong>{{ name() }}</strong>
          @if (session.company(); as company) {
            <span>{{ company.legal_name }}</span>
          }
        </p>
        <a class="pq-menu-item" [routerLink]="profile()" (click)="open.set(false)">
          <svg lucideCircleUser [size]="18"></svg> Mon compte
        </a>
        <button type="button" class="pq-menu-item" (click)="theme.toggle(origin($event))">
          @if (theme.mode() === 'dark') {
            <svg lucideSun [size]="18"></svg> Passer au thème clair
          } @else {
            <svg lucideMoon [size]="18"></svg> Passer au thème sombre
          }
        </button>
        <hr />
        <button type="button" class="pq-menu-item" (click)="session.logout()">
          <svg lucideLogOut [size]="18"></svg> Se déconnecter
        </button>
      </div>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: inline-flex;
    }
    .trigger {
      display: flex;
      align-items: center;
      gap: 9px;
      min-height: 44px;
      padding: 0 8px 0 6px;
      border: 0;
      border-radius: var(--pq-radius-sm);
      background: none;
      color: inherit;
      font: 500 0.875rem var(--pq-font-body);
      cursor: pointer;
    }
    .trigger:hover,
    .trigger[aria-expanded='true'] {
      background: var(--pq-hover);
    }
    .name {
      max-width: 180px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .chevron {
      color: var(--pq-text-muted);
      transition: transform var(--pq-dur-fast) var(--pq-ease-out-expo);
    }
    .trigger[aria-expanded='true'] .chevron {
      transform: rotate(180deg);
    }
    .panel {
      position: absolute;
      top: calc(100% + 6px);
      right: 0;
      min-width: 248px;
    }
    .who {
      display: grid;
      gap: 2px;
      margin: 0;
      padding: 8px 10px 10px;
      font-size: 0.875rem;
      overflow-wrap: anywhere;
    }
    .who span {
      color: var(--pq-text-muted);
      font-size: 0.8125rem;
    }
    hr {
      width: 100%;
      margin: 4px 0;
      border: 0;
      border-top: 1px solid var(--pq-border);
    }
    @media (max-width: 1100px) {
      .name,
      .chevron {
        display: none;
      }
    }
  `,
})
export class AccountMenu {
  protected readonly session = inject(Session);
  protected readonly theme = inject(ThemeService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly open = signal(false);
  protected readonly name = computed(
    () => this.session.user()?.display_name || this.session.user()?.username || '',
  );
  /** The PointQR team has its own profile page; a company account opens the settings. */
  protected readonly profile = computed(() =>
    this.session.isSuperadmin() ? '/plateforme/profil' : '/app/parametres',
  );

  /** The new theme spreads from the click (from the button itself with the keyboard). */
  protected origin(event: MouseEvent): { x: number; y: number } {
    if (event.clientX || event.clientY) return { x: event.clientX, y: event.clientY };
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  protected outside(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) {
      this.open.set(false);
    }
  }
}
