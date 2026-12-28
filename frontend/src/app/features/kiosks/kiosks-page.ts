import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  linkedSignal,
  resource,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { LucideQrCode } from '@lucide/angular';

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
import { onLinkAction } from '../../core/routing/link-action';
import { problemMessage } from '../../core/http/problem';
import { KioskSession } from '../../kiosk/kiosk-session';
import { CountUp, RevealOnScroll } from '../../shared/motion';
import { Drawer } from '../../shared/ui/drawer';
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
  imports: [
    CountUp,
    DatePipe,
    Drawer,
    EmptyState,
    FormsModule,
    LucideQrCode,
    PageHeader,
    RevealOnScroll,
    RouterLink,
    RowMenu,
  ],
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

    <pq-drawer [open]="mobile()" title="Utiliser cet appareil" (closed)="mobile.set(false)">
      <form class="form" (ngSubmit)="useThisDevice()">
        <p class="muted">
          Cet appareil affichera le QR du site, par exemple au portail le matin. Gardez-le branché ;
          l'écran reste allumé tant que la borne est ouverte.
        </p>
        <label class="pq-field"
          ><span class="pq-label">Site</span>
          <select class="pq-select" name="mobileSite" [(ngModel)]="siteId" required>
            @for (site of siteList(); track site.id) {
              <option [value]="site.id">{{ site.name }}</option>
            }
          </select></label
        >
        <label class="pq-field"
          ><span class="pq-label">Nom de la borne</span>
          <input class="pq-input" name="mobileName" [(ngModel)]="name" required
        /></label>
        <button
          type="submit"
          class="pq-btn pq-btn-primary"
          [disabled]="!siteId() || !name() || busy()"
        >
          Transformer cet appareil en borne
        </button>
      </form>
    </pq-drawer>

    <pq-drawer [open]="adding()" title="Nouvelle borne" (closed)="closeAdd()">
      <form class="form" (ngSubmit)="createCode()">
        <label class="pq-field"
          ><span class="pq-label">Site</span>
          <select class="pq-select" name="site" [(ngModel)]="siteId" required>
            @for (site of siteList(); track site.id) {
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
        <button
          type="submit"
          class="pq-btn pq-btn-primary"
          [disabled]="!siteId() || !name() || busy()"
        >
          Générer le code
        </button>
      </form>
      @if (code(); as c) {
        <div class="code pq-pop-in">
          <p class="muted">
            Sur l'écran choisi, ouvrez <code class="pq-mono">/kiosk</code> et saisissez :
          </p>
          <p class="digits pq-mono" [attr.aria-label]="'Code à saisir : ' + c.code">
            @for (digit of c.code.split(''); track $index) {
              <span aria-hidden="true" [style.animation-delay.ms]="$index * 45">{{ digit }}</span>
            }
          </p>
          <p class="muted">
            Code entreprise <strong class="pq-mono">{{ session.company()?.code }}</strong> · valable
            jusqu'à {{ c.expires_at | date: 'HH:mm' }}
          </p>
        </div>
      }
    </pq-drawer>

    @if (kiosks.error() && !list().length) {
      <pq-empty-state title="Bornes indisponibles" message="Réessayez dans un instant.">
        <button type="button" class="pq-btn" (click)="kiosks.reload()">Réessayer</button>
      </pq-empty-state>
    } @else if (kiosks.isLoading() && !list().length) {
      <div class="grid" aria-hidden="true">
        @for (i of [1, 2, 3]; track i) {
          <div class="ghost pq-shimmer"></div>
        }
      </div>
    } @else if (list().length) {
      <div class="pq-stats overview">
        <div class="pq-stat">
          <span>En ligne</span>
          <strong [class.is-ok]="online()" [pqCountUp]="online()"></strong>
          <small>sur {{ active().length }} en service</small>
        </div>
        <div class="pq-stat">
          <span>Hors ligne</span>
          <strong
            [class.is-bad]="active().length - online()"
            [pqCountUp]="active().length - online()"
          ></strong>
          <small>{{
            active().length - online() ? 'à vérifier sur place' : 'tout fonctionne'
          }}</small>
        </div>
        <div class="pq-stat">
          <span>Pointages en attente</span>
          <strong [class.is-warn]="waiting()" [pqCountUp]="waiting()"></strong>
          <small>gardés par les bornes, envoyés au retour du réseau</small>
        </div>
      </div>
      <section class="grid" aria-label="Vos bornes">
        @for (kiosk of list(); track kiosk.id; let i = $index) {
          <article
            class="pq-card pq-lift kiosk"
            [attr.data-state]="stateOf(kiosk)"
            pqRevealOnScroll
            [revealIndex]="i"
          >
            <div class="screen" aria-hidden="true">
              <span class="glass"><svg lucideQrCode [size]="38"></svg></span>
              <span class="foot"></span>
            </div>
            <div class="about">
              <h3>{{ kiosk.name }}</h3>
              <p class="muted">{{ kiosk.site_name }}</p>
              <p class="line">
                @switch (stateOf(kiosk)) {
                  @case ('revoked') {
                    <span class="pq-badge pq-badge-danger">révoquée</span>
                  }
                  @case ('online') {
                    <span class="pq-badge pq-badge-success">en ligne</span>
                  }
                  @default {
                    <span class="pq-badge pq-badge-warn">hors ligne</span>
                  }
                }
                @if (kiosk.pending_offline) {
                  <span class="pq-badge pq-badge-pending"
                    >{{ kiosk.pending_offline }} en attente</span
                  >
                }
              </p>
              <p class="muted small">
                @if (kiosk.last_seen_at) {
                  Vue le {{ kiosk.last_seen_at | date: 'dd/MM à HH:mm' }} ·
                }
                clé v{{ kiosk.key_version }}
              </p>
            </div>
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
        }
      </section>
    } @else {
      <section class="pq-card">
        <pq-empty-state
          title="Aucune borne"
          message="Générez un code d'appairage puis saisissez-le sur l'écran de l'entrée, ou utilisez cet appareil."
        />
      </section>
    }

    @if (canEdit()) {
      <section class="pq-card steps" aria-labelledby="steps-title">
        <h2 id="steps-title">Installer une borne</h2>
        <ol>
          <li>
            <strong>Un écran à l'entrée</strong>
            <span>PC, tablette, télévision ou téléphone, branché et connecté à internet.</span>
          </li>
          <li>
            <strong>Un code</strong>
            <span>« Nouvelle borne » donne un code à saisir sur l'adresse /kiosk de l'écran.</span>
          </li>
          <li>
            <strong>C'est prêt</strong>
            <span
              >Le QR s'affiche et change tout seul. Sans réseau, la borne garde les pointages.</span
            >
          </li>
        </ol>
      </section>
    }
  `,
  styles: `
    .form {
      display: grid;
      gap: 14px;
    }
    .code {
      margin-top: 20px;
      padding: 18px 14px;
      border: 1px solid var(--pq-accent-line);
      border-radius: var(--pq-radius-lg);
      background: var(--pq-hero);
      text-align: center;
    }
    .digits {
      display: flex;
      justify-content: center;
      gap: 6px;
      margin: 12px 0;
      font-size: clamp(1.5rem, 7vw, 2rem);
      font-weight: 700;
    }
    .digits span {
      display: grid;
      place-items: center;
      min-width: 1.5em;
      padding: 6px 4px;
      border-radius: 24%;
      background: var(--pq-field);
      box-shadow: inset 0 0 0 1px var(--pq-border-strong);
      animation: pq-pop-in var(--pq-dur-slow) var(--pq-ease-out-back) backwards;
    }
    .overview {
      margin-bottom: 14px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 330px), 1fr));
      gap: 14px;
    }
    .ghost {
      height: 148px;
      border-radius: var(--pq-radius-lg);
    }
    .kiosk {
      position: relative;
      display: grid;
      grid-template-columns: 92px minmax(0, 1fr);
      align-items: center;
      gap: 18px;
      padding-right: 60px;
    }
    .more {
      position: absolute;
      top: 14px;
      right: 14px;
    }
    /* A small screen with its code: lit when the kiosk answers. */
    .screen {
      display: grid;
      justify-items: center;
    }
    .glass {
      display: grid;
      place-items: center;
      width: 92px;
      height: 70px;
      border: 2px solid var(--pq-border-strong);
      border-radius: 12px;
      background: var(--pq-field);
      color: var(--pq-text-muted);
      transition: background-color var(--pq-dur-slow) ease;
    }
    .foot {
      width: 34px;
      height: 8px;
      border-radius: 0 0 5px 5px;
      background: var(--pq-border-strong);
    }
    [data-state='online'] .glass {
      border-color: color-mix(in srgb, var(--pq-success) 60%, transparent);
      background: color-mix(in srgb, var(--pq-success) 16%, var(--pq-field));
      box-shadow: 0 10px 26px -12px var(--pq-success);
      color: var(--pq-success);
    }
    [data-state='revoked'] {
      opacity: 0.65;
    }
    h3 {
      margin: 0;
      font: 600 1.0625rem var(--pq-font-display);
      overflow-wrap: anywhere;
    }
    .line {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin: 10px 0 0;
    }
    .muted {
      margin: 4px 0 0;
      color: var(--pq-text-muted);
      font-size: var(--pq-text-base);
    }
    .small {
      margin-top: 8px;
      font-size: 0.75rem;
    }
    .steps {
      margin-top: 14px;
    }
    .steps h2 {
      margin: 0 0 16px;
      font: 600 1rem var(--pq-font-display);
    }
    ol {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
      gap: 18px 28px;
      margin: 0;
      padding: 0;
      list-style: none;
      counter-reset: step;
    }
    li {
      display: grid;
      grid-template-columns: 34px minmax(0, 1fr);
      gap: 2px 12px;
      counter-increment: step;
      font-size: var(--pq-text-base);
    }
    li::before {
      content: counter(step);
      grid-row: 1 / span 2;
      display: grid;
      place-items: center;
      width: 34px;
      height: 34px;
      border-radius: 28%;
      background: var(--pq-accent-soft);
      color: var(--pq-accent-text);
      font: 700 0.9375rem var(--pq-font-display);
    }
    li span {
      color: var(--pq-text-muted);
      font-size: var(--pq-text-sm);
      line-height: 1.5;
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
  protected readonly siteList = computed(() =>
    this.sites.hasValue() ? this.sites.value().results : [],
  );
  /** Kept while the list refreshes itself, and when one refresh fails. */
  protected readonly list = linkedSignal<readonly Kiosk[] | undefined, readonly Kiosk[]>({
    source: () => (this.kiosks.hasValue() ? this.kiosks.value().results : undefined),
    computation: (next, previous) => next ?? previous?.value ?? [],
  });
  protected readonly active = computed(() => this.list().filter((k) => k.status !== 'revoked'));
  protected readonly online = computed(() => this.active().filter((k) => k.online).length);
  protected readonly waiting = computed(() =>
    this.active().reduce((n, k) => n + k.pending_offline, 0),
  );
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
    onLinkAction({ nouveau: () => this.openAdd() });
    const poll = setInterval(() => this.kiosks.reload(), 20_000);
    inject(DestroyRef).onDestroy(() => clearInterval(poll));
    void this.kiosk.storedKioskName().then((name) => this.thisDevice.set(name));
    // Preselect the first site, so a company with one site never has to « change » the select.
    effect(() => {
      const first = this.siteList()[0]?.id;
      if (first && !untracked(this.siteId)) this.siteId.set(first);
    });
  }

  protected openAdd(): void {
    this.mobile.set(false);
    this.name.set('');
    this.code.set(null);
    this.adding.set(true);
  }

  /** The screen just paired, if any, is now in the list. */
  protected closeAdd(): void {
    this.adding.set(false);
    this.code.set(null);
    this.kiosks.reload();
  }

  protected stateOf(kiosk: Kiosk): 'online' | 'offline' | 'revoked' {
    if (kiosk.status === 'revoked') return 'revoked';
    return kiosk.online ? 'online' : 'offline';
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
    this.busy.set(true);
    this.code.set(null);
    try {
      this.code.set(
        await this.api.invoke(kiosksPairingCode, {
          body: { site: this.siteId(), name: this.name() },
        }),
      );
    } catch (err) {
      this.toast.error(problemMessage(err));
    } finally {
      this.busy.set(false);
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
