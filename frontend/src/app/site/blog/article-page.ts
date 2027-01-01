import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';

import { Breadcrumb } from '../breadcrumb';
import { ScreenShot } from '../screen-shot';
import { SiteFooter } from '../site-footer';
import { SiteHeader } from '../site-header';
import type { Article, ArticleBody } from './article';
import { ARTICLES } from './generated';

const RELATED = 3;

@Component({
  selector: 'pq-article-page',
  imports: [Breadcrumb, DatePipe, RouterLink, ScreenShot, SiteFooter, SiteHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './article-page.html',
  styleUrl: './article-page.css',
})
export class ArticlePage {
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);

  readonly article = input.required<Article>();
  readonly body = input.required<ArticleBody>();

  /** HTML made from our own Markdown at build time, which refuses raw HTML: nothing to clean. */
  protected readonly parts = computed(() =>
    this.body().parts.map(({ html, shot }) => ({
      shot,
      html: html ? this.sanitizer.bypassSecurityTrustHtml(html) : null,
    })),
  );

  /** The next ones in the list, back to the top after the last: every article gets links. */
  protected readonly related = computed(() => {
    const at = ARTICLES.findIndex((a) => a.slug === this.article().slug);
    return Array.from({ length: Math.min(RELATED, ARTICLES.length - 1) }, (_, i) => {
      return ARTICLES[(at + 1 + i) % ARTICLES.length];
    });
  });

  /** The links of the text are plain HTML: followed without reloading the application. */
  protected follow(event: MouseEvent): void {
    const link = (event.target as Element).closest('a');
    const plain = event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    const path = link?.getAttribute('href');
    if (!plain || link?.target || !path?.startsWith('/')) return;
    event.preventDefault();
    void this.router.navigateByUrl(path);
  }
}
