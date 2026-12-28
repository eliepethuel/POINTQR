import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { Api } from '../../api/api';
import { platformAnnouncementsAudience } from '../../api/fn/platform/platform-announcements-audience';
import { platformAnnouncementsCreate } from '../../api/fn/platform/platform-announcements-create';
import { platformAnnouncementsList } from '../../api/fn/platform/platform-announcements-list';
import { platformAnnouncementsSend } from '../../api/fn/platform/platform-announcements-send';
import { platformOffersList } from '../../api/fn/platform/platform-offers-list';
import type { Announcement } from '../../api/models/announcement';
import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';
import { Drawer } from '../../shared/ui/drawer';
import { EmptyState } from '../../shared/ui/empty-state';
import { Skeleton } from '../../shared/ui/skeleton';
import { RevealOnScroll } from '../../shared/motion';
import { LucideMegaphone } from '@lucide/angular';
import { PageHeader } from '../../shared/ui/page-header';
import { ToastService } from '../../shared/ui/toast';
import { ConfirmService } from '../../shared/ui/confirm';

const LEVELS: Record<string, string> = {
  info: 'Information',
  maintenance: 'Maintenance',
  update: 'Mise à jour',
  commercial: 'Annonce commerciale',
  billing: 'Rappel de facturation',
  security: 'Alerte de sécurité',
};
const AUDIENCES: Record<string, string> = {
  all: 'Toutes les entreprises',
  free: 'Entreprises gratuites',
  paying: 'Entreprises payantes',
  offer: 'Une offre précise',
  sector: 'Un secteur',
  expiring: 'Abonnement expirant sous 30 jours',
};

