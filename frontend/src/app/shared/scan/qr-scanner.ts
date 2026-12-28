import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { IScannerControls } from '@zxing/browser';

import { tokenKind } from '../../core/crypto/qr-token';

/**
 * Camera QR scanner (ZXing, loaded lazily). Only PointQR tokens are emitted, and the same
 * value is not emitted twice within ``cooldownMs``.
 */
@Component({
  selector: 'pq-qr-scanner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="viewfinder" [class.found]="found() || busy()" [class.live]="live()">
      <video
        #video
        muted
        playsinline
        (playing)="live.set(true)"
        aria-label="Aperçu de la caméra"
      ></video>
      <span class="corner tl"></span><span class="corner tr"></span> <span class="corner bl"></span
      ><span class="corner br"></span>
      <span class="sweep" aria-hidden="true"></span>
      @if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      }
    </div>
  `,
  styles: `
    .viewfinder {
      position: relative;
      width: 100%;
      aspect-ratio: 1;
      overflow: hidden;
      border-radius: 20px;
      background: #000;
    }
    video {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .corner {
      position: absolute;
      width: 18%;
      height: 18%;
      border: 4px solid var(--pq-highlight-solid);
      transition:
        transform var(--pq-dur-fast) var(--pq-ease-out-expo),
        border-color var(--pq-dur-fast) ease;
    }
    .tl {
      top: 8%;
      left: 8%;
      border-right: 0;
      border-bottom: 0;
      border-radius: 14px 0 0 0;
    }
    .tr {
      top: 8%;
      right: 8%;
      border-left: 0;
      border-bottom: 0;
      border-radius: 0 14px 0 0;
    }
    .bl {
      bottom: 8%;
      left: 8%;
      border-right: 0;
      border-top: 0;
      border-radius: 0 0 0 14px;
    }
    .br {
      bottom: 8%;
      right: 8%;
      border-left: 0;
      border-top: 0;
      border-radius: 0 0 14px 0;
    }
    /* The camera is reading: a line goes over the picture, and stops with the reading. */
    .sweep {
      position: absolute;
      inset: 12% 10%;
      border-top: 2px solid var(--pq-highlight-solid);
      opacity: 0;
    }
    .live:not(.found) .sweep {
      animation: sweep 2.6s ease-in-out infinite alternate;
    }
    @keyframes sweep {
      from {
        opacity: 0.75;
        transform: translateY(0);
      }
      to {
        opacity: 0.75;
        transform: translateY(100%);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .live:not(.found) .sweep {
        animation: none;
      }
    }
    :host-context([data-motion='reduced']) .sweep {
      animation: none !important;
    }
    /* A code has been read: the frame closes on it, before the answer of the server. */
    .found .corner {
      border-color: var(--pq-success);
    }
    .found .tl {
      transform: translate(18%, 18%);
    }
    .found .tr {
      transform: translate(-18%, 18%);
    }
    .found .bl {
      transform: translate(18%, -18%);
    }
    .found .br {
      transform: translate(-18%, -18%);
    }
    .error {
      position: absolute;
      inset: auto 12px 12px;
      margin: 0;
      padding: 10px;
      border-radius: 10px;
      background: rgb(0 0 0 / 0.7);
      color: #fff;
      font-size: 0.875rem;
      text-align: center;
    }
  `,
})
export class QrScanner {
  readonly cooldownMs = input(3000);
  /** The code read is being checked: the frame stays closed on it. */
  readonly busy = input(false);
  readonly scanned = output<string>();
  protected readonly error = signal<string | null>(null);
  protected readonly found = signal(false);
  protected readonly live = signal(false);
  private foundTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  private controls: IScannerControls | null = null;
  private last = { value: '', at: 0 };

  constructor() {
    const destroyRef = inject(DestroyRef);
    let destroyed = false;
    destroyRef.onDestroy(() => {
      destroyed = true;
      clearTimeout(this.foundTimer);
      this.controls?.stop();
    });
    afterNextRender(async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        this.error.set('Caméra indisponible sur cet appareil.');
        return;
      }
      try {
        const { BrowserQRCodeReader } = await import('@zxing/browser');
        if (destroyed) return;
        const reader = new BrowserQRCodeReader(undefined, { delayBetweenScanAttempts: 150 });
        this.controls = await reader.decodeFromConstraints(
          { video: { facingMode: 'environment' } },
          this.video().nativeElement,
          (result) => {
            if (result) this.emit(result.getText());
          },
        );
        if (destroyed) this.controls.stop();
      } catch {
        this.error.set('Accès à la caméra refusé : autorisez-le dans le navigateur.');
      }
    });
  }

  private emit(text: string): void {
    if (!tokenKind(text)) return;
    const now = Date.now();
    if (text === this.last.value && now - this.last.at < this.cooldownMs()) return;
    this.last = { value: text, at: now };
    this.found.set(true);
    clearTimeout(this.foundTimer);
    this.foundTimer = setTimeout(() => this.found.set(false), 1200);
    this.scanned.emit(text);
  }
}
