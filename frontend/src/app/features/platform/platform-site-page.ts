import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { Api } from '../../api/api';
import { platformSiteContentList } from '../../api/fn/platform/platform-site-content-list';
import { platformSiteContentPublish } from '../../api/fn/platform/platform-site-content-publish';
import { platformSiteContentSave } from '../../api/fn/platform/platform-site-content-save';
import type { SiteContent } from '../../api/models/site-content';
import { problemMessage } from '../../core/http/problem';
import { EmptyState } from '../../shared/ui/empty-state';
import { Skeleton } from '../../shared/ui/skeleton';
import { RevealOnScroll } from '../../shared/motion';
import { PageHeader } from '../../shared/ui/page-header';
import { ToastService } from '../../shared/ui/toast';

interface Draft {
  hero: { title: string; subtitle: string };
  notice: { text: string };
  contact: { email: string; phone: string; whatsapp: string; address: string };
  faq: { items: { q: string; a: string }[] };
  testimonials: { items: { name: string; role: string; text: string }[] };
}
type Key = keyof Draft;
const LABELS: Record<Key, string> = {
  hero: "Accroche de la page d'accueil",
  notice: 'Bandeau d’information',
  contact: 'Coordonnées',
  faq: 'Questions fréquentes',
  testimonials: 'Témoignages validés',
};

