import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { Api } from '../../api/api';
import { platformOffersList } from '../../api/fn/platform/platform-offers-list';
import { platformPartnersCreate } from '../../api/fn/platform/platform-partners-create';
import { platformPartnersList } from '../../api/fn/platform/platform-partners-list';
import { platformPartnersPartialUpdate } from '../../api/fn/platform/platform-partners-partial-update';
import { platformPromoCodesCreate } from '../../api/fn/platform/platform-promo-codes-create';
import { platformPromoCodesList } from '../../api/fn/platform/platform-promo-codes-list';
import { platformPromoCodesPartialUpdate } from '../../api/fn/platform/platform-promo-codes-partial-update';
import type { Partner } from '../../api/models/partner';
import type { PromoCode } from '../../api/models/promo-code';
import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';
import { Drawer } from '../../shared/ui/drawer';
import { EmptyState } from '../../shared/ui/empty-state';
import { PageHeader } from '../../shared/ui/page-header';
import { ToastService } from '../../shared/ui/toast';
import { ResponsiveTable } from '../../shared/ui/responsive-table';

function rows<T>(value: unknown): T[] {
  return (
    Array.isArray(value) ? value : ((value as { results?: T[] } | null)?.results ?? [])
  ) as T[];
}

/** Promo codes on subscriptions and the partners who bring clients (commission). */
@Component({
  selector: 'pq-platform-promotions-page',
  imports: [EmptyState, Drawer, ResponsiveTable, DatePipe, FormsModule, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-page-header title="Promotions & partenaires" eyebrow="Console PointQR · Commercial" />

    <section class="pq-card wrap">
      <div class="head">
        <h2>Codes promotionnels</h2>
        @if (isAdmin()) {
          <button
            type="button"
            class="pq-btn pq-btn-primary pq-btn-sm"
            (click)="addingCode.set(true)"
          >
            Nouveau code
          </button>
        }
      </div>
      <table class="pq-table">
        <thead>
          <tr>
            <th>Code</th>
            <th>Remise</th>
            <th>Validité</th>
            <th>Utilisations</th>
            <th>Offres</th>
            <th>Partenaire</th>
            <th>État</th>
          </tr>
        </thead>
        <tbody>
          @for (c of codeRows(); track c.id) {
            <tr>
              <td class="pq-mono">
                <strong>{{ c.code }}</strong><small class="muted block">{{ c.description }}</small>
              </td>
              <td>
                <span class="pq-badge pq-badge-accent">−{{ c.percent }} %</span>
              </td>
              <td>
                {{ c.valid_from ? (c.valid_from | date: 'dd/MM/yy') : '…' }} →
                {{ c.valid_until ? (c.valid_until | date: 'dd/MM/yy') : '…' }}
              </td>
              <td>
                {{ c.uses }}{{ c.max_uses ? ' / ' + c.max_uses : '' }}
                @if (c.max_uses) {
                  <span class="pq-meter" aria-hidden="true"
                    ><span [style.transform]="'scaleX(' + used(c.uses, c.max_uses) + ')'"></span
                  ></span>
                }
              </td>
              <td>{{ (c.offers ?? []).join(', ') || 'Toutes' }}</td>
              <td>{{ c.partner_name || '—' }}</td>
              <td>
                @if (isAdmin()) {
                  <button type="button" class="pq-btn pq-btn-sm" (click)="toggleCode(c)">
                    {{ c.is_active ? 'Désactiver' : 'Activer' }}
                  </button>
                } @else {
                  {{ c.is_active ? 'Actif' : 'Inactif' }}
                }
              </td>
            </tr>
          } @empty {
            <tr>
              <td colspan="7">
                <pq-empty-state
                  title="Aucun code"
                  message="Créez un code pour une campagne ou un partenaire."
                />
              </td>
            </tr>
          }
        </tbody>
      </table>
      <p class="muted">
        Un code s'applique aux abonnements ; il ne se cumule pas avec la remise pionnière (la
        meilleure des deux est retenue).
      </p>
    </section>

    <section class="pq-card wrap">
      <div class="head">
        <h2>Partenaires</h2>
        @if (isAdmin()) {
          <button
            type="button"
            class="pq-btn pq-btn-primary pq-btn-sm"
            (click)="addingPartner.set(true)"
          >
            Nouveau partenaire
          </button>
        }
      </div>
      <table class="pq-table">
        <thead>
          <tr>
            <th>Partenaire</th>
            <th>Contact</th>
            <th>Commission</th>
            <th>État</th>
          </tr>
        </thead>
        <tbody>
          @for (p of partnerRows(); track p.id) {
            <tr>
              <td>
                <strong>{{ p.name }}</strong>
              </td>
              <td>
                {{ p.contact_name }}<small class="muted block">{{ p.email }} {{ p.phone }}</small>
              </td>
              <td>{{ p.commission_percent }} %</td>
              <td>
                @if (isAdmin()) {
                  <button type="button" class="pq-btn pq-btn-sm" (click)="togglePartner(p)">
                    {{ p.is_active ? 'Désactiver' : 'Activer' }}
                  </button>
                } @else {
                  {{ p.is_active ? 'Actif' : 'Inactif' }}
                }
              </td>
            </tr>
          } @empty {
            <tr>
              <td colspan="4">
                <pq-empty-state
                  title="Aucun partenaire"
                  message="Un partenaire apporte des clients et reçoit une commission."
                />
              </td>
            </tr>
          }
        </tbody>
      </table>
      <p class="muted">
        La commission due à chaque partenaire est calculée dans « Statistiques & analyses ».
      </p>
    </section>

    <pq-drawer [open]="addingCode()" title="Nouveau code" (closed)="addingCode.set(false)">
      <form class="inline" (ngSubmit)="createCode()">
        <label class="pq-field"
          ><span class="pq-label">Code</span>
          <input
            class="pq-input code"
            name="code"
            placeholder="CODE-2027"
            required
            [(ngModel)]="code.code"
        /></label>
        <label class="pq-field"
          ><span class="pq-label">Remise (%)</span>
          <input
            class="pq-input"
            name="percent"
            type="number"
            min="1"
            max="100"
            required
            [(ngModel)]="code.percent"
        /></label>
        <label class="pq-field wide"
          ><span class="pq-label">Description (facultatif)</span>
          <input class="pq-input" name="description" [(ngModel)]="code.description"
        /></label>
        <label class="pq-field"
          ><span class="pq-label">Valable du</span>
          <input class="pq-input" type="date" name="from" [(ngModel)]="code.valid_from"
        /></label>
        <label class="pq-field"
          ><span class="pq-label">au</span>
          <input class="pq-input" type="date" name="until" [(ngModel)]="code.valid_until"
        /></label>
        <label class="pq-field"
          ><span class="pq-label">Utilisations max.</span>
          <input
            class="pq-input"
            name="max"
            type="number"
            min="1"
            placeholder="Sans limite"
            [(ngModel)]="code.max_uses"
        /></label>
        <label class="pq-field"
          ><span class="pq-label">Offre</span>
          <select class="pq-select" name="offer" [(ngModel)]="code.offer">
            <option value="">Toutes les offres</option>
            @for (o of (offers.hasValue() ? offers.value() : undefined) ?? []; track o.code) {
              @if (!o.is_free) {
                <option [value]="o.code">{{ o.name }}</option>
              }
            }
          </select></label
        >
        <label class="pq-field"
          ><span class="pq-label">Partenaire</span>
          <select class="pq-select" name="partner" [(ngModel)]="code.partner">
            <option value="">Sans partenaire</option>
            @for (p of partnerRows(); track p.id) {
              <option [value]="p.id">{{ p.name }}</option>
            }
          </select></label
        >
        <button type="submit" class="pq-btn pq-btn-primary" [disabled]="busy()">Créer</button>
      </form>
    </pq-drawer>
    <pq-drawer
      [open]="addingPartner()"
      title="Nouveau partenaire"
      (closed)="addingPartner.set(false)"
    >
      <form class="inline" (ngSubmit)="createPartner()">
        <label class="pq-field wide"
          ><span class="pq-label">Nom du partenaire</span>
          <input class="pq-input" name="name" required [(ngModel)]="partner.name"
        /></label>
        <label class="pq-field"
          ><span class="pq-label">Contact</span>
          <input class="pq-input" name="contact" [(ngModel)]="partner.contact_name"
        /></label>
        <label class="pq-field"
          ><span class="pq-label">E-mail</span>
          <input class="pq-input" name="email" type="email" [(ngModel)]="partner.email"
        /></label>
        <label class="pq-field"
          ><span class="pq-label">Téléphone</span>
          <input class="pq-input" name="phone" type="tel" [(ngModel)]="partner.phone"
        /></label>
        <label class="pq-field"
          ><span class="pq-label">Commission (%)</span>
          <input
            class="pq-input"
            name="commission"
            type="number"
            min="0"
            max="100"
            step="0.5"
            [(ngModel)]="partner.commission_percent"
        /></label>
        <button
          type="submit"
          class="pq-btn pq-btn-primary"
          [disabled]="busy() || !partner.name.trim()"
        >
          Ajouter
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
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 14px;
    }
    td .pq-meter {
      display: block;
      width: 90px;
      height: 5px;
      margin-top: 6px;
    }
    h2 {
      margin: 0;
      font: 600 1.05rem var(--pq-font-display);
    }
    .wrap {
      overflow-x: auto;
    }
    .wrap table {
      font-size: 0.875rem;
    }
    .inline {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 170px), 1fr));
      gap: 12px;
      align-items: end;
    }
    .inline .wide,
    .inline .pq-btn {
      grid-column: 1 / -1;
    }
    .inline .code {
      text-transform: uppercase;
    }
    .muted {
      color: var(--pq-text-muted);
      font-size: 0.8125rem;
    }
    p.muted {
      margin: 10px 0 0;
    }
    .block {
      display: block;
    }
  `,
})
export class PlatformPromotionsPage {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  private readonly session = inject(Session);
  protected readonly isAdmin = computed(() => this.session.platformRole() === 'superadmin');
  protected readonly busy = signal(false);
  protected readonly addingCode = signal(false);
  protected readonly addingPartner = signal(false);
  protected used(uses: number, max: number): number {
    return Math.min(1, uses / max);
  }
  protected readonly codes = resource({
    loader: () => this.api.invoke(platformPromoCodesList, {}),
  });
  protected readonly partners = resource({
    loader: () => this.api.invoke(platformPartnersList, {}),
  });
  protected readonly offers = resource({
    loader: () => (this.isAdmin() ? this.api.invoke(platformOffersList) : Promise.resolve([])),
  });
  protected readonly codeRows = computed(() =>
    rows<PromoCode>(this.codes.hasValue() ? this.codes.value() : undefined),
  );
  protected readonly partnerRows = computed(() =>
    rows<Partner>(this.partners.hasValue() ? this.partners.value() : undefined),
  );
  protected code = this.emptyCode();
  protected partner = this.emptyPartner();

  protected async createCode(): Promise<void> {
    await this.run(async () => {
      const c = this.code;
      await this.api.invoke(platformPromoCodesCreate, {
        body: {
          code: c.code,
          percent: Number(c.percent),
          description: c.description,
          valid_from: c.valid_from || null,
          valid_until: c.valid_until || null,
          max_uses: c.max_uses ? Number(c.max_uses) : null,
          offers: c.offer ? [c.offer] : [],
          partner: c.partner || null,
        },
      });
      this.code = this.emptyCode();
      this.codes.reload();
      this.addingCode.set(false);
      this.toast.success('Code créé.');
    });
  }

  protected async toggleCode(c: PromoCode): Promise<void> {
    await this.run(async () => {
      await this.api.invoke(platformPromoCodesPartialUpdate, {
        id: c.id,
        body: { is_active: !c.is_active },
      });
      this.codes.reload();
    });
  }

  protected async createPartner(): Promise<void> {
    await this.run(async () => {
      await this.api.invoke(platformPartnersCreate, {
        body: { ...this.partner, commission_percent: String(this.partner.commission_percent || 0) },
      });
      this.partner = this.emptyPartner();
      this.partners.reload();
      this.addingPartner.set(false);
      this.toast.success('Partenaire ajouté.');
    });
  }

  protected async togglePartner(p: Partner): Promise<void> {
    await this.run(async () => {
      await this.api.invoke(platformPartnersPartialUpdate, {
        id: p.id,
        body: { is_active: !p.is_active },
      });
      this.partners.reload();
    });
  }

  private emptyCode() {
    return {
      code: '',
      percent: 10,
      description: '',
      valid_from: '',
      valid_until: '',
      max_uses: '',
      offer: '',
      partner: '',
    };
  }

  private emptyPartner() {
    return { name: '', contact_name: '', email: '', phone: '', commission_percent: 10 };
  }

  private async run(work: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await work();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
