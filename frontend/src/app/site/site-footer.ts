import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Analytics } from '../core/analytics/analytics';
import { SOCIAL } from '../core/seo/seo';
import { PAGES } from './pages';

/** Foot of every public page: each of them can be reached from any other one. */
@Component({
  selector: 'pq-site-footer',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <footer class="footer">
      <div class="foot-brand">
        <a class="brand" routerLink="/" aria-label="PointQR, accueil">Point<span>QR</span></a>
        <p>
          La gestion des présences par QR code, fiable et sans biométrie. Abidjan, Côte d'Ivoire.
        </p>
      </div>
      <nav aria-label="Produit">
        <p class="foot-title">Produit</p>
        @for (page of product; track page.path) {
          <a [routerLink]="'/' + page.path">{{ page.label }}</a>
        }
      </nav>
      <nav aria-label="Solutions et ressources">
        <p class="foot-title">Solutions</p>
        @for (page of solutions; track page.path) {
          <a [routerLink]="'/' + page.path">{{ page.label }}</a>
        }
      </nav>
      <nav aria-label="Accès">
        <p class="foot-title">Accès</p>
        <a routerLink="/connexion">Connexion</a>
        <a routerLink="/inscription">Créer un compte</a>
        <a href="/agent" rel="nofollow">Application employé</a>
        <a href="/kiosk" rel="nofollow">Mode borne</a>
        <a routerLink="/installer">Installer l’application</a>
      </nav>
      <div>
        <p class="foot-title">PointQR</p>
        <a routerLink="/a-propos">À propos</a>
        <a routerLink="/contact">Nous écrire</a>
        @for (s of social; track s.url) {
          <a [href]="s.url" target="_blank" rel="noopener me">{{ s.label }}</a>
        }
      </div>
      <p class="legal">
        © {{ year }} PointQR · <a routerLink="/cgu">Conditions générales</a> ·
        <a routerLink="/traitement-des-donnees">Données personnelles</a> ·
        <a routerLink="/confidentialite">Confidentialité</a>
        @if (analytics.enabled) {
          · <button type="button" (click)="analytics.askAgain()">Mesure d’audience</button>
        }
      </p>
    </footer>
  `,
  styleUrl: './site-footer.css',
})
export class SiteFooter {
  protected readonly analytics = inject(Analytics);
  protected readonly social = SOCIAL;
  protected readonly year = new Date().getFullYear();
  protected readonly product = [
    PAGES.software,
    PAGES.features,
    PAGES.qr,
    PAGES.attendance,
    PAGES.pricing,
  ];
  protected readonly solutions = [PAGES.companies, PAGES.schools, PAGES.blog];
}
