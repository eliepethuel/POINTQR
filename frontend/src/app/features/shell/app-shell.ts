import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import {
  LucideDynamicIcon,
  LucideMenu,
  LucidePanelLeft,
  LucideSearch,
  LucideX,
} from '@lucide/angular';

import { Session, homeFor } from '../../core/auth/session';
import { NotificationCenter, sectionOf } from '../../core/notifications/notification-center';
import { ThemeService } from '../../core/theme/theme';
import { NotificationBell } from '../../shared/ui/notification-bell';
import { Toaster } from '../../shared/ui/toast';
import { CommandPalette } from './command-palette';
import { NAV, type NavItem, PLATFORM_NAV, QUICK_PATHS, SECTION_LABELS } from './nav';
import { PlatformNotices } from './platform-notices';
import { AccountMenu } from './account-menu';
import { MfaBanner } from './mfa-banner';
import { SubscriptionBanner } from './subscription-banner';

const COLLAPSE_KEY = 'pq.sidebar';
/** Below this width the menu is a panel and the bottom bar appears (app-shell.css). */
const NARROW = '(max-width: 900px)';

@Component({
  selector: 'pq-app-shell',
  imports: [
    AccountMenu,
    PlatformNotices,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    LucideDynamicIcon,
    LucideMenu,
    LucideSearch,
    LucidePanelLeft,
    LucideX,
    Toaster,
    NotificationBell,
    CommandPalette,
    MfaBanner,
    SubscriptionBanner,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'mobileOpen.set(false)' },
  templateUrl: './app-shell.html',
  styleUrl: './app-shell.css',
})
export class AppShell {
  protected readonly session = inject(Session);
  private readonly theme = inject(ThemeService);
  private readonly notifications = inject(NotificationCenter);
  private readonly router = inject(Router);
  protected readonly collapsed = signal(this.readCollapsed());
  protected readonly mobileOpen = signal(false);
  /** The logo leads to the user's own home (dashboard, platform), never to the public site. */
  protected readonly home = computed(() => (this.session.user() ? homeFor(this.session) : '/'));

  protected readonly sections = computed(() => {
    const role = this.session.platformRole();
    const items: readonly NavItem[] = this.session.isSuperadmin()
      ? PLATFORM_NAV.filter((i) => !i.platformRoles || i.platformRoles.includes(role))
      : NAV.filter((i) => i.roles.length === 0 || this.session.hasRole(...i.roles));
    const order: NavItem['section'][] = [
      'pilotage',
      'commercial',
      'finance',
      'plateforme',
      'suivi',
      'organisation',
      'administration',
      'aide',
    ];
    return order
      .map((s) => ({ label: SECTION_LABELS[s], items: items.filter((i) => i.section === s) }))
      .filter((s) => s.items.length > 0);
  });

  protected readonly flatItems = computed(() => this.sections().flatMap((s) => s.items));

  /** Bottom bar: the first four daily pages this account may open. */
  protected readonly quick = computed(() =>
    QUICK_PATHS.map((path) => this.flatItems().find((i) => i.path === path))
      .filter((i): i is NavItem => i !== undefined)
      .slice(0, 4),
  );

  /** Something new behind « Menu », on a page the bottom bar does not show. */
  protected readonly hiddenBadge = computed(() => {
    const shown = new Set(this.quick().map((i) => i.path));
    return this.flatItems().some((i) => !shown.has(i.path) && this.badge(i.path) > 0);
  });

  protected readonly narrow = signal(false);

  constructor() {
    const media = window.matchMedia?.(NARROW);
    if (media) {
      const follow = () => {
        this.narrow.set(media.matches);
        if (!media.matches) this.mobileOpen.set(false);
      };
      follow();
      media.addEventListener('change', follow);
      inject(DestroyRef).onDestroy(() => media.removeEventListener('change', follow));
    }
    effect(() => {
      const company = this.session.company();
      this.theme.applyBranding(company?.primary_color, company?.highlight_color);
    });
    // Opening a menu entry's page marks its notifications as seen (the badge goes away).
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((e) => this.seen(e.urlAfterRedirects));
    effect(() => {
      // A notification arriving for the page on screen is seen at once.
      if (Object.keys(this.notifications.bySection()).length) {
        this.seen(this.router.url);
      }
    });
  }

  /** Unread notifications that point to this menu entry. */
  protected badge(path: string): number {
    return this.notifications.bySection()[path] ?? 0;
  }

  private seen(url: string): void {
    const section = sectionOf(url);
    if (section && this.notifications.bySection()[section]) {
      void this.notifications.markSectionRead(section);
    }
  }

  protected toggleCollapse(): void {
    this.collapsed.update((v) => !v);
    try {
      localStorage.setItem(COLLAPSE_KEY, this.collapsed() ? '1' : '0');
    } catch {
      /* not persisted */
    }
  }

  /** Keyboard users jump over the menu; no navigation, so no page transition. */
  protected skip(event: Event): void {
    event.preventDefault();
    document.getElementById('contenu')?.focus();
  }

  private readCollapsed(): boolean {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  }
}
