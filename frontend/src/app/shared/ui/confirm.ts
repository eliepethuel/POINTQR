import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injectable,
  afterNextRender,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';

export interface ConfirmOptions {
  readonly title: string;
  readonly message?: string;
  /** The action itself (« Supprimer »), never « OK ». */
  readonly action: string;
  readonly danger?: boolean;
  /** Asks for a text too (label of the field); the answer is given back by `askText`. */
  readonly field?: string;
  readonly value?: string;
}

interface Pending extends ConfirmOptions {
  readonly resolve: (answer: string | null) => void;
}

/** Replaces window.confirm / window.prompt with a dialog that belongs to the application. */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  readonly pending = signal<Pending | null>(null);

  async ask(options: ConfirmOptions): Promise<boolean> {
    return (await this.open(options)) !== null;
  }

  /** The text typed (may be empty), or null when cancelled. */
  askText(options: ConfirmOptions & { readonly field: string }): Promise<string | null> {
    return this.open(options);
  }

  settle(answer: string | null): void {
    const pending = this.pending();
    this.pending.set(null);
    pending?.resolve(answer);
  }

  private open(options: ConfirmOptions): Promise<string | null> {
    this.settle(null); // one question at a time
    return new Promise((resolve) => this.pending.set({ ...options, resolve }));
  }
}

/** Single host, in the root component: a native modal dialog (focus kept inside, Escape closes). */
@Component({
  selector: 'pq-confirm-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dialog aria-labelledby="pq-confirm-title" (close)="confirm.settle(null)">
      @if (confirm.pending(); as p) {
        <form method="dialog" (submit)="accept($event)">
          <h2 id="pq-confirm-title">{{ p.title }}</h2>
          @if (p.message) {
            <p>{{ p.message }}</p>
          }
          @if (p.field) {
            <label class="pq-field">
              <span class="pq-label">{{ p.field }}</span>
              <input #field class="pq-input" [value]="p.value ?? ''" />
            </label>
          }
          <div class="actions">
            <button type="button" class="pq-btn" (click)="confirm.settle(null)">Annuler</button>
            <button
              type="submit"
              class="pq-btn"
              [class.pq-btn-danger-fill]="p.danger"
              [class.pq-btn-primary]="!p.danger"
            >
              {{ p.action }}
            </button>
          </div>
        </form>
      }
    </dialog>
  `,
  styles: `
    dialog {
      width: min(440px, calc(100vw - 32px));
      max-height: calc(100dvh - 32px);
      margin: auto;
      padding: 0;
      border: 1px solid var(--pq-border-strong);
      border-radius: var(--pq-radius-lg);
      background: var(--pq-raised);
      color: var(--pq-text);
      box-shadow: var(--pq-shadow);
    }
    dialog[open] {
      animation: rise var(--pq-dur-base) var(--pq-ease-out-expo) both;
    }
    dialog::backdrop {
      background: var(--pq-scrim);
      animation: fade var(--pq-dur-fast) ease both;
    }
    form {
      display: grid;
      gap: 12px;
      padding: 22px;
    }
    h2 {
      margin: 0;
      font: 600 1.125rem/1.3 var(--pq-font-display);
    }
    p {
      margin: 0;
      color: var(--pq-text-muted);
      font-size: 0.9375rem;
      line-height: 1.5;
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      margin-top: 8px;
    }
    /* Phone: a sheet at the bottom, both answers under the thumb. */
    @media (max-width: 480px) {
      dialog {
        width: 100vw;
        max-width: 100vw;
        margin: auto 0 0;
        border-width: 1px 0 0;
        border-radius: 20px 20px 0 0;
      }
      form {
        padding-bottom: calc(22px + env(safe-area-inset-bottom));
      }
      .actions .pq-btn {
        flex: 1;
        min-height: 48px;
      }
    }
    @keyframes rise {
      from {
        opacity: 0;
        transform: perspective(900px) translateY(20px) rotateX(-18deg);
      }
    }
    @keyframes fade {
      from {
        opacity: 0;
      }
    }
    :host-context([data-motion='reduced']) dialog,
    :host-context([data-motion='reduced']) dialog::backdrop {
      animation: none;
    }
  `,
})
export class ConfirmHost {
  protected readonly confirm = inject(ConfirmService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');

  constructor() {
    afterNextRender(() => {
      // A click on the backdrop lands on the dialog element itself.
      const el = this.dialog().nativeElement;
      el.addEventListener('click', (e) => e.target === el && this.confirm.settle(null));
    });
    effect(() => {
      const el = this.dialog().nativeElement;
      if (this.confirm.pending() && !el.open) el.showModal();
      else if (!this.confirm.pending() && el.open) el.close();
    });
  }

  protected accept(event: Event): void {
    event.preventDefault();
    this.confirm.settle(this.field()?.nativeElement.value ?? '');
  }
}
