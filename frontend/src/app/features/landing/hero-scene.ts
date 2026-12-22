import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { LucideCheck, LucidePause, LucidePlay } from '@lucide/angular';

import { QrCanvas } from '../../kiosk/qr-canvas';
import { MotionService } from '../../shared/motion';

type Phase = 'rest' | 'aim' | 'read' | 'done';

interface Arrival {
  readonly name: string;
  readonly time: string;
  readonly status: string;
  readonly late?: boolean;
}

/** Example day, start at 7:30 with 10 minutes of tolerance. */
const FIRST: Arrival = { name: 'Aya Kouassi', time: '07:24', status: 'À l’heure' };
const ARRIVALS: readonly Arrival[] = [
  FIRST,
  { name: 'Koffi Yao', time: '07:28', status: 'À l’heure' },
  { name: 'Serge N’Guessan', time: '07:29', status: 'À l’heure' },
  { name: 'Mariam Traoré', time: '07:46', status: 'Retard de 16 min', late: true },
];
/** One arrival per QR: the code changes every 10 seconds, like on a real kiosk. */
const TIMELINE: readonly (readonly [Phase, number])[] = [
  ['rest', 0],
  ['aim', 1400],
  ['read', 2700],
  ['done', 3150],
];
const CYCLE_MS = 10_000;
const TEAM = 12;
const ALREADY_HERE = 7;

/**
 * The product in one gesture: a phone comes to the kiosk, its frame closes on the code, the
 * arrival is confirmed and one more module lights up on the team's board. Plays only while it is
 * on screen, can be paused, and is a still picture when motion is reduced.
 */
@Component({
  selector: 'pq-hero-scene',
  imports: [QrCanvas, LucideCheck, LucidePause, LucidePlay],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="scene" [attr.data-phase]="phase()" aria-hidden="true">
      <div class="kiosk">
        <p class="label">Accueil — Siège</p>
        <pq-qr-canvas [value]="qr()" [pixelSize]="8" label="Exemple de QR de pointage" />
        <p class="hint">Scannez pour pointer</p>
      </div>

      <div class="board">
        <p>
          <strong>{{ here() }}</strong> présents sur {{ team.length }}
        </p>
        <div class="modules">
          @for (state of modules(); track $index) {
            <span [attr.data-state]="state"></span>
          }
        </div>
      </div>

      <div class="phone">
        <div class="screen">
          <div class="finder">
            <pq-qr-canvas [value]="qr()" [pixelSize]="3" label="" />
            <i></i><i></i><i></i><i></i>
          </div>
          <div class="result" [class.late]="person().late">
            <span class="ok"><svg lucideCheck [size]="26" [strokeWidth]="3"></svg></span>
            <b>{{ person().time }}</b>
            <span>{{ person().name }}</span>
            <small>{{ person().status }}</small>
          </div>
        </div>
      </div>
    </div>
    @if (!motion.reduced()) {
      <button
        type="button"
        class="toggle"
        [attr.aria-label]="paused() ? 'Reprendre l’animation' : 'Mettre l’animation en pause'"
        (click)="toggle()"
      >
        @if (paused()) {
          <svg lucidePlay [size]="16" aria-hidden="true"></svg>
        } @else {
          <svg lucidePause [size]="16" aria-hidden="true"></svg>
        }
      </button>
    }
  `,
  styleUrl: './hero-scene.css',
})
export class HeroScene {
  protected readonly motion = inject(MotionService);
  protected readonly team = Array.from({ length: TEAM });

  private readonly turn = signal(0);
  protected readonly phase = signal<Phase>('rest');
  protected readonly paused = signal(false);

  protected readonly person = computed(() => ARRIVALS[this.turn() % ARRIVALS.length] ?? FIRST);
  protected readonly qr = computed(() => `PQR1.pointqr.demo.${this.turn()}`);
  /** The board starts again after the last arrival of the example. */
  private readonly arrived = computed(() => {
    const before = this.turn() % ARRIVALS.length;
    return ARRIVALS.slice(0, before + (this.phase() === 'done' ? 1 : 0));
  });
  protected readonly here = computed(() => ALREADY_HERE + this.arrived().length);
  protected readonly modules = computed(() =>
    this.team.map((_, i) => {
      if (i < ALREADY_HERE) return 'ontime';
      const person = this.arrived()[i - ALREADY_HERE];
      return person ? (person.late ? 'late' : 'ontime') : 'waiting';
    }),
  );

  private timers: ReturnType<typeof setTimeout>[] = [];
  private visible = false;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (this.motion.reduced() || typeof IntersectionObserver === 'undefined') {
        this.phase.set('done');
        return;
      }
      const observer = new IntersectionObserver(([entry]) => {
        this.visible = !!entry?.isIntersecting;
        this.run();
      });
      observer.observe(host);
      destroyRef.onDestroy(() => observer.disconnect());
    });
    destroyRef.onDestroy(() => this.stop());
  }

  protected toggle(): void {
    this.paused.update((p) => !p);
    this.run();
  }

  private stop(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  private run(): void {
    this.stop();
    if (!this.visible || this.paused()) return;
    // Taken up again after a pause: straight to the next arrival, never twice the same one.
    if (this.phase() === 'done') this.turn.update((n) => n + 1);
    this.play();
  }

  private play(): void {
    this.timers = TIMELINE.map(([phase, at]) => setTimeout(() => this.phase.set(phase), at));
    this.timers.push(
      setTimeout(() => {
        this.turn.update((n) => n + 1);
        this.stop();
        this.play();
      }, CYCLE_MS),
    );
  }
}
