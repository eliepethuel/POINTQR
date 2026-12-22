import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  resource,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { Api } from '../../api/api';
import { kiosksList } from '../../api/fn/kiosks/kiosks-list';
import { kiosksPairingCode } from '../../api/fn/kiosks/kiosks-pairing-code';
import { kiosksDestroy } from '../../api/fn/kiosks/kiosks-destroy';
import { kiosksRevoke } from '../../api/fn/kiosks/kiosks-revoke';
import { kiosksRotateKey } from '../../api/fn/kiosks/kiosks-rotate-key';
import { sitesList } from '../../api/fn/sites/sites-list';
import type { Kiosk } from '../../api/models/kiosk';
import type { PairingCode } from '../../api/models/pairing-code';
import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';
import { KioskSession } from '../../kiosk/kiosk-session';
import { RevealOnScroll } from '../../shared/motion';
import { EmptyState } from '../../shared/ui/empty-state';
import { PageHeader } from '../../shared/ui/page-header';
import { ToastService } from '../../shared/ui/toast';
import { ConfirmService } from '../../shared/ui/confirm';
import { RowMenu } from '../../shared/ui/row-menu';

/**
 * Kiosks: pairing by code, online status, revocation and key rotation (EF-42). Any screen can be a
 * kiosk; « Utiliser cet appareil » turns the administrator's own phone or PC into one (EF-55).
 */
