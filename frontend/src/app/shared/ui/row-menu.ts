import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { LucideEllipsis } from '@lucide/angular';

/**
 * Secondary actions of a row or a card behind one « … » button. The panel is a native popover: it
 * opens above scrolling tables, and closes by itself with Escape or a click elsewhere.
 *
 *     <pq-row-menu label="Actions pour Borne d'entrée">
 *       <button type="button" class="pq-menu-item" (click)="…">Révoquer</button>
 *     </pq-row-menu>
 */
@Component({
  selector: 'pq-row-menu',
  imports: [LucideEllipsis],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:scroll)': 'close()', '(window:resize)': 'close()' },
  template: `
    <button
      #trigger
      type="button"
      class="pq-btn pq-btn-sm pq-btn-icon"
      [attr.aria-label]="label()"
      [attr.aria-expanded]="open()"
    >
      <svg lucideEllipsis [size]="18"></svg>
    </button>
    <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events, @angular-eslint/template/interactive-supports-focus -->
    <div #panel class="pq-menu" popover="auto" (toggle)="onToggle($event)" (click)="close()">
      <ng-content />
    </div>
  `,
  styles: `
    :host {
      display: inline-flex;
    }
    .pq-menu:not(:popover-open) {
      display: none;
    }
    .pq-menu {
      position: fixed;
      inset: auto;
      margin: 0;
    }
  `,
})
export class RowMenu {
  readonly label = input.required<string>();
  protected readonly open = signal(false);
  private readonly trigger = viewChild.required<ElementRef<HTMLElement>>('trigger');
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');

  constructor() {
    // The browser pairs the button with its popover: a second click closes it.
    afterNextRender(() => {
      const button = this.trigger().nativeElement as HTMLButtonElement;
      button.popoverTargetElement = this.panel().nativeElement;
    });
  }

  protected close(): void {
    if (this.open()) this.panel().nativeElement.hidePopover();
  }

  protected onToggle(event: Event): void {
    this.open.set((event as ToggleEvent).newState === 'open');
    if (this.open()) this.place();
  }

  /** Under the button, or above it near the bottom of the screen; never past the edges. */
  private place(): void {
    const panel = this.panel().nativeElement;
    const button = this.trigger().nativeElement.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = panel;
    const below = button.bottom + 6 + height < innerHeight - 8;
    panel.style.top = `${below ? button.bottom + 6 : Math.max(8, button.top - 6 - height)}px`;
    panel.style.left = `${Math.min(Math.max(8, button.right - width), innerWidth - width - 8)}px`;
  }
}
