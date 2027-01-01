import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { Session, homeFor } from '../core/auth/session';
import { PAGES } from './pages';

/** Bar at the top of every public page: real links, the same on each of them. */
@Component({
  selector: 'pq-site-header',
  imports: [RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="nav">
      <a class="brand" routerLink="/" aria-label="PointQR, accueil">Point<span>QR</span></a>
      <nav aria-label="Pages du site" id="site-menu" [class.open]="menuOpen()">
        @for (page of pages; track page.path) {
          <a
            [routerLink]="'/' + page.path"
            routerLinkActive="on"
            ariaCurrentWhenActive="page"
            (click)="menuOpen.set(false)"
            >{{ page.label }}</a
          >
        }
        @if (!myHome()) {
          <a class="mobile-only" routerLink="/connexion">Connexion</a>
        }
      </nav>
      <div class="nav-actions">
        @if (myHome(); as home) {
          <a class="pq-btn pq-btn-highlight" [routerLink]="home">Mon espace</a>
        } @else {
          <a class="pq-btn pq-btn-ghost desktop-only" routerLink="/connexion">Connexion</a>
          <a class="pq-btn pq-btn-highlight" routerLink="/inscription">Créer un compte</a>
        }
        <button
          type="button"
          class="burger"
          [attr.aria-expanded]="menuOpen()"
          aria-controls="site-menu"
          aria-label="Menu"
          (click)="menuOpen.set(!menuOpen())"
        >
          <span></span><span></span>
        </button>
      </div>
    </header>
  `,
  styleUrl: './site-header.css',
})
export class SiteHeader {
  private readonly session = inject(Session);
  /** Already signed in: « Mon espace » instead of the sign-in and sign-up buttons. */
  protected readonly myHome = computed(() => (this.session.user() ? homeFor(this.session) : null));
  protected readonly menuOpen = signal(false);
  protected readonly pages = [
    PAGES.features,
    PAGES.qr,
    PAGES.companies,
    { ...PAGES.schools, label: 'Écoles' },
    PAGES.pricing,
    PAGES.blog,
  ];
}
