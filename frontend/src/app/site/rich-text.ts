import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

interface Part {
  readonly text: string;
  readonly strong?: boolean;
  /** Page of the site. */
  readonly path?: string;
  /** Another site (an official source). */
  readonly url?: string;
}

/** `[label](/address)` and `**strong**` in a text of a public page; no HTML. */
export function partsOf(text: string): Part[] {
  const parts: Part[] = [];
  let last = 0;
  for (const match of text.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g)) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index) });
    const [all, label, target, strong] = match;
    if (strong) parts.push({ text: strong, strong: true });
    else if (target?.startsWith('/')) parts.push({ text: label ?? '', path: target });
    else parts.push({ text: label ?? '', url: target });
    last = match.index + all.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

@Component({
  selector: 'pq-rich-text',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // `textContent` and not {{ }}: the template would add a space around every link.
  template: `
    @for (part of parts(); track $index) {
      @if (part.path) {
        <a [routerLink]="part.path" [textContent]="part.text"></a>
      } @else if (part.url) {
        <a [href]="part.url" target="_blank" rel="noopener" [textContent]="part.text"></a>
      } @else if (part.strong) {
        <strong [textContent]="part.text"></strong>
      } @else {
        <span [textContent]="part.text"></span>
      }
    }
  `,
  styles: `
    a {
      color: var(--pq-accent-text);
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    strong {
      color: var(--pq-text);
      font-weight: 600;
    }
  `,
})
export class RichText {
  readonly text = input.required<string>();
  protected readonly parts = computed(() => partsOf(this.text()));
}