@Component({
  selector: 'pq-kiosks-page',
  imports: [RowMenu, DatePipe, FormsModule, RouterLink, PageHeader, EmptyState, RevealOnScroll],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pq-page-header
      title="Bornes"
      eyebrow="Administration"
      subtitle="N'importe quel écran à l'entrée : PC, téléphone, tablette ou télévision."
    >
      @if (canEdit()) {
        @if (thisDevice(); as kioskName) {
          <a class="pq-btn" routerLink="/kiosk" [attr.aria-label]="'Ouvrir la borne ' + kioskName">
            Ouvrir la borne de cet appareil
          </a>
        } @else {
          <button type="button" class="pq-btn" (click)="openMobile()">Utiliser cet appareil</button>
        }
        <button type="button" class="pq-btn pq-btn-primary" (click)="openAdd()">
          Nouvelle borne
        </button>
      }
    </pq-page-header>

    @if (mobile()) {
      <form class="pq-card form pq-pop-in" (ngSubmit)="useThisDevice()">
        <p class="muted">
          Cet appareil affichera le QR du site, par exemple au portail le matin. Gardez-le branché ;
          l'écran reste allumé tant que la borne est ouverte.
        </p>
        <div class="pq-grid-2">
          <label class="pq-field"
            ><span class="pq-label">Site</span>
            <select class="pq-select" name="mobileSite" [(ngModel)]="siteId" required>
              @for (site of sites.value()?.results ?? []; track site.id) {
                <option [value]="site.id">{{ site.name }}</option>
              }
            </select></label
          >
          <label class="pq-field"
            ><span class="pq-label">Nom de la borne</span>
            <input class="pq-input" name="mobileName" [(ngModel)]="name" required
          /></label>
        </div>
        <button
          type="submit"
          class="pq-btn pq-btn-primary"
          [disabled]="!siteId() || !name() || busy()"
        >
          Transformer cet appareil en borne
        </button>
      </form>
    }

    @if (adding()) {
      <form class="pq-card form pq-pop-in" (ngSubmit)="createCode()">
        <div class="pq-grid-2">
          <label class="pq-field"
            ><span class="pq-label">Site</span>
            <select class="pq-select" name="site" [(ngModel)]="siteId" required>
              @for (site of sites.value()?.results ?? []; track site.id) {
                <option [value]="site.id">{{ site.name }}</option>
              }
            </select></label
          >
          <label class="pq-field"
            ><span class="pq-label">Nom de la borne</span>
            <input
              class="pq-input"
              name="name"
              [(ngModel)]="name"
              required
              placeholder="Entrée principale"
          /></label>
        </div>
        <button type="submit" class="pq-btn pq-btn-primary" [disabled]="!siteId() || !name()">
          Générer le code
        </button>
        @if (code(); as c) {
          <div class="code pq-pop-in">
            <p class="muted">
              Sur l'écran choisi, ouvrez <code class="pq-mono">/kiosk</code> et saisissez :
            </p>
            <p class="digits pq-mono" aria-label="Code d'appairage">{{ c.code }}</p>
            <p class="muted">
              Code entreprise <strong class="pq-mono">{{ session.company()?.code }}</strong> ·
              valable jusqu'à {{ c.expires_at | date: 'HH:mm' }}
            </p>
          </div>
        }
      </form>
    }

    <section class="grid">
      @for (kiosk of kiosks.value()?.results ?? []; track kiosk.id; let i = $index) {
        <article class="pq-card kiosk" pqRevealOnScroll [revealIndex]="i">
          <header>
            <span
              class="status"
              [class.on]="kiosk.online"
              [class.revoked]="kiosk.status === 'revoked'"
              aria-hidden="true"
            ></span>
            <h3>{{ kiosk.name }}</h3>
          </header>
          <p class="muted">{{ kiosk.site_name }}</p>
          <p class="muted small">
            @if (kiosk.status === 'revoked') {
              Révoquée
            } @else if (kiosk.online) {
              En ligne
            } @else {
              Hors ligne depuis {{ kiosk.last_seen_at | date: 'dd/MM HH:mm' }}
            }
            · clé v{{ kiosk.key_version }}
            @if (kiosk.pending_offline) {
              · <strong>{{ kiosk.pending_offline }}</strong> en attente
            }
          </p>
          @if (canEdit()) {
            <pq-row-menu class="more" [label]="'Actions pour ' + kiosk.name">
              @if (kiosk.status !== 'revoked') {
                <button type="button" class="pq-menu-item" (click)="rotate(kiosk)">
                  Régénérer la clé
                </button>
                <button type="button" class="pq-menu-item is-danger" (click)="revoke(kiosk)">
                  Révoquer
                </button>
              }
              <button type="button" class="pq-menu-item is-danger" (click)="remove(kiosk)">
                Supprimer
              </button>
            </pq-row-menu>
          }
        </article>
      } @empty {
        <pq-empty-state
          title="Aucune borne"
          message="Générez un code d'appairage puis saisissez-le sur l'écran de l'entrée, ou utilisez cet appareil."
        />
      }
    </section>
  `,
  styles: `
    .form {
      display: grid;
      gap: 14px;
      margin-bottom: 20px;
      max-width: 720px;
    }
    .code {
      text-align: center;
      padding: 16px;
      border-radius: 16px;
      background: var(--pq-surface-2);
    }
    .digits {
      margin: 6px 0;
      font-size: clamp(2rem, 11vw, 3rem);
      letter-spacing: 0.2em;
      color: var(--pq-highlight);
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
      gap: 14px;
    }
    .kiosk {
      position: relative;
      padding-right: 68px;
    }
    .more {
      position: absolute;
      top: 14px;
      right: 14px;
    }
    .kiosk header {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    h3 {
      margin: 0;
      font: 600 1rem var(--pq-font-display);
    }
    .status {
      flex: none;
      width: 12px;
      height: 12px;
      border: 2px solid var(--pq-text-muted);
      border-radius: 4px;
    }
    .status.on {
      border-color: transparent;
      background: var(--pq-success);
    }
    .status.revoked {
      border-color: transparent;
      background: var(--pq-danger);
    }
    .muted {
      color: var(--pq-text-muted);
      margin: 6px 0 0;
    }
    .small {
      font-size: 0.8125rem;
    }
  `,
})
export class KiosksPage {
  private readonly confirm = inject(ConfirmService);
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  protected readonly session = inject(Session);
  protected readonly canEdit = computed(() => this.session.hasRole('owner', 'admin'));
  protected readonly kiosks = resource({
    loader: () => this.api.invoke(kiosksList, { limit: 100 }),
  });
  protected readonly sites = resource({ loader: () => this.api.invoke(sitesList, { limit: 100 }) });
  private readonly kiosk = inject(KioskSession);
  private readonly router = inject(Router);
  protected readonly adding = signal(false);
  protected readonly mobile = signal(false);
  protected readonly busy = signal(false);
  /** Name of the kiosk this browser already runs, if any. */
  protected readonly thisDevice = signal<string | null>(null);
  protected readonly code = signal<PairingCode | null>(null);
  /** Signals: with a single site, the select shows it without the model ever being set. */
  protected readonly siteId = signal('');
  protected readonly name = signal('');
  constructor() {
    const poll = setInterval(() => this.kiosks.reload(), 20_000);
    inject(DestroyRef).onDestroy(() => clearInterval(poll));
    void this.kiosk.storedKioskName().then((name) => this.thisDevice.set(name));
    // Preselect the first site, so a company with one site never has to « change » the select.
    effect(() => {
      const first = this.sites.value()?.results[0]?.id;
      if (first && !untracked(this.siteId)) this.siteId.set(first);
    });
  }

  protected openAdd(): void {
    this.mobile.set(false);
    this.name.set('');
    this.adding.set(true);
  }

  protected openMobile(): void {
    this.adding.set(false);
    this.code.set(null);
    this.name.set('Borne mobile');
    this.mobile.set(true);
  }

  /** EF-55: pair this very browser with a fresh code, then open the kiosk screen. */
  protected async useThisDevice(): Promise<void> {
    const companyCode = this.session.company()?.code;
    if (!companyCode) return;
    this.busy.set(true);
    try {
      const pairing = await this.api.invoke(kiosksPairingCode, {
        body: { site: this.siteId(), name: this.name() },
      });
      await this.kiosk.pair(companyCode, pairing.code);
      await this.router.navigateByUrl('/kiosk');
    } catch (err) {
      this.toast.error(problemMessage(err, 'Impossible de transformer cet appareil en borne.'));
    } finally {
      this.busy.set(false);
    }
  }

  protected async createCode(): Promise<void> {
    try {
      this.code.set(
        await this.api.invoke(kiosksPairingCode, {
          body: { site: this.siteId(), name: this.name() },
        }),
      );
    } catch (err) {
      this.toast.error(problemMessage(err));
    }
  }

  protected async rotate(kiosk: Kiosk): Promise<void> {
    await this.run(
      this.api.invoke(kiosksRotateKey, { id: kiosk.id }),
      'Nouvelle clé : la borne la récupère automatiquement.',
    );
  }

  protected async revoke(kiosk: Kiosk): Promise<void> {
    if (
      !(await this.confirm.ask({
        title: `Révoquer « ${kiosk.name} » ?`,
        message: 'Ses QR codes seront refusés immédiatement.',
        action: 'Révoquer',
        danger: true,
      }))
    )
      return;
    await this.run(this.api.invoke(kiosksRevoke, { id: kiosk.id }), 'Borne révoquée.');
  }

  /** Removes the kiosk from the list (revoked first; its past check-ins are kept). */
  protected async remove(kiosk: Kiosk): Promise<void> {
    if (
      !(await this.confirm.ask({
        title: `Supprimer « ${kiosk.name} » ?`,
        message: 'Elle ne pourra plus servir. Ses pointages passés sont conservés.',
        action: 'Supprimer',
        danger: true,
      }))
    )
      return;
    await this.run(this.api.invoke(kiosksDestroy, { id: kiosk.id }), 'Borne supprimée.');
  }

  private async run(action: Promise<unknown>, message: string): Promise<void> {
    try {
      await action;
      this.toast.success(message);
      this.kiosks.reload();
    } catch (err) {
      this.toast.error(problemMessage(err));
    }
  }
}
