import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
} from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';

import { Session, homeFor } from '../../core/auth/session';

/**
 * Unknown address. A whole page on the public site; inside a signed-in space (`embedded`, from the
 * route data) only the message, the menu of the space staying around it.
 */
@Component({
  selector: 'pq-not-found-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './not-found-page.css',
  host: { '[class.embedded]': 'embedded()' },
  template: `
    @if (!embedded()) {
      <header>
        <a class="brand" routerLink="/" aria-label="PointQR, accueil">Point<span>QR</span></a>
      </header>
    }
    <section
      class="content"
      [attr.role]="embedded() ? null : 'main'"
      aria-labelledby="not-found-title"
    >
      <!-- The zero is the eye of a QR code, looking for the page. -->
      <div class="number" role="img" aria-label="Erreur 404">
        <span>4</span>
        <span class="eye"><span class="pupil"></span></span>
        <span>4</span>
      </div>
      <h1 id="not-found-title">Cette page n’existe pas</h1>
      <p class="lead">
        L’adresse contient peut-être une faute de frappe, ou la page a été déplacée.
      </p>
      <div class="actions">
        @if (home(); as home) {
          <a class="pq-btn" [routerLink]="home">Retour à mon espace</a>
        } @else {
          <a class="pq-btn pq-btn-highlight" routerLink="/">Retour à l’accueil</a>
          <a class="pq-btn pq-btn-ghost" routerLink="/connexion">Connexion</a>
        }
      </div>
      @if (!embedded()) {
        <p class="help">
          Vous avez suivi un lien de PointQR ? <a routerLink="/contact">Signalez-le-nous</a>
        </p>
      }
    </section>
  `,
})
export class NotFoundPage {
  readonly embedded = input(false);

  private readonly session = inject(Session);
  protected readonly home = computed(() => (this.session.user() ? homeFor(this.session) : null));

  constructor() {
    // The server answers every address with the application: tell search engines to skip this one.
    const meta = inject(Meta);
    meta.updateTag({ name: 'robots', content: 'noindex' });
    inject(DestroyRef).onDestroy(() => meta.removeTag('name="robots"'));
  }
}
