import type { Seo } from '../../core/seo/seo';
import type { Shot } from '../page-content';

/** What the list of the blog shows; the text itself is loaded with the article. */
export interface Article {
  readonly slug: string;
  readonly excerpt: string;
  /** Reading time. */
  readonly minutes: number;
  readonly seo: Seo & { readonly published: string };
  readonly load: () => Promise<ArticleBody>;
}

export interface ArticleBody {
  readonly toc: readonly { readonly id: string; readonly title: string }[];
  readonly parts: readonly { readonly html?: string; readonly shot?: Shot }[];
}
