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

import { MotionService } from '../../shared/motion';
import { MOMENTS, TEAM_SIZE, clockText, minuteAt, momentAt, teamAt } from './day';

/** When motion is reduced: the picture at 9:00, when every state can be seen. */
const STILL = 0.62;

/**
 * « Une journée avec PointQR »: the visitor's scroll is the clock. The stage stays in place while
 * the team arrives, module by module. The five moments are a plain list for screen readers and
 * when motion is reduced.
 */
@Component({
  selector: 'pq-day-story',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="story" [class.still]="motion.reduced()" aria-labelledby="day-title">
      <div class="stage">
        <div class="words">
          <h2 id="day-title">Une journée avec PointQR</h2>
          <ol>
            @for (m of moments; track m.title; let i = $index) {
              <li [class.on]="i === current()" [class.past]="i < current()">
                <span class="when">{{ m.time }}</span>
                <h3>{{ m.title }}</h3>
                <p>{{ m.text }}</p>
              </li>
            }
          </ol>
        </div>
        <div class="picture" aria-hidden="true">
          <div class="sky">
            <span class="sun" [style.transform]="sun()"></span>
          </div>
          <p class="clock">{{ clock() }}</p>
          <div class="team">
            @for (state of team(); track $index) {
              <span [attr.data-state]="state"></span>
            }
          </div>
          <dl>
            <div class="here">
              <dt>Présents</dt>
              <dd>{{ counts().here }}</dd>
            </div>
            <div class="late">
              <dt>En retard</dt>
              <dd>{{ counts().late }}</dd>
            </div>
            <div class="absent">
              <dt>Absents</dt>
              <dd>{{ counts().absent }}</dd>
            </div>
          </dl>
          <p class="note">
            Exemple pour une équipe de {{ size }} personnes, début à 7&nbsp;h&nbsp;30.
          </p>
        </div>
      </div>
    </section>
  `,
  styleUrl: './day-story.css',
})
export class DayStory {
  protected readonly motion = inject(MotionService);
  protected readonly moments = MOMENTS;
  protected readonly size = TEAM_SIZE;

  private readonly scrolled = signal(0);
  private readonly progress = computed(() => (this.motion.reduced() ? STILL : this.scrolled()));
  private readonly minute = computed(() => minuteAt(this.progress()));
  protected readonly current = computed(() => momentAt(this.progress()));
  protected readonly clock = computed(() => clockText(this.minute()));
  protected readonly team = computed(() => teamAt(this.minute()));
  protected readonly counts = computed(() => {
    const team = this.team();
    const n = (state: string) => team.filter((s) => s === state).length;
    return { here: n('ontime') + n('late'), late: n('late'), absent: n('absent') };
  });
  /** The module of the sun rises and sets along its arc. */
  protected readonly sun = computed(() => {
    const angle = Math.PI * (1 - this.progress());
    const x = (Math.cos(angle) + 1) * 50;
    return `translate(${x.toFixed(1)}cqi, ${(-Math.sin(angle) * 100).toFixed(1)}cqb)`;
  });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      let frame = 0;
      const measure = () => {
        frame = 0;
        const box = host.getBoundingClientRect();
        const track = box.height - window.innerHeight;
        const p = track > 0 ? Math.min(1, Math.max(0, -box.top / track)) : 0;
        this.scrolled.set(Math.round(p * 400) / 400);
      };
      const onScroll = () => (frame ||= requestAnimationFrame(measure));
      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('resize', onScroll, { passive: true });
      measure();
      destroyRef.onDestroy(() => {
        cancelAnimationFrame(frame);
        window.removeEventListener('scroll', onScroll);
        window.removeEventListener('resize', onScroll);
      });
    });
  }
}
