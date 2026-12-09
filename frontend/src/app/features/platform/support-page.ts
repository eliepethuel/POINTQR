import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';

/**
 * Opens a support access in this tab (EF-48). The token comes in the URL fragment, which the
 * browser never sends to a server, and is removed from the address bar at once.
 */
@Component({
  selector: 'pq-support-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../auth/login-page.css',
  template: `
    <main class="login pq-grain">
      <section class="card pq-glass" aria-labelledby="support-title">
        <a class="brand" href="/">Point<span>QR</span></a>
        @if (error(); as message) {
          <h1 id="support-title">Accès d'assistance impossible</h1>
          <p class="pq-error-text" role="alert">{{ message }}</p>
          <a class="pq-btn" routerLink="/plateforme">Retour à la console</a>
        } @else {
          <h1 id="support-title">Ouverture de l'accès d'assistance…</h1>
          <p class="lead">Lecture seule, inscrite au journal d'audit du client.</p>
        }
      </section>
    </main>
  `,
})
export class SupportPage {
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly error = signal<string | null>(null);

  constructor() {
    const token = new URLSearchParams(location.hash.slice(1)).get('jeton') ?? '';
    history.replaceState(null, '', location.pathname);
    if (!token) {
      this.error.set("Lien d'assistance incomplet : ouvrez-le depuis la fiche entreprise.");
      return;
    }
    this.session
      .startSupport(token)
      .then(() => this.router.navigateByUrl('/app/tableau-de-bord'))
      .catch((err: unknown) =>
        this.error.set(problemMessage(err, "L'accès d'assistance est terminé ou invalide.")),
      );
  }
}
