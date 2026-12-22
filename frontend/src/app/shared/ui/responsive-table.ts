import { DestroyRef, Directive, ElementRef, afterNextRender, inject } from '@angular/core';

/**
 * Every `.pq-table` becomes a list of labelled records on a phone (styles/components.css): each
 * cell receives the title of its column. The roles are written out because changing the display
 * of a table removes its semantics in some browsers.
 */
// Every table of the design system, without an attribute to remember.
// eslint-disable-next-line @angular-eslint/directive-selector
@Directive({ selector: 'table.pq-table', host: { class: 'pq-table-cards', role: 'table' } })
export class ResponsiveTable {
  private readonly table = inject<ElementRef<HTMLTableElement>>(ElementRef).nativeElement;
  private frame = 0;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.label();
      const observer = new MutationObserver(() => {
        cancelAnimationFrame(this.frame);
        this.frame = requestAnimationFrame(() => this.label());
      });
      observer.observe(this.table, { childList: true, subtree: true, characterData: true });
      destroyRef.onDestroy(() => {
        observer.disconnect();
        cancelAnimationFrame(this.frame);
      });
    });
  }

  /** Attributes only: the observer above watches children and text, so this never loops. */
  private label(): void {
    const heads = [...this.table.querySelectorAll('thead th')];
    heads.forEach((th) => th.setAttribute('role', 'columnheader'));
    const titles = heads.map((th) => th.textContent?.trim() ?? '');
    for (const group of this.table.querySelectorAll('thead, tbody, tfoot')) {
      group.setAttribute('role', 'rowgroup');
    }
    for (const row of this.table.rows) {
      row.setAttribute('role', 'row');
      [...row.cells].forEach((cell, i) => {
        if (cell.tagName === 'TH') return;
        cell.setAttribute('role', 'cell');
        cell.dataset['label'] = titles[i] ?? '';
        const empty = !cell.textContent?.trim() && !cell.querySelector('input, select, img, svg');
        cell.toggleAttribute('data-empty', empty);
      });
    }
  }
}
