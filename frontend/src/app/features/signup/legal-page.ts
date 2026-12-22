import { ChangeDetectionStrategy, Component, computed, inject, resource } from '@angular/core';
import { ActivatedRoute, Router, RouterLink, RouterLinkActive } from '@angular/router';

import { Api } from '../../api/api';
import { signupLegal } from '../../api/fn/signup/signup-legal';
import { DPA, PRIVACY, PRIVACY_SUMMARY, PRIVACY_VERSION, TERMS } from './legal-content';
import { Solid } from '../../shared/solid';

type Kind = 'cgu' | 'dpa' | 'privacy';

const DOCUMENTS = {
  cgu: {
    title: "Conditions générales d'utilisation",
    lead: 'Les règles qui encadrent l’utilisation de PointQR par votre organisation et vos équipes.',
    sections: TERMS,
    object: 'document',
  },
  dpa: {
    title: 'Contrat de traitement des données',
    lead: 'Les engagements de PointQR lorsqu’il traite les données de vos agents pour votre compte.',
    sections: DPA,
    object: 'server',
  },
  privacy: {
    title: 'Politique de confidentialité',
    lead: 'Quelles données nous collectons, à quoi elles servent, et comment nous les protégeons.',
    sections: PRIVACY,
    object: 'shield',
  },
} as const;

/** « 2026-12-22 » → « 22 décembre 2026 », « 2026-12 » → « décembre 2026 ». */
function frenchDate(version: string): string {
  const [year, month, day] = version.split('-').map(Number);
  if (!year || !month) return version;
  return new Intl.DateTimeFormat('fr-FR', {
    day: day ? 'numeric' : undefined,
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, month - 1, day || 1));
}

/** Terms, data processing agreement and privacy policy: one layout for the three public texts. */
@Component({
  selector: 'pq-legal-page',
  imports: [Solid, RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './legal-page.css',
  template: `
    <header class="top">
      <div class="bar">
        <a class="brand" href="/">Point<span>QR</span></a>
        <nav aria-label="Documents légaux">
          <a routerLink="/cgu" routerLinkActive="on" ariaCurrentWhenActive="page">Conditions</a>
          <a routerLink="/traitement-des-donnees" routerLinkActive="on" ariaCurrentWhenActive="page"
            >Contrat de données</a
          >
          <a routerLink="/confidentialite" routerLinkActive="on" ariaCurrentWhenActive="page"
            >Confidentialité</a
          >
        </nav>
      </div>
    </header>

    <main class="page">
      <div class="hero">
        <pq-solid [kind]="doc.object" />
        <h1>{{ doc.title }}</h1>
        <p class="lead">{{ doc.lead }}</p>
        @if (updated(); as date) {
          <p class="meta">Dernière mise à jour : {{ date }}</p>
        }
      </div>

      @if (summary.length) {
        <ul class="summary" aria-label="L'essentiel">
          @for (fact of summary; track fact.title) {
            <li>
              <strong>{{ fact.title }}</strong>
              <span>{{ fact.text }}</span>
            </li>
          }
        </ul>
      }

      <div class="columns">
        <nav class="toc" aria-label="Sommaire">
          <p>Sommaire</p>
          <ol>
            @for (section of doc.sections; track section.title; let i = $index) {
              <li>
                <a [href]="path + '#section-' + (i + 1)" (click)="jump($event, i + 1)">{{
                  section.title
                }}</a>
              </li>
            }
          </ol>
        </nav>

        <article>
          @for (section of doc.sections; track section.title; let i = $index) {
            <section [id]="'section-' + (i + 1)" tabindex="-1">
              <h2>
                <span aria-hidden="true">{{ i + 1 }}</span>{{ section.title }}
              </h2>
              @for (block of section.blocks; track $index) {
                @if (isText(block)) {
                  <p>{{ block }}</p>
                } @else if ('list' in block) {
                  <ul>
                    @for (item of block.list; track item) {
                      <li>{{ item }}</li>
                    }
                  </ul>
                } @else {
                  <table>
                    <thead>
                      <tr>
                        @for (cell of block.head; track cell) {
                          <th scope="col">{{ cell }}</th>
                        }
                      </tr>
                    </thead>
                    <tbody>
                      @for (row of block.rows; track row[0]) {
                        <tr>
                          @for (cell of row; track $index) {
                            <td [attr.data-label]="block.head[$index]">{{ cell }}</td>
                          }
                        </tr>
                      }
                    </tbody>
                  </table>
                }
              }
            </section>
          }

          <aside class="contact">
            <div>
              <h2>Une question sur vos données ?</h2>
              <p>Écrivez-nous : notre équipe vous répond.</p>
            </div>
            <a class="pq-btn" routerLink="/contact">Nous contacter</a>
          </aside>
        </article>
      </div>
    </main>

    <footer class="bottom">
      <p>© {{ year }} PointQR · Abidjan, Côte d'Ivoire</p>
      <a routerLink="/">Retour à l'accueil</a>
    </footer>
  `,
})
export class LegalPage {
  private readonly api = inject(Api);
  private readonly kind = inject(ActivatedRoute).snapshot.data['doc'] as Kind;
  private readonly legal = resource({ loader: () => this.api.invoke(signupLegal) });

  protected readonly path = inject(Router).url.split('#')[0];
  protected readonly year = new Date().getFullYear();
  protected readonly doc = DOCUMENTS[this.kind];
  protected readonly summary = this.kind === 'privacy' ? PRIVACY_SUMMARY : [];
  protected readonly updated = computed(() => {
    if (this.kind === 'privacy') return frenchDate(PRIVACY_VERSION);
    if (!this.legal.hasValue()) return '';
    const versions = this.legal.value();
    return frenchDate(this.kind === 'cgu' ? versions.terms_version : versions.dpa_version);
  });

  /** Scrolls in place: a router navigation would play the page transition for a simple jump. */
  protected jump(event: Event, number: number): void {
    const section = document.getElementById(`section-${number}`);
    if (!section) return;
    event.preventDefault();
    section.scrollIntoView();
    section.focus({ preventScroll: true });
  }

  protected isText(block: unknown): block is string {
    return typeof block === 'string';
  }
}
