import { DOCUMENT } from '@angular/common';
import { Injectable, InjectionToken, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import {
  type ActivatedRouteSnapshot,
  type RouterStateSnapshot,
  TitleStrategy,
} from '@angular/router';

import { SHARE_IMAGE, SITE_NAME, SITE_URL, type Seo, urlOf } from './seo';

/**
 * JSON-LD of a page. Provided while the pages are prerendered only: the structured data is in the
 * HTML the search engine receives, and costs nothing to the visitor's bundle.
 */
export const STRUCTURED_DATA = new InjectionToken<(seo: Seo) => object>('structured data');

const SCHEMA_ID = 'pq-schema';

/**
 * Head of every page. A route with `data.seo` is public: title, description, canonical address and
 * share card. Any other one (sign-in, spaces, links of e-mails) is kept out of the search engines:
 * a new route is private until someone says otherwise.
 */
@Injectable({ providedIn: 'root' })
export class SeoStrategy extends TitleStrategy {
  private readonly document = inject(DOCUMENT);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly structuredData = inject(STRUCTURED_DATA, { optional: true });
  private first = true;

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const seo = seoOf(snapshot.root);
    const title = seo?.title ?? this.buildTitle(snapshot);
    if (title) this.title.setTitle(title);

    this.set('name', 'robots', seo ? 'index, follow, max-image-preview:large' : 'noindex');
    if (seo) {
      const image = SITE_URL + (seo.image ?? SHARE_IMAGE);
      this.set('name', 'description', seo.description);
      this.set('property', 'og:type', seo.published ? 'article' : 'website');
      this.set('property', 'og:site_name', SITE_NAME);
      this.set('property', 'og:locale', 'fr_CI');
      this.set('property', 'og:title', seo.title);
      this.set('property', 'og:description', seo.description);
      this.set('property', 'og:url', urlOf(seo.path));
      this.set('property', 'og:image', image);
      this.set('name', 'twitter:title', seo.title);
      this.set('name', 'twitter:description', seo.description);
      this.set('name', 'twitter:image', image);
    }
    this.canonical(seo);
    this.schema(seo);
    this.first = false;
  }

  private set(key: 'name' | 'property', value: string, content: string): void {
    this.meta.updateTag({ [key]: value, content });
  }

  private canonical(seo: Seo | null): void {
    let link = this.document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!seo) {
      link?.remove();
      return;
    }
    if (!link) {
      link = this.document.createElement('link');
      link.setAttribute('rel', 'canonical');
      this.document.head.appendChild(link);
    }
    link.setAttribute('href', urlOf(seo.path));
  }

  private schema(seo: Seo | null): void {
    // The browser keeps the data of the page it received, and drops it when it leaves that page.
    if (!this.structuredData) {
      if (!this.first) this.document.getElementById(SCHEMA_ID)?.remove();
      return;
    }
    if (!seo) return;
    const script = this.document.createElement('script');
    script.id = SCHEMA_ID;
    script.setAttribute('type', 'application/ld+json');
    // « < » escaped: a text can never close the script element.
    script.textContent = JSON.stringify(this.structuredData(seo)).replace(/</g, '\\u003c');
    this.document.head.appendChild(script);
  }
}

/** The `seo` data of the deepest route that has one. */
export function seoOf(root: ActivatedRouteSnapshot): Seo | null {
  let found: Seo | null = null;
  for (let route: ActivatedRouteSnapshot | null = root; route; route = route.firstChild) {
    found = (route.data['seo'] as Seo | undefined) ?? found;
  }
  return found;
}
