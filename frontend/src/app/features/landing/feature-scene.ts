import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LucideCheck } from '@lucide/angular';

import { QrCanvas } from '../../kiosk/qr-canvas';

export type FeatureKind = 'qr' | 'hours' | 'people' | 'reports' | 'sites' | 'requests';

/**
 * What a feature does, shown instead of told. Decorative: the text is next to it. Each scene
 * plays once, when the card holding it ([pqRevealOnScroll]) comes on screen.
 */
@Component({
  selector: 'pq-feature-scene',
  imports: [LucideCheck, QrCanvas],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    @switch (kind()) {
      @case ('qr') {
        <div class="qr">
          <div class="code old">
            <pq-qr-canvas value="PQR1.pointqr.demo.old" [pixelSize]="3" label="" />
            <span class="chip bad">Expiré</span>
          </div>
          <div class="code new">
            <pq-qr-canvas value="PQR1.pointqr.demo.new" [pixelSize]="3" label="" />
            <span class="chip good">Valable 10 s</span>
          </div>
        </div>
      }
      @case ('hours') {
        <div class="hours">
          @for (s of shifts; track s.name) {
            <p>
              <span>{{ s.name }}</span>
              <span class="track">
                @for (bar of s.bars; track $index) {
                  <i
                    [style.left.%]="bar[0]"
                    [style.width.%]="bar[1]"
                    [style.--i]="$index + s.row"
                  ></i>
                }
              </span>
            </p>
          }
        </div>
      }
      @case ('people') {
        <div class="people">
          @for (p of people; track p.name; let i = $index) {
            <p [style.--i]="i">
              <span class="face">{{ p.initials }}</span>
              <span>{{ p.name }}</span>
              <svg lucideCheck [size]="16" [strokeWidth]="3"></svg>
            </p>
          }
        </div>
      }
      @case ('reports') {
        <div class="reports">
          <div class="bars">
            @for (h of bars; track $index) {
              <i [style.height.%]="h" [style.--i]="$index"></i>
            }
          </div>
          <div class="files">
            <span class="chip" [style.--i]="0">Ponctualité.xlsx</span>
            <span class="chip" [style.--i]="1">Paie_novembre.xlsx</span>
            <span class="chip" [style.--i]="2">Présences.pdf</span>
          </div>
        </div>
      }
      @case ('sites') {
        <div class="sites">
          @for (s of sites; track s.name; let i = $index) {
            <div class="zone" [style.left.%]="s.x" [style.top.%]="s.y" [style.--i]="i">
              <i></i><b></b>
              <span>{{ s.name }}</span>
            </div>
          }
        </div>
      }
      @case ('requests') {
        <div class="request">
          <p><b>Retard du 12 mai</b><span>Panne de bus · justificatif joint</span></p>
          <div class="answer">
            <span class="btn">Valider</span>
            <span class="chip good"
              ><svg lucideCheck [size]="14" [strokeWidth]="3"></svg>Validée</span
            >
          </div>
        </div>
      }
    }
  `,
  styleUrl: './feature-scene.css',
})
export class FeatureScene {
  readonly kind = input.required<FeatureKind>();

  /** Left and width of each shift, in % of 24 hours. */
  protected readonly shifts: readonly {
    name: string;
    row: number;
    bars: readonly (readonly [number, number])[];
  }[] = [
    { name: 'Jour', row: 0, bars: [[31, 38]] },
    {
      name: 'Nuit',
      row: 1,
      bars: [
        [0, 25],
        [79, 21],
      ],
    },
    {
      name: 'Rotation',
      row: 2,
      bars: [
        [25, 24],
        [51, 24],
      ],
    },
  ];
  protected readonly people = [
    { initials: 'AK', name: 'Aya Kouassi' },
    { initials: 'KY', name: 'Koffi Yao' },
    { initials: 'MT', name: 'Mariam Traoré' },
  ];
  protected readonly bars = [46, 62, 54, 78, 70, 88, 96];
  protected readonly sites = [
    { name: 'Siège', x: 24, y: 62 },
    { name: 'Agence', x: 55, y: 32 },
    { name: 'Chantier', x: 82, y: 66 },
  ];
}
