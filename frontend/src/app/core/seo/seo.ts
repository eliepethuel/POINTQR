/** What a public page says to search engines and social networks (route data `seo`). */
export interface Seo {
  /** Address without the leading slash: '' is the home page. Also the canonical address. */
  readonly path: string;
  /** Title of the results page: 60 characters at most, or it gets cut. */
  readonly title: string;
  /** 155 characters at most. */
  readonly description: string;
  /** Short name, in the breadcrumb. */
  readonly label: string;
  /** Last real change of the content (sitemap), YYYY-MM-DD. */
  readonly updated: string;
  /** Blog articles only: first publication, YYYY-MM-DD. */
  readonly published?: string;
  /** Image of the shared links, 1200 × 630 (default: the one of the brand). */
  readonly image?: string;
}

export const SITE_URL = 'https://pointqr.tech';
export const SITE_NAME = 'PointQR';
export const SHARE_IMAGE = '/og/pointqr.png';

/** Official accounts only: footer of the site and `sameAs` of the organisation. */
export const SOCIAL: readonly { readonly label: string; readonly url: string }[] = [
  { label: 'LinkedIn', url: 'https://www.linkedin.com/company/pointqr/' },
  { label: 'Instagram', url: 'https://www.instagram.com/pointqr.tech/' },
  { label: 'TikTok', url: 'https://www.tiktok.com/@pointqr.tech' },
];

export const urlOf = (path: string): string => `${SITE_URL}/${path}`;
