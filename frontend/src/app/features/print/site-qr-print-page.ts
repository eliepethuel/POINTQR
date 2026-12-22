import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import QRCode from 'qrcode';

import { Api } from '../../api/api';
import { sitesPrintedQr } from '../../api/fn/sites/sites-printed-qr';
import { sitesPrintedQrRotate } from '../../api/fn/sites/sites-printed-qr-rotate';
import type { PrintedToken } from '../../api/models/printed-token';
import { Session } from '../../core/auth/session';
import { problemMessage } from '../../core/http/problem';
import { ConfirmService } from '../../shared/ui/confirm';
import { Skeleton } from '../../shared/ui/skeleton';

/** One SVG path for all dark modules: crisp at any print size, no HTML injection. */
function qrPath(text: string): { size: number; d: string } {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  let d = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (qr.modules.data[y * size + x]) d += `M${x} ${y}h1v1h-1z`;
    }
  }
  return { size, d };
}

/**
 * `/impression/site/:id`: the A4 sheet with the site QR (mode D, EF-56) for structures without a
 * kiosk. The QR never changes, so a new sheet can be generated: older ones are then refused.
 */
@Component({
  selector: 'pq-site-qr-print-page',
  imports: [DatePipe, RouterLink, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="tools" aria-label="Impression">
      <a class="pq-btn pq-btn-ghost" routerLink="/app/sites">Retour aux sites</a>
      <button type="button" class="pq-btn pq-btn-primary" (click)="print()" [disabled]="!sheet()">
        Imprimer
      </button>
      <button type="button" class="pq-btn" (click)="renew()" [disabled]="busy() || !sheet()">
        Générer une nouvelle feuille
      </button>
    </nav>
    @if (notice(); as n) {
      <p class="notice" [class.pq-error-text]="!n.ok" role="status">{{ n.text }}</p>
    }

    @if (sheet(); as s) {
      <main class="sheet">
        <p class="company">{{ session.company()?.legal_name }}</p>
        <h1>{{ s.caption }}</h1>
        <p class="title">Pointez votre arrivée et votre départ</p>
        @if (qr(); as q) {
          <svg
            class="qr"
            [attr.viewBox]="'-2 -2 ' + (q.size + 4) + ' ' + (q.size + 4)"
            role="img"
            [attr.aria-label]="'QR code de pointage du site ' + s.caption"
            shape-rendering="crispEdges"
          >
            <rect x="-2" y="-2" [attr.width]="q.size + 4" [attr.height]="q.size + 4" fill="#fff" />
            <path [attr.d]="q.d" fill="#000" />
          </svg>
        }
        <ol class="steps">
          <li>Ouvrez l'application <strong>PointQR</strong> sur votre téléphone.</li>
          <li>Touchez <strong>Pointer</strong> et visez ce code.</li>
          <li>Restez sur le site : la position est vérifiée au moment du pointage.</li>
        </ol>
        <p class="foot">
          QR de site sans borne · imprimé le {{ today | date: 'd MMMM y' }} · ce code ne change pas
          : s'il a été photographié ou emporté, l'administrateur imprime une nouvelle feuille et
          celle-ci cesse de fonctionner.
        </p>
      </main>
    } @else if (loadError(); as message) {
      <p class="pq-error-text" role="alert">{{ message }}</p>
    } @else {
      <pq-skeleton [rows]="4" />
    }
  `,
  styles: `
    :host {
      display: block;
      padding: 24px;
    }
    .tools {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      justify-content: center;
      margin-bottom: 24px;
    }
    .notice {
      text-align: center;
      margin: 0 0 16px;
    }
    .sheet {
      max-width: 180mm;
      margin: 0 auto;
      padding: 16mm 14mm;
      background: #fff;
      color: #0e0f1a;
      border-radius: 12px;
      text-align: center;
    }
    .company {
      margin: 0;
      font-size: 14pt;
      color: #55576b;
    }
    h1 {
      margin: 4mm 0 0;
      font-size: 30pt;
      font-weight: 700;
    }
    .title {
      margin: 2mm 0 6mm;
      font-size: 16pt;
    }
    .qr {
      display: block;
      width: min(120mm, 100%);
      height: auto;
      aspect-ratio: 1;
      margin: 0 auto;
    }
    .steps {
      list-style: decimal;
      padding-left: 1.5em;
      text-align: left;
      max-width: 140mm;
      margin: 8mm auto 0;
      font-size: 14pt;
      line-height: 1.5;
    }
    .foot {
      margin: 8mm 0 0;
      font-size: 9pt;
      color: #55576b;
    }
    /* On a phone the sheet is only a preview: its margins give way to the QR. */
    @media screen and (max-width: 720px) {
      :host {
        padding: 16px;
      }
      .sheet {
        padding: 24px 18px;
      }
      h1 {
        font-size: 1.75rem;
        overflow-wrap: anywhere;
      }
      .title,
      .steps {
        font-size: 1rem;
      }
    }
    @media print {
      :host {
        padding: 0;
      }
      .tools,
      .notice {
        display: none;
      }
      .sheet {
        max-width: none;
        border-radius: 0;
        padding: 0;
      }
      .qr {
        width: 120mm;
      }
    }
  `,
})
export class SiteQrPrintPage {
  private readonly confirm = inject(ConfirmService);
  private readonly api = inject(Api);
  protected readonly session = inject(Session);
  readonly id = input.required<string>();

  protected readonly today = new Date();
  protected readonly busy = signal(false);
  protected readonly notice = signal<{ ok: boolean; text: string } | null>(null);
  private readonly renewed = signal<PrintedToken | null>(null);
  private readonly loaded = resource({
    params: () => this.id(),
    loader: ({ params }) => this.api.invoke(sitesPrintedQr, { id: params }),
  });
  protected readonly sheet = computed(() => this.renewed() ?? this.loaded.value() ?? null);
  protected readonly qr = computed(() => {
    const token = this.sheet()?.token;
    return token ? qrPath(token) : null;
  });
  protected readonly loadError = computed(() =>
    this.loaded.error() ? problemMessage(this.loaded.error(), 'Feuille indisponible.') : null,
  );

  protected print(): void {
    window.print();
  }

  protected async renew(): Promise<void> {
    if (
      !(await this.confirm.ask({
        title: 'Générer une nouvelle feuille ?',
        message: 'Les feuilles déjà imprimées seront refusées.',
        action: 'Générer',
        danger: true,
      }))
    ) {
      return;
    }
    this.busy.set(true);
    try {
      this.renewed.set(await this.api.invoke(sitesPrintedQrRotate, { id: this.id() }));
      this.notice.set({
        ok: true,
        text: 'Nouvelle feuille prête : imprimez-la et retirez les anciennes.',
      });
    } catch (err) {
      this.notice.set({ ok: false, text: problemMessage(err) });
    } finally {
      this.busy.set(false);
    }
  }
}
