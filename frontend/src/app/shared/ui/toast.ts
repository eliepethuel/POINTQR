import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from '@angular/core';
import { LucideCircleAlert, LucideCircleCheck, LucideInfo, LucideX } from '@lucide/angular';

export type ToastKind = 'success' | 'error' | 'info';
export interface Toast {
  readonly id: number;
  readonly kind: ToastKind;
  readonly message: string;
  /** How long it stays (ms), shown by the line under the message. */
  readonly life: number;
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  private next = 1;
  readonly toasts = signal<readonly Toast[]>([]);

  show(message: string, kind: ToastKind = 'info', durationMs = 4200): void {
    const toast: Toast = { id: this.next++, kind, message, life: durationMs };
    this.toasts.update((list) => [...list.slice(-3), toast]);
    setTimeout(() => this.dismiss(toast.id), durationMs);
  }

  success(message: string): void {
    this.show(message, 'success');
  }

  error(message: string): void {
    this.show(message, 'error', 6000);
  }

  dismiss(id: number): void {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }
}

/** Toasts spring in from the bottom right; announced politely to screen readers. */
@Component({
  selector: 'pq-toaster',
  imports: [LucideCircleAlert, LucideCircleCheck, LucideInfo, LucideX],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toaster" aria-live="polite" aria-atomic="false">
      @for (toast of toasts.toasts(); track toast.id) {
        <div
          class="toast"
          animate.leave="leaving"
          [attr.data-kind]="toast.kind"
          [style.--life.ms]="toast.life"
          role="status"
        >
          @switch (toast.kind) {
            @case ('success') {
              <svg class="mark" lucideCircleCheck [size]="20"></svg>
            }
            @case ('error') {
              <svg class="mark" lucideCircleAlert [size]="20"></svg>
            }
            @default {
              <svg class="mark" lucideInfo [size]="20"></svg>
            }
          }
          <p>{{ toast.message }}</p>
          <button
            type="button"
            class="close"
            (click)="toasts.dismiss(toast.id)"
            aria-label="Fermer"
          >
            <svg lucideX [size]="18"></svg>
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    .toaster {
      position: fixed;
      right: max(16px, env(safe-area-inset-right));
      bottom: calc(max(16px, env(safe-area-inset-bottom)) + var(--pq-toast-offset, 0px));
      z-index: var(--pq-z-toast);
      display: grid;
      gap: 10px;
      width: min(380px, calc(100vw - 32px));
    }
    .toast {
      --tone: var(--pq-info);
      position: relative;
      overflow: hidden;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 8px 8px 8px 14px;
      border-radius: var(--pq-radius);
      background: var(--pq-raised);
      border: 1px solid var(--pq-border-strong);
      box-shadow: var(--pq-shadow);
      animation: toast-in 380ms var(--pq-ease-spring) both;
    }
    .toast.leaving {
      pointer-events: none;
      animation: toast-out 180ms ease-in both;
    }
    /* The time left, without a number to read. */
    .toast::after {
      content: '';
      position: absolute;
      inset: auto 0 0;
      height: 2px;
      background: var(--tone);
      transform-origin: left;
      animation: life var(--life) linear both;
    }
    @keyframes life {
      to {
        transform: scaleX(0);
      }
    }
    @keyframes toast-out {
      to {
        opacity: 0;
        transform: translateX(24px);
      }
    }
    p {
      margin: 0;
      flex: 1;
      font-size: 0.875rem;
      line-height: 1.4;
      overflow-wrap: anywhere;
    }
    .mark {
      flex: none;
      color: var(--tone);
      animation: mark-in 420ms 90ms var(--pq-ease-out-back) backwards;
    }
    @keyframes mark-in {
      from {
        transform: scale(0.4) rotate(-30deg);
      }
    }
    [data-kind='success'] {
      --tone: var(--pq-success);
    }
    [data-kind='error'] {
      --tone: var(--pq-danger);
    }
    .close {
      flex: none;
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      border: 0;
      border-radius: var(--pq-radius-sm);
      background: none;
      color: var(--pq-text-muted);
      cursor: pointer;
    }
    .close:hover {
      color: var(--pq-text);
    }
    @keyframes toast-in {
      from {
        opacity: 0;
        transform: translateY(12px) scale(0.98);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .toast,
      .toast::after,
      .mark {
        animation: none;
      }
    }
    :host-context([data-motion='reduced']) :is(.toast, .toast::after, .mark) {
      animation: none;
    }
  `,
})
export class Toaster {
  protected readonly toasts = inject(ToastService);
}
