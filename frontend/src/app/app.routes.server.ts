import { RenderMode, type ServerRoute } from '@angular/ssr';

import { PAGES } from './site/pages';

/**
 * Public pages become HTML files at build time: content and head are there without JavaScript, for
 * the search engines as for a slow phone. Everything else stays a client application
 * (index.csr.html), served with a noindex header (nginx/default.conf).
 */
export const serverRoutes: ServerRoute[] = [
  ...Object.values(PAGES).map(({ path }): ServerRoute => ({
    path,
    renderMode: RenderMode.Prerender,
  })),
  { path: 'blog/**', renderMode: RenderMode.Prerender },
  { path: '**', renderMode: RenderMode.Client },
];
