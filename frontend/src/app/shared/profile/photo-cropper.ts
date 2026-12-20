import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  computed,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

/** Side of the square crop frame on screen, in CSS pixels. */
const FRAME = 280;
/** Side of the exported picture, in pixels (the server stores a smaller circle). */
const OUTPUT = 640;
const MAX_ZOOM = 4;

/**
 * Lets the person frame their photo before it is sent: drag to move, slider, wheel or pinch to
 * zoom. Emits the framed square as a JPEG, or ``unreadable`` when the browser cannot decode the
 * file (HEIC outside Safari): the caller then sends the original and the server crops it.
 */
@Component({
  selector: 'pq-photo-cropper',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog
      #dialog
      class="cropper"
      aria-labelledby="crop-title"
      (cancel)="$event.preventDefault(); cancelled.emit()"
    >
      <h2 id="crop-title">Recadrer la photo</h2>
      <p class="muted">Faites glisser pour centrer, zoomez pour ajuster.</p>
      <div
        class="frame"
        tabindex="0"
        role="application"
        aria-label="Zone de recadrage : flèches pour déplacer, plus et moins pour zoomer"
        [style.width.px]="frame"
        [style.height.px]="frame"
        (pointerdown)="down($event)"
        (pointermove)="move($event)"
        (pointerup)="up($event)"
        (pointercancel)="up($event)"
        (wheel)="wheel($event)"
        (keydown)="key($event)"
      >
        @if (url()) {
          <img
            #img
            [src]="url()"
            alt=""
            draggable="false"
            [style.transform]="transform()"
            (load)="loaded()"
            (error)="unreadable.emit()"
          />
        }
        <div class="mask" aria-hidden="true"></div>
      </div>
      <label class="zoom">
        <span aria-hidden="true">−</span>
        <input
          type="range"
          min="1"
          [max]="maxZoom"
          step="0.01"
          [value]="zoom()"
          (input)="zoomTo(+$any($event.target).value)"
          aria-label="Zoom"
        />
        <span aria-hidden="true">+</span>
      </label>
      <div class="row">
        <button type="button" class="pq-btn pq-btn-ghost" (click)="cancelled.emit()">
          Annuler
        </button>
        <button
          type="button"
          class="pq-btn pq-btn-primary"
          [disabled]="!ready()"
          (click)="confirm()"
        >
          Enregistrer
        </button>
      </div>
    </dialog>
  `,
  styles: `
    .cropper {
      margin: auto;
      border: 1px solid var(--pq-border);
      border-radius: 16px;
      background: var(--pq-surface);
      color: var(--pq-text);
      padding: 20px;
      max-width: calc(100vw - 24px);
    }
    .cropper::backdrop {
      background: rgb(0 0 0 / 0.6);
    }
    h2 {
      margin: 0;
      font-size: 1.125rem;
    }
    .muted {
      margin: 4px 0 14px;
      color: var(--pq-text-muted);
      font-size: 0.8125rem;
    }
    .frame {
      position: relative;
      overflow: hidden;
      margin: 0 auto;
      border-radius: 12px;
      background: #111;
      touch-action: none;
      cursor: grab;
      user-select: none;
    }
    .frame:active {
      cursor: grabbing;
    }
    .frame:focus-visible {
      outline: 2px solid var(--pq-primary, #7c5cff);
      outline-offset: 2px;
    }
    img {
      position: absolute;
      top: 0;
      left: 0;
      max-width: none;
      transform-origin: 0 0;
      will-change: transform;
      pointer-events: none;
    }
    .mask {
      position: absolute;
      inset: 0;
      border-radius: 50%;
      box-shadow: 0 0 0 400px rgb(0 0 0 / 0.55);
      outline: 2px solid rgb(255 255 255 / 0.85);
      pointer-events: none;
    }
    .zoom {
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 16px auto 0;
      max-width: 280px;
      color: var(--pq-text-muted);
    }
    .zoom input {
      flex: 1;
    }
    .row {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-top: 18px;
    }
  `,
})
export class PhotoCropper implements OnInit, OnDestroy {
  readonly file = input.required<File>();
  readonly cropped = output<Blob>();
  readonly unreadable = output();
  readonly cancelled = output();

  protected readonly frame = FRAME;
  protected readonly maxZoom = MAX_ZOOM;
  protected readonly url = signal<string | null>(null);
  protected readonly ready = signal(false);
  protected readonly zoom = signal(1);
  private readonly x = signal(0);
  private readonly y = signal(0);
  private readonly natural = signal({ w: 1, h: 1 });
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly img = viewChild<ElementRef<HTMLImageElement>>('img');
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinchDistance = 0;

  private readonly scale = computed(
    () => (FRAME / Math.min(this.natural().w, this.natural().h)) * this.zoom(),
  );
  protected readonly transform = computed(
    () => `translate(${this.x()}px, ${this.y()}px) scale(${this.scale()})`,
  );

  ngOnInit(): void {
    this.url.set(URL.createObjectURL(this.file()));
    queueMicrotask(() => this.dialog().nativeElement.showModal());
  }

  ngOnDestroy(): void {
    const url = this.url();
    if (url) URL.revokeObjectURL(url);
    this.dialog().nativeElement.close();
  }

  protected loaded(): void {
    const el = this.img()?.nativeElement;
    if (!el || !el.naturalWidth) {
      this.unreadable.emit();
      return;
    }
    const size = { w: el.naturalWidth, h: el.naturalHeight };
    this.natural.set(size);
    this.zoom.set(1);
    // Centre the picture in the frame.
    const s = this.scale();
    this.place((FRAME - size.w * s) / 2, (FRAME - size.h * s) / 2);
    this.ready.set(true);
  }

  protected zoomTo(value: number, cx = FRAME / 2, cy = FRAME / 2): void {
    const next = Math.min(MAX_ZOOM, Math.max(1, value));
    const before = this.scale();
    // Keep the point under (cx, cy) still while zooming.
    const px = (cx - this.x()) / before;
    const py = (cy - this.y()) / before;
    this.zoom.set(next);
    const after = this.scale();
    this.place(cx - px * after, cy - py * after);
  }

  protected down(event: PointerEvent): void {
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    this.pinchDistance = this.distance();
  }

  protected move(event: PointerEvent): void {
    const last = this.pointers.get(event.pointerId);
    if (!last) return;
    const point = { x: event.clientX, y: event.clientY };
    this.pointers.set(event.pointerId, point);
    if (this.pointers.size >= 2) {
      const d = this.distance();
      if (this.pinchDistance > 0) {
        const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
        const [a, b] = [...this.pointers.values()];
        this.zoomTo(
          this.zoom() * (d / this.pinchDistance),
          (a.x + b.x) / 2 - rect.left,
          (a.y + b.y) / 2 - rect.top,
        );
      }
      this.pinchDistance = d;
      return;
    }
    this.place(this.x() + point.x - last.x, this.y() + point.y - last.y);
  }

  protected up(event: PointerEvent): void {
    this.pointers.delete(event.pointerId);
    this.pinchDistance = this.distance();
  }

  protected wheel(event: WheelEvent): void {
    event.preventDefault();
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.zoomTo(
      this.zoom() * Math.exp(-event.deltaY / 500),
      event.clientX - rect.left,
      event.clientY - rect.top,
    );
  }

  protected key(event: KeyboardEvent): void {
    const step = 10;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    if (moves[event.key]) {
      const [dx, dy] = moves[event.key];
      this.place(this.x() + dx, this.y() + dy);
    } else if (event.key === '+' || event.key === '=') {
      this.zoomTo(this.zoom() + 0.1);
    } else if (event.key === '-') {
      this.zoomTo(this.zoom() - 0.1);
    } else {
      return;
    }
    event.preventDefault();
  }

  protected confirm(): void {
    const el = this.img()?.nativeElement;
    if (!el) return;
    const s = this.scale();
    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT;
    canvas.height = OUTPUT;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      this.unreadable.emit();
      return;
    }
    ctx.fillStyle = '#fff'; // transparent PNGs would turn black in JPEG
    ctx.fillRect(0, 0, OUTPUT, OUTPUT);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(el, -this.x() / s, -this.y() / s, FRAME / s, FRAME / s, 0, 0, OUTPUT, OUTPUT);
    canvas.toBlob(
      (blob) => (blob ? this.cropped.emit(blob) : this.unreadable.emit()),
      'image/jpeg',
      0.9,
    );
  }

  /** Move the picture, never leaving an empty band inside the frame. */
  private place(x: number, y: number): void {
    const s = this.scale();
    const { w, h } = this.natural();
    this.x.set(Math.min(0, Math.max(FRAME - w * s, x)));
    this.y.set(Math.min(0, Math.max(FRAME - h * s, y)));
  }

  private distance(): number {
    if (this.pointers.size < 2) return 0;
    const [a, b] = [...this.pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
}
