import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Way back to the home page; the same trail is in the structured data of the page. */
@Component({
  selector: 'pq-breadcrumb',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav aria-label="Fil d’Ariane">
      <ol>
        <li><a routerLink="/">Accueil</a></li>
        @if (inBlog()) {
          <li><a routerLink="/blog">Blog</a></li>
        }
        <li aria-current="page">{{ label() }}</li>
      </ol>
    </nav>
  `,
  styles: `
    ol {
      display: flex;
      flex-wrap: wrap;
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: 0.875rem;
      color: var(--pq-text-muted);
    }
    li {
      padding-block: 4px;
    }
    li + li::before {
      content: '/';
      margin-inline: 10px;
      opacity: 0.5;
    }
    a {
      color: inherit;
      text-underline-offset: 3px;
    }
    a:hover {
      color: var(--pq-text);
    }
  `,
})
export class Breadcrumb {
  readonly label = input.required<string>();
  readonly inBlog = input(false);
}
