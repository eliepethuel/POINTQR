import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Breadcrumb } from './breadcrumb';
import type { PageContent } from './page-content';
import { PAGES } from './pages';
import { Pricing } from './pricing';
import { RichText } from './rich-text';
import { ScreenShot } from './screen-shot';
import { SiteFooter } from './site-footer';
import { SiteHeader } from './site-header';

/** A public page made of its words only (site/content): one layout, one subject per page. */
@Component({
  selector: 'pq-content-page',
  imports: [Breadcrumb, Pricing, RichText, RouterLink, ScreenShot, SiteFooter, SiteHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './content-page.html',
  styleUrl: './content-page.css',
})
export class ContentPage {
  readonly content = input.required<PageContent>();
  protected readonly label = computed(() => PAGES[this.content().page].label);
}
