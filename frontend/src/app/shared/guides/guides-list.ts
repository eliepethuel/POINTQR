import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { GUIDES, type Guide, type GuideTopic, TOPICS, TOPICS_FOR } from './guides';

/** Screens an agent may open from a guide (the others are for administrators). */
const AGENT_LINKS = new Set(['/installer', '/app/demandes']);

function normalise(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ');
}

/**
 * The guides centre: search, topics, and short step-by-step guides that open in place.
 * Used in the back-office (« Guides ») and in the agent app (« Aide » tab).
 */
@Component({
  selector: 'pq-guides-list',
  imports: [FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tools">
      <input
        class="pq-input"
        type="search"
        placeholder="Rechercher : pointer, mot de passe, borne…"
        aria-label="Rechercher un guide"
        [ngModel]="query()"
        (ngModelChange)="query.set($event)"
      />
      @if (topics().length > 2) {
        <div class="chips" role="group" aria-label="Rubriques">
          <button type="button" [class.on]="topic() === null" (click)="topic.set(null)">
            Tout
          </button>
          @for (t of topics(); track t.id) {
            <button type="button" [class.on]="topic() === t.id" (click)="topic.set(t.id)">
              {{ t.label }}
            </button>
          }
        </div>
      }
    </div>

    @for (group of groups(); track group.id) {
      <section class="group" [attr.aria-label]="group.label">
        <h2>{{ group.label }}</h2>
        @for (guide of group.guides; track guide.id) {
          <details class="guide" [open]="opened() === guide.id" (toggle)="toggled(guide, $event)">
            <summary>
              <span class="title">{{ guide.title }}</span>
              <span class="summary">{{ guide.summary }}</span>
            </summary>
            <div class="body">
              @if (guide.video && opened() === guide.id) {
                <video
                  class="video"
                  [src]="guide.video"
                  [poster]="guide.poster ?? ''"
                  controls
                  playsinline
                  preload="none"
                  [attr.aria-label]="'Vidéo : ' + guide.title"
                ></video>
              }
              <ol class="steps">
                @for (step of guide.steps; track $index) {
                  <li>{{ step }}</li>
                }
              </ol>
              @if (guide.tips?.length) {
                <ul class="tips">
                  @for (tip of guide.tips; track $index) {
                    <li>{{ tip }}</li>
                  }
                </ul>
              }
              @if (linkOf(guide); as link) {
                <a class="pq-btn pq-btn-sm" [routerLink]="link.path">Ouvrir : {{ link.label }}</a>
              }
            </div>
          </details>
        }
      </section>
    } @empty {
      <p class="empty">
        Aucun guide ne correspond à « {{ query() }} ».
        @if (audience() === 'admin') {
          Écrivez-nous depuis la page <a routerLink="/app/aide">Aide</a>.
        } @else {
          Demandez à votre responsable.
        }
      </p>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 18px;
      min-width: 0;
    }
    .tools {
      display: grid;
      gap: 10px;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .chips button {
      padding: 6px 12px;
      border: 1px solid var(--pq-border);
      border-radius: 999px;
      background: none;
      color: var(--pq-text-muted);
      font: inherit;
      font-size: 0.8125rem;
      cursor: pointer;
    }
    .chips button.on {
      border-color: var(--pq-accent);
      background: color-mix(in srgb, var(--pq-accent) 12%, transparent);
      color: var(--pq-text);
    }
    .group {
      display: grid;
      gap: 8px;
    }
    h2 {
      margin: 6px 0 2px;
      font: 600 0.75rem var(--pq-font-mono);
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--pq-text-muted);
    }
    .guide {
      border: 1px solid var(--pq-border);
      border-radius: 14px;
      background: var(--pq-surface);
    }
    .guide[open] {
      border-color: color-mix(in srgb, var(--pq-accent) 50%, transparent);
    }
    summary {
      display: grid;
      gap: 2px;
      padding: 14px 16px;
      cursor: pointer;
      list-style: none;
    }
    summary::-webkit-details-marker {
      display: none;
    }
    .title {
      font-weight: 600;
    }
    .summary {
      color: var(--pq-text-muted);
      font-size: 0.875rem;
    }
    .body {
      display: grid;
      gap: 12px;
      padding: 0 16px 16px;
    }
    .video {
      justify-self: center;
      width: min(100%, 360px);
      aspect-ratio: 9 / 16;
      max-height: 70svh;
      border-radius: 12px;
      background: #000;
    }
    .steps {
      display: grid;
      gap: 8px;
      margin: 0;
      padding-left: 22px;
    }
    .tips {
      display: grid;
      gap: 6px;
      margin: 0;
      padding: 10px 12px 10px 28px;
      border-radius: 10px;
      background: var(--pq-surface-2);
      color: var(--pq-text-muted);
      font-size: 0.875rem;
    }
    .body .pq-btn {
      justify-self: start;
    }
    .empty {
      color: var(--pq-text-muted);
    }
    .empty a {
      color: var(--pq-accent-text);
    }
  `,
})
export class GuidesList {
  /** Agents see the guides for agents; administrators see every topic. */
  readonly audience = input<'agent' | 'admin'>('admin');

  protected readonly query = signal('');
  protected readonly topic = signal<GuideTopic | null>(null);
  protected readonly opened = signal<string | null>(null);

  protected readonly topics = computed(() => {
    const allowed: readonly GuideTopic[] = TOPICS_FOR[this.audience()];
    return TOPICS.filter((t) => allowed.includes(t.id));
  });

  protected readonly groups = computed(() => {
    const words = normalise(this.query()).split(/\s+/).filter(Boolean);
    const picked = this.topic();
    return this.topics()
      .filter((t) => picked === null || t.id === picked)
      .map((t) => ({
        ...t,
        guides: GUIDES.filter(
          (g) =>
            g.topic === t.id &&
            words.every((w) =>
              normalise([g.title, g.summary, g.keywords ?? '', ...g.steps].join(' ')).includes(w),
            ),
        ),
      }))
      .filter((t) => t.guides.length > 0);
  });

  protected linkOf(guide: Guide): Guide['link'] | null {
    if (!guide.link) return null;
    return this.audience() === 'admin' || AGENT_LINKS.has(guide.link.path) ? guide.link : null;
  }

  protected toggled(guide: Guide, event: Event): void {
    const open = (event.target as HTMLDetailsElement).open;
    if (open) this.opened.set(guide.id);
    else if (this.opened() === guide.id) this.opened.set(null);
  }
}