/** Communication: write to the companies' administrators, in the app, by e-mail or as a banner. */
@Component({
  selector: 'pq-platform-announcements-page',
  imports: [
    LucideMegaphone,
    RevealOnScroll,
    Skeleton,
    EmptyState,
    Drawer,
    DatePipe,
    FormsModule,
    PageHeader,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-page-header title="Communication & annonces" eyebrow="Console PointQR">
      @if (isAdmin()) {
        <button type="button" class="pq-btn pq-btn-primary" (click)="writing.set(true)">
          Nouvelle annonce
        </button>
      }
    </pq-page-header>

    @if (list.error()) {
      <section class="pq-card">
        <pq-empty-state title="Annonces indisponibles" message="Réessayez dans un instant.">
          <button type="button" class="pq-btn" (click)="list.reload()">Réessayer</button>
        </pq-empty-state>
      </section>
    } @else if (!list.hasValue()) {
      <section class="pq-card"><pq-skeleton [rows]="4" /></section>
    } @else {
      <section class="feed" aria-label="Annonces">
        @for (a of list.value(); track a.id; let i = $index) {
          <article class="pq-card" pqRevealOnScroll [revealIndex]="i">
            <header>
              <span class="pq-tile" aria-hidden="true"
                ><svg lucideMegaphone [size]="18"></svg
              ></span>
              <div class="about">
                <h2>{{ a.title }}</h2>
                <p class="muted">
                  {{ level(a.level) }} · {{ audienceLabel(a) }} · {{ channels(a) }}
                </p>
              </div>
              @if (a.sent_at) {
                <span class="pq-badge pq-badge-success">Envoyée</span>
              } @else {
                <span class="pq-badge pq-badge-pending">Brouillon</span>
              }
            </header>
            <p class="body">{{ a.body }}</p>
            <footer>
              @if (a.sent_at) {
                <p class="muted">
                  {{ a.sent_at | date: 'dd/MM/yyyy HH:mm' }} ·
                  {{ a.companies_reached }} entreprise(s) · {{ a.recipients }} destinataire(s)
                </p>
              } @else if (isAdmin()) {
                <button
                  type="button"
                  class="pq-btn pq-btn-sm pq-btn-primary"
                  [disabled]="busy()"
                  (click)="send(a)"
                >
                  Envoyer
                </button>
              }
            </footer>
          </article>
        } @empty {
          <div class="pq-card">
            <pq-empty-state
              title="Aucune annonce"
              message="Prévenez toutes les entreprises, une offre ou un secteur, dans l'application ou par e-mail."
            />
          </div>
        }
      </section>
    }

    <pq-drawer [open]="writing()" title="Nouvelle annonce" (closed)="writing.set(false)">
      <form class="form" (ngSubmit)="create()">
        <div class="grid">
          <label class="pq-field">
            <span class="pq-label">Titre</span>
            <input
              class="pq-input"
              name="title"
              required
              maxlength="200"
              [(ngModel)]="draft.title"
            />
          </label>
          <label class="pq-field">
            <span class="pq-label">Type</span>
            <select class="pq-select" name="level" [(ngModel)]="draft.level">
              @for (l of levels; track l[0]) {
                <option [value]="l[0]">{{ l[1] }}</option>
              }
            </select>
          </label>
        </div>
        <label class="pq-field">
          <span class="pq-label">Message</span>
          <textarea
            class="pq-textarea"
            name="body"
            rows="4"
            required
            [(ngModel)]="draft.body"
          ></textarea>
        </label>
        <div class="grid">
          <label class="pq-field">
            <span class="pq-label">Destinataires</span>
            <select
              class="pq-select"
              name="audience"
              [ngModel]="audience()"
              (ngModelChange)="audience.set($event)"
            >
              @for (a of audiences; track a[0]) {
                <option [value]="a[0]">{{ a[1] }}</option>
              }
            </select>
          </label>
          @if (audience() === 'offer') {
            <label class="pq-field">
              <span class="pq-label">Offre</span>
              <select
                class="pq-select"
                name="value"
                [ngModel]="value()"
                (ngModelChange)="value.set($event)"
              >
                @for (o of (offers.hasValue() ? offers.value() : undefined) ?? []; track o.code) {
                  <option [value]="o.code">{{ o.name }}</option>
                }
              </select>
            </label>
          } @else if (audience() === 'sector') {
            <label class="pq-field">
              <span class="pq-label">Secteur</span>
              <input
                class="pq-input"
                name="value"
                [ngModel]="value()"
                (ngModelChange)="value.set($event)"
              />
            </label>
          }
        </div>
        <div class="checks">
          <label
            ><input type="checkbox" name="in_app" [(ngModel)]="draft.in_app" /> Dans
            l'application</label
          >
          <label
            ><input type="checkbox" name="by_email" [(ngModel)]="draft.by_email" /> Par
            e-mail</label
          >
          <label
            ><input type="checkbox" name="banner" [(ngModel)]="draft.banner" /> Bandeau 7
            jours</label
          >
        </div>
        <p class="muted">
          {{ reach() === null ? '…' : reach() + ' entreprise(s)' }} recevront cette annonce (leurs
          administrateurs). Les annonces commerciales doivent respecter les préférences des
          destinataires.
        </p>
        <button
          type="submit"
          class="pq-btn pq-btn-primary"
          [disabled]="busy() || !draft.title.trim() || !draft.body.trim()"
        >
          Enregistrer le brouillon
        </button>
      </form>
    </pq-drawer>
  `,
  styles: `
    :host {
      --pq-head-gap: 4px;
      display: grid;
      gap: 16px;
    }
    .form {
      display: grid;
      gap: 12px;
    }
    h2 {
      margin: 0;
      font: 600 1.05rem var(--pq-font-display);
    }
    .feed {
      display: grid;
      gap: 14px;
      max-width: 900px;
    }
    article header {
      display: flex;
      align-items: flex-start;
      gap: 14px;
    }
    .about {
      flex: 1;
      min-width: 0;
    }
    .body {
      margin: 14px 0;
      line-height: 1.6;
      white-space: pre-line;
      overflow-wrap: anywhere;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 12px;
    }
    .checks {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      font-size: 0.875rem;
    }
    .checks label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .muted {
      color: var(--pq-text-muted);
      margin: 0;
      font-size: 0.8125rem;
    }
  `,
})
export class PlatformAnnouncementsPage {
  private readonly confirm = inject(ConfirmService);
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  private readonly session = inject(Session);
  protected readonly levels = Object.entries(LEVELS);
  protected readonly audiences = Object.entries(AUDIENCES);
  protected readonly isAdmin = computed(() => this.session.platformRole() === 'superadmin');
  protected readonly busy = signal(false);
  protected readonly writing = signal(false);
  protected readonly audience = signal('all');
  protected readonly value = signal('');
  protected readonly reach = signal<number | null>(null);
  protected draft = this.empty();
  protected readonly list = resource({
    loader: async () => {
      const res = (await this.api.invoke(platformAnnouncementsList, {})) as unknown;
      return (
        Array.isArray(res) ? res : ((res as { results?: Announcement[] }).results ?? [])
      ) as Announcement[];
    },
  });
  protected readonly offers = resource({
    loader: () => (this.isAdmin() ? this.api.invoke(platformOffersList) : Promise.resolve([])),
  });

  constructor() {
    effect(() => {
      const audience = this.audience();
      const value = this.value();
      if (!this.isAdmin()) return;
      this.reach.set(null);
      void this.api
        .invoke(platformAnnouncementsAudience, { audience, value: value || undefined })
        .then((r) => this.reach.set(r.companies))
        .catch(() => this.reach.set(0));
    });
  }

  protected level(key: string | undefined): string {
    return LEVELS[key ?? ''] ?? key ?? '';
  }
  protected audienceLabel(a: Announcement): string {
    const label = AUDIENCES[a.audience ?? 'all'] ?? a.audience;
    return a.audience_value ? `${label} : ${a.audience_value}` : (label ?? '');
  }
  protected channels(a: Announcement): string {
    return (
      [a.in_app ? 'Application' : '', a.by_email ? 'E-mail' : '', a.banner ? 'Bandeau' : '']
        .filter(Boolean)
        .join(', ') || '—'
    );
  }

  protected async create(): Promise<void> {
    await this.run(async () => {
      await this.api.invoke(platformAnnouncementsCreate, {
        body: {
          ...this.draft,
          audience: this.audience() as never,
          audience_value: this.value(),
          level: this.draft.level as never,
        },
      });
      this.draft = this.empty();
      this.writing.set(false);
      this.toast.success('Brouillon enregistré : relisez-le puis envoyez-le.');
    });
  }

  protected async send(a: Announcement): Promise<void> {
    if (
      !(await this.confirm.ask({
        title: `Envoyer « ${a.title} » maintenant ?`,
        message: "L'envoi est définitif.",
        action: 'Envoyer',
      }))
    )
      return;
    await this.run(async () => {
      const sent = await this.api.invoke(platformAnnouncementsSend, { id: a.id });
      this.toast.success(`Envoyée à ${sent.recipients} administrateur(s).`);
    });
  }

  private empty() {
    return { title: '', body: '', level: 'info', in_app: true, by_email: false, banner: false };
  }

  private async run(work: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await work();
      this.list.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
