import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Breadcrumb } from '../breadcrumb';
import { SiteFooter } from '../site-footer';
import { SiteHeader } from '../site-header';
import { ARTICLES } from './generated';

@Component({
  selector: 'pq-blog-page',
  imports: [Breadcrumb, DatePipe, RouterLink, SiteFooter, SiteHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-site-header />
    <main>
      <pq-breadcrumb label="Blog" />
      <h1>Le blog du pointage et des présences</h1>
      <p class="lead">
        Des conseils concrets pour suivre les présences, parler des retards et préparer la paie,
        dans les entreprises et les écoles de Côte d’Ivoire.
      </p>
      <ul>
        @for (article of articles; track article.slug) {
          <li>
            <article>
              <h2>
                <a [routerLink]="'/blog/' + article.slug">{{ article.seo.label }}</a>
              </h2>
              <p>{{ article.excerpt }}</p>
              <p class="meta">
                <time [attr.datetime]="article.seo.published">{{
                  article.seo.published | date: 'd MMMM y'
                }}</time>
                · {{ article.minutes }} min de lecture
              </p>
            </article>
          </li>
        }
      </ul>
    </main>
    <pq-site-footer />
  `,
  styleUrl: './blog-page.css',
})
export class BlogPage {
  protected readonly articles = ARTICLES;
}