/** Public site (CMS): each block is edited as a draft, then published when it is ready. */
@Component({
  selector: 'pq-platform-site-page',
  imports: [RevealOnScroll, Skeleton, EmptyState, DatePipe, FormsModule, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-page-header title="Site public" eyebrow="Console PointQR">
      <a class="pq-btn" href="/" target="_blank" rel="noopener">Voir le site</a>
    </pq-page-header>
    <p class="muted">
      Modifiez un bloc puis « Enregistrer le brouillon » : rien ne change pour les visiteurs tant
      que vous n'avez pas cliqué sur « Publier ». Un bloc vide garde le texte d'origine. Les tarifs
      viennent du catalogue des offres.
    </p>

    @if (state.error() && !state.hasValue()) {
      <section class="pq-card">
        <pq-empty-state title="Contenu indisponible" message="Réessayez dans un instant.">
          <button type="button" class="pq-btn" (click)="state.reload()">Réessayer</button>
        </pq-empty-state>
      </section>
    } @else if (!state.hasValue()) {
      <section class="pq-card"><pq-skeleton [rows]="6" /></section>
    } @else {
      @let st = state.value();
      @for (key of keys; track key) {
        <section class="pq-card block" pqRevealOnScroll>
          <header>
            <h2>{{ label(key) }}</h2>
            @if (st[key]?.has_unpublished_changes) {
              <span class="pq-badge pq-badge-pending">Brouillon non publié</span>
            } @else if (st[key]?.published_at) {
              <span class="pq-badge pq-badge-success"
                >Publié le {{ st[key]?.published_at | date: 'dd/MM/yyyy HH:mm' }}</span
              >
            }
          </header>

          @switch (key) {
            @case ('hero') {
              <label class="pq-field"
                ><span class="pq-label">Titre (vide = « Le pointage qui ne ment pas. »)</span>
                <input class="pq-input" [(ngModel)]="draft.hero.title" [name]="key + 't'"
              /></label>
              <label class="pq-field"
                ><span class="pq-label">Texte d'introduction</span>
                <textarea
                  class="pq-textarea"
                  rows="3"
                  [(ngModel)]="draft.hero.subtitle"
                  [name]="key + 's'"
                ></textarea>
              </label>
            }
            @case ('notice') {
              <label class="pq-field"
                ><span class="pq-label">Message en haut du site (vide = aucun)</span>
                <input class="pq-input" [(ngModel)]="draft.notice.text" [name]="key"
              /></label>
            }
            @case ('contact') {
              <div class="grid">
                <label class="pq-field"
                  ><span class="pq-label">E-mail</span
                  ><input class="pq-input" [(ngModel)]="draft.contact.email" name="ce"
                /></label>
                <label class="pq-field"
                  ><span class="pq-label">Téléphone</span
                  ><input class="pq-input" [(ngModel)]="draft.contact.phone" name="cp"
                /></label>
                <label class="pq-field"
                  ><span class="pq-label">WhatsApp</span
                  ><input class="pq-input" [(ngModel)]="draft.contact.whatsapp" name="cw"
                /></label>
                <label class="pq-field"
                  ><span class="pq-label">Adresse</span
                  ><input class="pq-input" [(ngModel)]="draft.contact.address" name="ca"
                /></label>
              </div>
            }
            @case ('faq') {
              @for (item of draft.faq.items; track $index; let i = $index) {
                <div class="pair">
                  <input
                    class="pq-input"
                    placeholder="Question"
                    [(ngModel)]="item.q"
                    [name]="'fq' + i"
                  />
                  <textarea
                    class="pq-textarea"
                    rows="2"
                    placeholder="Réponse"
                    [(ngModel)]="item.a"
                    [name]="'fa' + i"
                  ></textarea>
                  <button
                    type="button"
                    class="pq-btn pq-btn-ghost pq-btn-sm"
                    (click)="draft.faq.items.splice(i, 1)"
                  >
                    Retirer
                  </button>
                </div>
              }
              <button
                type="button"
                class="pq-btn pq-btn-sm add"
                (click)="draft.faq.items.push({ q: '', a: '' })"
              >
                Ajouter une question
              </button>
            }
            @case ('testimonials') {
              @for (item of draft.testimonials.items; track $index; let i = $index) {
                <div class="pair">
                  <div class="grid">
                    <input
                      class="pq-input"
                      placeholder="Nom"
                      [(ngModel)]="item.name"
                      [name]="'tn' + i"
                    />
                    <input
                      class="pq-input"
                      placeholder="Fonction, entreprise"
                      [(ngModel)]="item.role"
                      [name]="'tr' + i"
                    />
                  </div>
                  <textarea
                    class="pq-textarea"
                    rows="2"
                    placeholder="Témoignage (avec l'accord de la personne)"
                    [(ngModel)]="item.text"
                    [name]="'tt' + i"
                  ></textarea>
                  <button
                    type="button"
                    class="pq-btn pq-btn-ghost pq-btn-sm"
                    (click)="draft.testimonials.items.splice(i, 1)"
                  >
                    Retirer
                  </button>
                </div>
              }
              <button
                type="button"
                class="pq-btn pq-btn-sm add"
                (click)="draft.testimonials.items.push({ name: '', role: '', text: '' })"
              >
                Ajouter un témoignage
              </button>
            }
          }

          <footer>
            <button type="button" class="pq-btn" [disabled]="busy()" (click)="save(key)">
              Enregistrer le brouillon
            </button>
            <button
              type="button"
              class="pq-btn pq-btn-primary"
              [disabled]="busy()"
              (click)="publish(key)"
            >
              Publier
            </button>
          </footer>
        </section>
      }
    }
  `,
  styles: `
    :host {
      --pq-head-gap: 4px;
      display: grid;
      gap: 16px;
    }
    .muted {
      color: var(--pq-text-muted);
      font-size: 0.875rem;
      margin: 0;
    }
    .block {
      display: grid;
      gap: 14px;
      max-width: 980px;
    }
    header,
    footer {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    header h2 {
      margin: 0;
      margin-right: auto;
      font: 600 1.05rem var(--pq-font-display);
    }
    footer {
      justify-content: flex-end;
      padding-top: 14px;
      border-top: 1px solid var(--pq-border);
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 10px;
    }
    .pair {
      display: grid;
      gap: 6px;
      padding: 14px;
      border: 1px solid var(--pq-border);
      border-radius: var(--pq-radius);
      background: var(--pq-card-quiet);
    }
    .pair button {
      justify-self: end;
    }
    .add {
      justify-self: start;
    }
  `,
})
export class PlatformSitePage {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  protected readonly keys: Key[] = ['hero', 'notice', 'faq', 'testimonials', 'contact'];
  protected readonly busy = signal(false);
  protected draft: Draft = empty();
  protected readonly state = resource({
    loader: async () => {
      const rows = (await this.api.invoke(platformSiteContentList, {})) as unknown;
      const list = (
        Array.isArray(rows) ? rows : ((rows as { results?: SiteContent[] }).results ?? [])
      ) as SiteContent[];
      const byKey = Object.fromEntries(list.map((r) => [r.key, r])) as Partial<
        Record<Key, SiteContent>
      >;
      const base = empty();
      for (const key of this.keys) {
        const d = byKey[key]?.draft as Record<string, unknown> | undefined;
        if (d && Object.keys(d).length)
          (base as unknown as Record<string, unknown>)[key] = { ...base[key], ...d };
      }
      this.draft = base;
      return byKey;
    },
  });

  protected label(key: Key): string {
    return LABELS[key];
  }

  protected async save(key: Key): Promise<void> {
    await this.run(async () => {
      await this.api.invoke(platformSiteContentSave, { key, body: { draft: this.draft[key] } });
      this.toast.success('Brouillon enregistré.');
    });
  }

  protected async publish(key: Key): Promise<void> {
    await this.run(async () => {
      await this.api.invoke(platformSiteContentSave, { key, body: { draft: this.draft[key] } });
      await this.api.invoke(platformSiteContentPublish, { key });
      this.toast.success('Publié : visible sur le site.');
    });
  }

  private async run(work: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await work();
      this.state.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}

function empty(): Draft {
  return {
    hero: { title: '', subtitle: '' },
    notice: { text: '' },
    contact: { email: '', phone: '', whatsapp: '', address: '' },
    faq: { items: [] },
    testimonials: { items: [] },
  };
}
