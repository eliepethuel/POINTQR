import type { Routes } from '@angular/router';

import { PAGES } from '../pages';
import { ARTICLES } from './generated';

/** One route per article: an address that does not exist is a real « page introuvable ». */
export const BLOG_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    data: { seo: PAGES.blog },
    loadComponent: () => import('./blog-page').then((m) => m.BlogPage),
  },
  ...ARTICLES.map((article) => ({
    path: article.slug,
    data: { seo: article.seo, article },
    resolve: { body: article.load },
    loadComponent: () => import('./article-page').then((m) => m.ArticlePage),
  })),
];
