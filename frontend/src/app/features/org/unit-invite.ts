import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { Api } from '../../api/api';
import { joinCodesCreate } from '../../api/fn/join-codes/join-codes-create';
import { joinCodesList } from '../../api/fn/join-codes/join-codes-list';
import { joinCodesRevoke } from '../../api/fn/join-codes/join-codes-revoke';
import { sitesList } from '../../api/fn/sites/sites-list';
import type { JoinCode } from '../../api/models/join-code';
import type { OrgTreeNode } from '../../api/models/org-tree-node';
import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';
import { QrCanvas } from '../../kiosk/qr-canvas';
import { unitLabel } from '../../shared/org-unit';
import { ConfirmService } from '../../shared/ui/confirm';
import { Drawer } from '../../shared/ui/drawer';
import { ToastService } from '../../shared/ui/toast';

/**
 * Invitation link of one unit of the organisation chart: whoever joins with it is placed there,
 * then validated by an administrator like any other member (RG-19).
 */
@Component({
  selector: 'pq-unit-invite',
  imports: [DatePipe, Drawer, FormsModule, QrCanvas, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-drawer
      [open]="unit() !== null"
      [title]="'Inviter : ' + (unit()?.name ?? '')"
      (closed)="closed.emit()"
    >
      @if (unit(); as u) {
        @if (codes.isLoading()) {
          <p class="muted">Chargement…</p>
        } @else if (codes.error()) {
          <p class="pq-error-text" role="alert">{{ loadError() }}</p>
          <button type="button" class="pq-btn" (click)="codes.reload()">Réessayer</button>
        } @else if (current(); as c) {
          <p class="muted">
            Toute personne inscrite avec ce lien est placée dans <strong>{{ u.name }}</strong>. Vous
            la validez ensuite dans <a routerLink="/app/adhesions">Adhésions</a>.
          </p>
          <div class="link">
            <input
              class="pq-input pq-mono"
              readonly
              [value]="c.link"
              aria-label="Lien d'invitation"
            />
            <button type="button" class="pq-btn pq-btn-primary" (click)="copy(c.link)">
              Copier
            </button>
          </div>
          <div class="actions">
            <a class="pq-btn" [href]="whatsapp(c.link)" target="_blank" rel="noopener">WhatsApp</a>
            <a class="pq-btn" [href]="email(c.link)">E-mail</a>
          </div>
          <pq-qr-canvas class="qr" [value]="c.link" [label]="'QR pour rejoindre ' + u.name" />
          <p class="muted">
            Valable jusqu'au {{ c.expires_at | date: 'dd/MM/yyyy' }} · {{ c.uses
            }}{{ c.max_uses ? ' / ' + c.max_uses : '' }} inscription(s).
          </p>
          <div class="actions">
            <button type="button" class="pq-btn" (click)="another.set(true)">
              Créer un autre lien
            </button>
            <button
              type="button"
              class="pq-btn pq-btn-danger"
              [disabled]="busy()"
              (click)="revoke(c)"
            >
              Couper ce lien
            </button>
          </div>
        } @else {
          <p class="muted">
            Créez un lien réservé à <strong>{{ u.name }}</strong> ({{ kind() }}) : les personnes qui
            s'inscrivent avec lui y sont placées automatiquement.
          </p>
          <form class="form" (ngSubmit)="create(u)" #f="ngForm">
            <label class="pq-field"
              ><span class="pq-label">Valable (jours)</span>
              <input
                class="pq-input"
                type="number"
                name="days"
                min="1"
                max="90"
                required
                [(ngModel)]="days"
            /></label>
            <label class="pq-field"
              ><span class="pq-label">Nombre maximum d'inscriptions (facultatif)</span>
              <input
                class="pq-input"
                type="number"
                name="max"
                min="1"
                placeholder="Sans limite"
                [(ngModel)]="maxUses"
            /></label>
            <label class="pq-field"
              ><span class="pq-label">Site (facultatif)</span>
              <select class="pq-select" name="site" [(ngModel)]="site">
                <option [ngValue]="null">—</option>
                @for (s of sites.value()?.results ?? []; track s.id) {
                  <option [ngValue]="s.id">{{ s.name }}</option>
                }
              </select></label
            >
            <label class="pq-field"
              ><span class="pq-label">Domaine validé automatiquement (facultatif)</span>
              <input class="pq-input" name="domain" placeholder="exemple.ci" [(ngModel)]="domain" />
            </label>
            <button type="submit" class="pq-btn pq-btn-primary" [disabled]="busy() || !f.valid">
              {{ busy() ? 'Création…' : 'Créer le lien' }}
            </button>
          </form>
        }
      }
    </pq-drawer>
  `,
  styles: `
    .muted {
      margin: 0 0 16px;
      color: var(--pq-text-muted);
      font-size: 0.875rem;
    }
    .muted a {
      color: var(--pq-accent-text);
      font-weight: 600;
    }
    .link,
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 12px;
    }
    .link input {
      flex: 1 1 200px;
      min-width: 0;
    }
    .qr {
      width: min(240px, 100%);
      margin: 8px auto 12px;
    }
    .form {
      display: grid;
      gap: 14px;
    }
  `,
})
export class UnitInvite {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly session = inject(Session);

  readonly unit = input.required<OrgTreeNode | null>();
  readonly closed = output();

  protected readonly codes = resource({
    params: () => this.unit()?.id,
    loader: ({ params }) => this.api.invoke(joinCodesList, { org_unit: params, limit: 100 }),
  });
  protected readonly sites = resource({
    params: () => (this.unit() ? true : undefined),
    loader: () => this.api.invoke(sitesList, { limit: 200 }),
  });
  /** The form is shown again although a link is still active. */
  protected readonly another = linkedSignal({ source: this.unit, computation: () => false });
  protected readonly current = computed(() =>
    this.another() || !this.codes.hasValue()
      ? undefined
      : this.codes.value()?.results.find((c) => c.state === 'active'),
  );
  protected readonly loadError = computed(() => problemMessage(this.codes.error()));
  protected readonly kind = computed(() => unitLabel(this.unit()?.kind));
  protected readonly busy = signal(false);

  protected days = 30;
  protected maxUses: number | null = null;
  protected site: string | null = null;
  /** Trusted e-mail domain: these people are validated without an administrator. */
  protected domain = '';

  protected async create(unit: OrgTreeNode): Promise<void> {
    await this.run(async () => {
      await this.api.invoke(joinCodesCreate, {
        body: {
          label: unit.name,
          days: this.days,
          max_uses: this.maxUses || null,
          site: this.site,
          email_domain: this.domain.trim(),
          org_unit: unit.id,
        },
      });
      this.another.set(false);
      this.days = 30;
      this.maxUses = null;
      this.site = null;
      this.domain = '';
      this.toast.success('Lien créé.');
    });
  }

  protected async revoke(code: JoinCode): Promise<void> {
    const sure = await this.confirm.ask({
      title: 'Couper ce lien ?',
      message: "Il ne permettra plus de s'inscrire. Les personnes déjà inscrites restent.",
      action: 'Couper le lien',
      danger: true,
    });
    if (!sure) return;
    await this.run(async () => {
      await this.api.invoke(joinCodesRevoke, { id: code.id });
      this.toast.success('Lien coupé.');
    });
  }

  protected async copy(link: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(link);
      this.toast.success('Lien copié.');
    } catch {
      this.toast.error('Copie impossible : sélectionnez le lien à la main.');
    }
  }

  protected whatsapp(link: string): string {
    return `https://wa.me/?text=${encodeURIComponent(this.message(link))}`;
  }

  protected email(link: string): string {
    const subject = encodeURIComponent('Votre invitation sur PointQR');
    return `mailto:?subject=${subject}&body=${encodeURIComponent(this.message(link))}`;
  }

  private message(link: string): string {
    const company = this.session.company()?.legal_name ?? 'notre entreprise';
    return `Rejoignez ${company} (${this.unit()?.name}) sur PointQR : ${link}`;
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await action();
      this.codes.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
