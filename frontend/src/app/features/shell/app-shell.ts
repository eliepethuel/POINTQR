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
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationStart,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter } from 'rxjs';
import {
  LucideChevronDown,
  LucideDynamicIcon,
  LucideLogOut,
  LucideMenu,
  LucidePanelLeft,
  LucideSearch,
  LucideTerminal,
  LucideX,
} from '@lucide/angular';

import { Session, homeFor } from '../../core/auth/session';
import { NotificationCenter, sectionOf } from '../../core/notifications/notification-center';
import { ThemeService } from '../../core/theme/theme';
import { Avatar } from '../../shared/profile/avatar';
import { NotificationBell } from '../../shared/ui/notification-bell';
import { Toaster } from '../../shared/ui/toast';
import { CommandPalette } from './command-palette';
import { NAV, type NavItem, PLATFORM_NAV, QUICK_PATHS, SECTION_LABELS } from './nav';
import { PlatformNotices } from './platform-notices';
import { QuickActions } from './quick-actions';
import { AccountMenu } from './account-menu';
import { MfaBanner } from './mfa-banner';
import { SubscriptionBanner } from './subscription-banner';

const COLLAPSE_KEY = 'pq.sidebar';
const FOLDED_KEY = 'pq.sidebar.folded';
const ROLE_NAMES: Record<string, string> = {
  owner: 'Administrateur principal',
  admin: 'Administrateur secondaire',
  agent: 'Agent',
  superadmin: 'Super-administrateur',
  support: 'Support',
  finance: 'Finance',
  tech: 'Technique',
  auditor: 'Audit',
};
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
    Avatar,
    QuickActions,
    LucideChevronDown,
    LucideDynamicIcon,
    LucideLogOut,
    LucideTerminal,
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
  /** Sections of the menu the user keeps closed. */
  protected readonly folded = signal<ReadonlySet<string>>(this.readFolded());
  /** A page is on its way (its code is being loaded). */
  protected readonly navigating = signal(false);
  private readonly url = signal(this.router.url);

  protected readonly name = computed(
    () => this.session.user()?.display_name || this.session.user()?.username || '',
  );
  protected readonly roleName = computed(() => {
    const key = this.session.isSuperadmin() ? this.session.platformRole() : this.session.roles()[0];
    return ROLE_NAMES[key ?? ''] ?? '';
  });

  /** Section, page, then the record or the step opened inside that page. */
  protected readonly crumbs = computed<{ label: string; path?: string }[]>(() => {
    const url = this.url().split(/[?#]/, 1).join('');
    const inside = (i: NavItem) => url === i.path || (!i.exact && url.startsWith(`${i.path}/`));
    const section = this.sections().find((s) => s.items.some(inside));
    const item = section?.items.find(inside);
    if (!section || !item) return [{ label: this.pageTitle() }];
    const trail: { label: string; path?: string }[] = [
      { label: section.label },
      { label: item.label, path: item.path },
    ];
    if (url !== item.path) trail.push({ label: this.pageTitle() });
    return trail;
  });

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
    // The console of the PointQR team has its own light (styles/tokens.css).
    const root = document.documentElement;
    effect(() => {
      if (this.session.isSuperadmin()) root.dataset['space'] = 'console';
      else delete root.dataset['space'];
    });
    inject(DestroyRef).onDestroy(() => delete root.dataset['space']);
    this.router.events.pipe(takeUntilDestroyed()).subscribe((e) => {
      if (e instanceof NavigationStart) this.navigating.set(true);
      else if (
        e instanceof NavigationEnd ||
        e instanceof NavigationCancel ||
        e instanceof NavigationError
      ) {
        this.navigating.set(false);
        this.url.set(this.router.url);
      }
    });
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

  protected toggleSection(label: string): void {
    const next = new Set(this.folded());
    if (!next.delete(label)) next.add(label);
    this.folded.set(next);
    try {
      localStorage.setItem(FOLDED_KEY, JSON.stringify([...next]));
    } catch {
      /* not persisted */
    }
  }

  /** « Fiche agent · PointQR » → « Fiche agent ». */
  private pageTitle(): string {
    let route = this.router.routerState.snapshot.root;
    while (route.firstChild) route = route.firstChild;
    return (route.title ?? '').split(' · ', 1).join('');
  }

  private readFolded(): ReadonlySet<string> {
    try {
      return new Set(JSON.parse(localStorage.getItem(FOLDED_KEY) ?? '[]') as string[]);
    } catch {
      return new Set();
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
